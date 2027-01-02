package stats

import (
	"math"
	"time"

	"github.com/natrontech/wattroom/server/internal/protocol"
)

// Training-load math per docs/SPEC.md (Training load) and ADR-0016: Coggan's
// published formulas under trademark-safe names. Nothing here invents a number.

// NormPower is the 30 s rolling average of 1 Hz power, each value to the 4th
// power, meaned, 4th-rooted. Short rides return plain average power.
func NormPower(watts []int) int {
	if len(watts) == 0 {
		return 0
	}
	if len(watts) < protocol.NormPowerMinSeconds {
		sum := 0
		for _, w := range watts {
			sum += w
		}
		return int(math.Round(float64(sum) / float64(len(watts))))
	}
	const window = 30
	var rollSum int
	var mean4 float64
	n := 0
	for i, w := range watts {
		rollSum += w
		if i >= window {
			rollSum -= watts[i-window]
		}
		if i >= window-1 {
			avg := float64(rollSum) / window
			mean4 += avg * avg * avg * avg
			n++
		}
	}
	return int(math.Round(math.Pow(mean4/float64(n), 0.25)))
}

// Load is Intensity² × hours × 100 — one hour exactly at FTP = 100.
func Load(normWatts, ftpWatts, seconds int) float64 {
	if normWatts <= 0 || ftpWatts <= 0 || seconds <= 0 {
		return 0
	}
	intensity := float64(normWatts) / float64(ftpWatts)
	return intensity * intensity * (float64(seconds) / 3600) * 100
}

// FormPoint is one day of the Fitness/Fatigue/Form series.
type FormPoint struct {
	Date    string  `json:"date"` // the rider's own day (#2063), YYYY-MM-DD
	Fitness float64 `json:"fitness"`
	Fatigue float64 `json:"fatigue"`
	Form    float64 `json:"form"`
}

// FitnessSeries runs the 42/7-day EWMAs over daily Load from the first ride
// day through today (a day without rides is 0). Days are the rider's own, in
// loc (#2063) — same as the keys the caller built dailyLoad with, which is
// why loc is passed rather than assumed. dailyLoad keys are YYYY-MM-DD.
func FitnessSeries(dailyLoad map[string]float64, first, today time.Time, loc *time.Location) []FormPoint {
	first = DayStart(first, loc)
	today = DayStart(today, loc)
	if today.Before(first) {
		return nil
	}
	var fitness, fatigue float64
	out := make([]FormPoint, 0, int(today.Sub(first).Hours()/24)+1)
	for d := first; !d.After(today); d = d.AddDate(0, 0, 1) {
		form := fitness - fatigue // yesterday's values, deliberately (SPEC)
		load := dailyLoad[d.Format(time.DateOnly)]
		fitness += (load - fitness) / 42
		fatigue += (load - fatigue) / 7
		out = append(out, FormPoint{
			Date: d.Format(time.DateOnly), Fitness: fitness, Fatigue: fatigue, Form: form,
		})
	}
	return out
}

// Suggestion is SPEC's "Suggested for today": a hint with a one-clause why,
// never a gate. Intent maps to workout focuses client-side.
type Suggestion struct {
	Intent string `json:"intent"` // recover | restart | endurance | intensity
	Why    string `json:"why"`
}

// Hard says whether a ride was one: SPEC's floor of intensity, held long
// enough to count.
func Hard(normWatts, ftpWatts, seconds int) bool {
	return ftpWatts > 0 && seconds >= hardSeconds &&
		float64(normWatts) >= hardIntensity*float64(ftpWatts)
}

const (
	hardIntensity = 0.80
	hardSeconds   = 20 * 60
	// hardDaysWeek is how many hard days a week holds before the next ride is
	// better easy.
	hardDaysWeek = 2
)

// Recent is what SuggestToday reads about a rider's last days.
type Recent struct {
	FormPct                       float64
	Fitness, FitnessWeekAgo       float64
	YesterdayLoad, MedianRideLoad float64
	DaysSinceLast                 int
	// Days with a hard ride among the last seven, today among them, and
	// whether the latest was today or yesterday.
	HardDays int
	JustHard bool
}

// SuggestToday runs SPEC's rule table: first match wins. Callers enforce the
// 28-day cold start.
func SuggestToday(r Recent) *Suggestion {
	switch {
	case r.FormPct < -30:
		return &Suggestion{Intent: "recover", Why: "carrying serious load"}
	case r.DaysSinceLast >= 14:
		return &Suggestion{Intent: "restart", Why: "first ride back after a break"}
	case r.MedianRideLoad > 0 && r.YesterdayLoad > 1.5*r.MedianRideLoad:
		return &Suggestion{Intent: "endurance", Why: "yesterday was big"}
	case r.Fitness-r.FitnessWeekAgo > 8:
		return &Suggestion{Intent: "endurance", Why: "load is climbing fast"}
	case r.JustHard:
		return &Suggestion{Intent: "endurance", Why: "an easy one after a hard one"}
	case r.FormPct >= 5:
		return &Suggestion{Intent: "intensity", Why: "you're fresh"}
	case r.HardDays >= hardDaysWeek:
		return &Suggestion{Intent: "endurance", Why: "two hard days in the last week already"}
	case r.HardDays == 1:
		return &Suggestion{Intent: "intensity", Why: "room for one more hard ride this week"}
	default:
		return &Suggestion{Intent: "intensity", Why: "no hard ride in the last week"}
	}
}

// FormZone maps percentage form (form / fitness × 100) onto SPEC's five
// zones. Zone words describe the day, never the rider (ADR-0016).
func FormZone(formPct float64) string {
	switch {
	case formPct > 20:
		return "transition"
	case formPct >= 5:
		return "fresh"
	case formPct >= -10:
		return "grey"
	case formPct >= -30:
		return "optimal"
	default:
		return "high_risk"
	}
}
