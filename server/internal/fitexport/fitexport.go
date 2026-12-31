// Package fitexport encodes a finished ride as a .fit Activity file.
//
// The message sequence follows what Garmin's Activity file profile requires and
// what Strava's uploader accepts: FileId, then Records in time order, then Lap,
// Session and Activity. Strava rejects files missing Session or Activity, and
// order matters — Records must precede the Lap/Session that summarise them.
//
// Verified end to end by uploading the golden file to Strava (2026-08-29): the
// activity is classified as a Virtual Ride from SubSportVirtualActivity, and power,
// cadence and heart rate all parse. Two conventions worth knowing:
//
//   - Strava derives elapsed time from record timestamps, so N one-second samples
//     read as N-1 seconds. Our Session says N. A one-second difference we accept
//     rather than dropping a sample to paper over.
//   - Strava recomputes averages from records rather than trusting the Session
//     fields, so ours round the same way to avoid disagreeing by a watt.
package fitexport

import (
	"bytes"
	"fmt"
	"math"
	"time"

	"github.com/muktihari/fit/decoder"
	"github.com/muktihari/fit/encoder"
	"github.com/muktihari/fit/profile/mesgdef"
	"github.com/muktihari/fit/profile/typedef"
	"github.com/muktihari/fit/proto"

	"github.com/natrontech/wattroom/server/internal/protocol"
	"github.com/natrontech/wattroom/server/internal/road"
)

// FIT fields are fixed-width, so every summary has to narrow. These clamps are
// unreachable for a real ride — an average cannot exceed its inputs, and uint32
// milliseconds is 49 days — but writing the bound out makes each conversion
// provably safe instead of assumed, and satisfies gosec's G115 without a nolint.
func narrowU8(v uint64) uint8 {
	if v > math.MaxUint8 {
		return math.MaxUint8
	}
	return uint8(v)
}

func narrowU16(v uint64) uint16 {
	if v > math.MaxUint16 {
		return math.MaxUint16
	}
	return uint16(v)
}

func narrowU32(v int64) uint32 {
	if v < 0 {
		return 0
	}
	if v > math.MaxUint32 {
		return math.MaxUint32
	}
	return uint32(v)
}

// Manufacturer/product are ours; Strava keys "virtual ride" off sub-sport, not these.
const (
	manufacturer = typedef.ManufacturerDevelopment
	productName  = "WattRoom"
)

// Sample is one second of a ride. Zero values mean "not measured": a rider with no
// HR strap sends HeartRate 0, and that field is then omitted rather than recorded
// as a real zero.
type Sample struct {
	// Offset from the ride start, seconds.
	Second    int
	Watts     uint16
	Cadence   uint8
	HeartRate uint8
	// Metres ridden, counted from the first sample's, and the height there —
	// read only on a Ride with Road set, where 0 is a real place rather than
	// "not measured". A road ridden one way can give its metres along it.
	Distance float64
	Altitude float64
	// Where in the world the second was ridden, nil when the file may not say.
	Place *road.LatLon
}

// Ride is everything needed to produce an activity file.
//
// Deliberately no workout name: a FIT Activity file has nowhere sensible to put one
// (wkt_name belongs to Workout files, which importers ignore inside an activity).
// Strava takes the activity name as a parameter on POST /uploads instead, so naming
// belongs to the upload call in #34, not to this encoder.
type Ride struct {
	StartedAt time.Time
	Samples   []Sample
	// Ridden on a road (ADR-0062): every record carries the distance ridden,
	// the speed and the height. A position only where a sample was given its
	// Place, which only the rider's own Strava upload does (docs/spec/roads.md,
	// "A route's place").
	Road bool
	// Ridden on no road, with the distance OnTheFlat worked out: every record
	// carries it and the speed, and no height.
	Flat bool
}

// OnTheFlat gives a ride on no road the distance its watts hold on the flat,
// by the road's own pace model from a standstill: the speed the ride's own
// screen showed (live-stats.svelte.ts). massKg is the rider and the bike.
func (r *Ride) OnTheFlat(massKg float64) {
	pace := road.Pace{}
	for i := range r.Samples {
		pace.Step(float64(r.Samples[i].Watts), 0, massKg, protocol.PaceDefaultCdA, 0)
		r.Samples[i].Distance = pace.Distance
	}
	r.Flat = true
}

// FromMetrics is a stored ride as the encoder takes it: one record a second,
// numbered from the start, and on a road when any sample moved along one.
// replayedM is the ride's distance_m, the server's replay, nil when it has
// none.
func FromMetrics(startedAt time.Time, metrics []protocol.RiderMetrics, replayedM *int32) Ride {
	ride := Ride{StartedAt: startedAt, Samples: make([]Sample, len(metrics))}
	distance := ridden(metrics, replayedM)
	for i, m := range metrics {
		ride.Samples[i] = Sample{
			Second: i, Watts: clampU16(m.Watts), Cadence: clampU8(m.Cadence), HeartRate: clampU8(m.HR),
			Distance: distance[i], Altitude: m.Alt,
		}
		ride.Road = ride.Road || m.M > 0
	}
	return ride
}

// ridden is how far a stored ride had gone at each sample (#4269). Its
// samples keep the metres along the road and no lap (#3598): a lap ridden
// back counts them down, and a loop's line or a jump to a channel-mate's
// metre starts them again anywhere. Within a lap they move at most
// MaxRoadStepM a sample, either way, so a longer step is a new lap
// starting under the rider, ridden at the second before's pace (#4261). The
// replay's distance is the record (ADR-0074): the metres end on it.
func ridden(metrics []protocol.RiderMetrics, replayedM *int32) []float64 {
	out := make([]float64, len(metrics))
	step := 0.0
	for i := 1; i < len(metrics); i++ {
		if d := math.Abs(metrics[i].M - metrics[i-1].M); d <= protocol.MaxRoadStepM {
			step = d
		}
		out[i] = out[i-1] + step
	}
	if len(out) == 0 || replayedM == nil || *replayedM <= 0 || out[len(out)-1] == 0 {
		return out
	}
	scale := float64(*replayedM) / out[len(out)-1]
	for i := range out {
		out[i] *= scale
	}
	return out
}

// Encode writes ride as a .fit Activity file.
func Encode(ride Ride) ([]byte, error) {
	if len(ride.Samples) == 0 {
		return nil, fmt.Errorf("fitexport: ride has no samples")
	}
	if ride.StartedAt.IsZero() {
		return nil, fmt.Errorf("fitexport: ride has no start time")
	}
	// Records must be chronological. Unordered input encodes without complaint and
	// produces a file importers reject, so fail here where the message is useful.
	for i, s := range ride.Samples {
		if s.Second < 0 {
			return nil, fmt.Errorf("fitexport: sample %d has negative offset %d", i, s.Second)
		}
		if i > 0 && s.Second <= ride.Samples[i-1].Second {
			return nil, fmt.Errorf(
				"fitexport: samples must be strictly increasing, sample %d has offset %d after %d",
				i, s.Second, ride.Samples[i-1].Second,
			)
		}
	}

	start := ride.StartedAt.UTC()

	fileID := mesgdef.NewFileId(nil).
		SetType(typedef.FileActivity).
		SetManufacturer(manufacturer).
		SetProduct(0).
		SetProductName(productName).
		SetTimeCreated(start).
		SetSerialNumber(0)

	records := make([]*mesgdef.Record, 0, len(ride.Samples))
	var (
		totalWatts uint64
		maxWatts   uint16
		maxCadence uint8
		maxHR      uint8
		hrSum      uint64
		hrCount    uint64
		cadSum     uint64
		cadCount   uint64
	)

	for i, s := range ride.Samples {
		record := mesgdef.NewRecord(nil).
			SetTimestamp(start.Add(time.Duration(s.Second) * time.Second)).
			SetPower(s.Watts)
		if ride.Road || ride.Flat {
			setDistance(record, ride.Samples, i)
		}
		if ride.Road {
			record.SetEnhancedAltitude(narrowU32(int64(math.Round((s.Altitude + 500) * 5))))
		}
		if s.Place != nil {
			record.SetPositionLatDegrees(s.Place.Lat).SetPositionLongDegrees(s.Place.Lon)
		}

		if s.Cadence > 0 {
			record.SetCadence(s.Cadence)
			cadSum += uint64(s.Cadence)
			cadCount++
			if s.Cadence > maxCadence {
				maxCadence = s.Cadence
			}
		}
		if s.HeartRate > 0 {
			record.SetHeartRate(s.HeartRate)
			hrSum += uint64(s.HeartRate)
			hrCount++
			if s.HeartRate > maxHR {
				maxHR = s.HeartRate
			}
		}

		totalWatts += uint64(s.Watts)
		if s.Watts > maxWatts {
			maxWatts = s.Watts
		}
		records = append(records, record)
	}

	// Two durations, and they are not the same number once a ride has gaps
	// (#1140). Garmin's cookbook draws the line and this follows it:
	//
	//   elapsed — wall clock, ride start to the end of the last record.
	//   timer   — time actually recording, which is one second per sample.
	//
	// Records are stamped from each sample's own offset, so deriving BOTH
	// from len(Samples) put the summary's end before the last record whenever
	// offsets were sparse: two samples at 0 s and 10 s wrote records up to
	// start+10 and a session ending at start+2. A file can pass byte and CRC
	// decoding with its summary contradicting its records like that.
	//
	// Nothing is invented here. A gap is the absence of samples, which is
	// stored data — not a pause event we made up. Where offsets are dense the
	// two are equal and every existing export is byte-identical: the three
	// callers in this repo all number samples `Second: i`, so this changes
	// only what the stateless endpoint's own client can already send.
	last := ride.Samples[len(ride.Samples)-1].Second
	elapsed := time.Duration(last+1) * time.Second
	elapsedMillis := narrowU32(elapsed.Milliseconds())
	timerMillis := narrowU32((time.Duration(len(ride.Samples)) * time.Second).Milliseconds())
	// Round rather than truncate: importers recompute averages from the records and
	// round, so truncating here makes our summary disagree with theirs by a watt.
	// Verified against Strava — 25140 W·s over 120 samples is 210 W, not 209.
	count := uint64(len(ride.Samples))
	avgWatts := narrowU16((totalWatts + count/2) / count)
	// 1 kJ = 1 kcal closely enough for cycling at ~24 % efficiency; this is the
	// convention every head unit uses.
	kilojoules := narrowU16(totalWatts / 1000)

	lap := mesgdef.NewLap(nil).
		SetTimestamp(start.Add(elapsed)).
		SetStartTime(start).
		SetTotalElapsedTime(elapsedMillis).
		SetTotalTimerTime(timerMillis).
		SetSport(typedef.SportCycling).
		SetAvgPower(avgWatts).
		SetMaxPower(maxWatts).
		SetTotalCalories(kilojoules).
		SetEvent(typedef.EventLap).
		SetEventType(typedef.EventTypeStop)

	session := mesgdef.NewSession(nil).
		SetTimestamp(start.Add(elapsed)).
		SetStartTime(start).
		SetTotalElapsedTime(elapsedMillis).
		SetTotalTimerTime(timerMillis).
		SetSport(typedef.SportCycling).
		// Strava reads this to classify the activity as a VirtualRide.
		SetSubSport(typedef.SubSportVirtualActivity).
		SetAvgPower(avgWatts).
		SetMaxPower(maxWatts).
		SetTotalCalories(kilojoules).
		SetFirstLapIndex(0).
		SetNumLaps(1).
		SetEvent(typedef.EventSession).
		SetEventType(typedef.EventTypeStop)

	if ride.Road || ride.Flat {
		ridden := roadCm(ride.Samples[len(ride.Samples)-1].Distance - ride.Samples[0].Distance)
		lap.SetTotalDistance(ridden)
		session.SetTotalDistance(ridden)
	}
	if cadCount > 0 {
		avg := narrowU8((cadSum + cadCount/2) / cadCount)
		lap.SetAvgCadence(avg).SetMaxCadence(maxCadence)
		session.SetAvgCadence(avg).SetMaxCadence(maxCadence)
	}
	if hrCount > 0 {
		avg := narrowU8((hrSum + hrCount/2) / hrCount)
		lap.SetAvgHeartRate(avg).SetMaxHeartRate(maxHR)
		session.SetAvgHeartRate(avg).SetMaxHeartRate(maxHR)
	}

	activityMesg := mesgdef.NewActivity(nil).
		SetTimestamp(start.Add(elapsed)).
		SetTotalTimerTime(timerMillis).
		SetNumSessions(1).
		SetType(typedef.ActivityManual).
		SetEvent(typedef.EventActivity).
		SetEventType(typedef.EventTypeStop)

	// Built by hand rather than via filedef.Activity.ToFIT, which emits Session before
	// Lap. The Activity file profile is ordered records -> laps -> session -> activity,
	// and that order is load-bearing for importers, so we own the sequence.
	fit := proto.FIT{Messages: make([]proto.Message, 0, len(records)+4)}
	fit.Messages = append(fit.Messages, fileID.ToMesg(nil))
	for _, record := range records {
		fit.Messages = append(fit.Messages, record.ToMesg(nil))
	}
	fit.Messages = append(fit.Messages,
		lap.ToMesg(nil),
		session.ToMesg(nil),
		activityMesg.ToMesg(nil),
	)

	var buf bytes.Buffer
	if err := encoder.New(&buf).Encode(&fit); err != nil {
		return nil, fmt.Errorf("fitexport: encode: %w", err)
	}
	return buf.Bytes(), nil
}

// setDistance writes how far record i has gone since the first, in the .fit's
// own scales: distance in centimetres, enhanced speed in mm/s. Rounded, as the
// height is (fifths of a metre above −500 m), where the library's scaled
// setters truncate.
func setDistance(record *mesgdef.Record, samples []Sample, i int) {
	s := samples[i]
	record.SetDistance(roadCm(s.Distance - samples[0].Distance))
	var speed float64
	if i > 0 {
		prev := samples[i-1]
		speed = (s.Distance - prev.Distance) / float64(s.Second-prev.Second)
	}
	record.SetEnhancedSpeed(narrowU32(int64(math.Round(speed * 1000))))
}

func roadCm(m float64) uint32 { return narrowU32(int64(math.Round(m * 100))) }

// MessageKinds lists the message numbers in the encoded file, in order. Tests assert
// on this rather than only on bytes: a library upgrade that reorders or drops a
// message would otherwise still produce a plausible file that Strava rejects.
func MessageKinds(data []byte) ([]typedef.MesgNum, error) {
	fit, err := decoder.New(bytes.NewReader(data)).Decode()
	if err != nil {
		return nil, fmt.Errorf("fitexport: decode: %w", err)
	}
	kinds := make([]typedef.MesgNum, 0, len(fit.Messages))
	for _, m := range fit.Messages {
		kinds = append(kinds, m.Num)
	}
	return kinds, nil
}
