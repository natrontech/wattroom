package stats

import "time"

// The rider's calendar day (#2063, ADR-0016's second 2026-09-10 amendment, and the
// day-boundary rule in docs/SPEC.md). Four surfaces used to disagree about
// when a rider's day starts — the rider page's month read `users.timezone`
// while Load, the streak week and the achievement clock bucketed at UTC — so
// a ride finished at 21:00 CET was on today in one place and tomorrow in
// three others. Everything rider-scoped now buckets here.
//
// Crew-scoped buckets stay at UTC on purpose: a crew's riders are in several
// zones and a crew has no zone of its own.

// Zone is the zone a rider's own days are counted in: the one the browser
// reported, or UTC when it never did or reported a name we will not use.
// `users.timezone` is nullable — a rider who has never opened the app in a
// browser that told us has no zone at all.
func Zone(tz *string) *time.Location {
	if tz == nil || *tz == "" || *tz == localZone {
		return time.UTC
	}
	loc, err := time.LoadLocation(CanonicalZone(*tz))
	if err != nil {
		return time.UTC
	}
	return loc
}

// CanonicalZone is a zone name as Postgres knows it: an old link name the
// tz database keeps for compatibility becomes the zone it links to, and
// every other name stays as it is. Chrome reports zones through ICU, which
// still says Asia/Calcutta, Europe/Kiev or America/Buenos_Aires. Go loads
// those, but the postgres:18 image (Debian, without tzdata-legacy) does not
// know them, so `at time zone` failed: the rider's own page 500'd and the
// streak bonus was lost without a word. Zone maps through this, so a name
// stored before the mapping heals on read.
func CanonicalZone(name string) string {
	if current, ok := legacyZones[name]; ok {
		return current
	}
	return name
}

// legacyZones is every name Go's tzdata loads and Postgres 18 refuses, to
// the zone the tz database's `backward` file links it to (a zone.tab name
// where the link goes to a merged zone). TestLegacyZonesCoverWhatPostgresRefuses
// keeps it complete against the Go and the Postgres it runs with.
var legacyZones = map[string]string{
	"Africa/Asmera":                    "Africa/Nairobi",
	"America/Argentina/ComodRivadavia": "America/Argentina/Catamarca",
	"America/Buenos_Aires":             "America/Argentina/Buenos_Aires",
	"America/Catamarca":                "America/Argentina/Catamarca",
	"America/Cordoba":                  "America/Argentina/Cordoba",
	"America/Fort_Wayne":               "America/Indiana/Indianapolis",
	"America/Godthab":                  "America/Nuuk",
	"America/Indianapolis":             "America/Indiana/Indianapolis",
	"America/Jujuy":                    "America/Argentina/Jujuy",
	"America/Knox_IN":                  "America/Indiana/Knox",
	"America/Louisville":               "America/Kentucky/Louisville",
	"America/Mendoza":                  "America/Argentina/Mendoza",
	"America/Rosario":                  "America/Argentina/Cordoba",
	"Antarctica/South_Pole":            "Pacific/Auckland",
	"Asia/Ashkhabad":                   "Asia/Ashgabat",
	"Asia/Calcutta":                    "Asia/Kolkata",
	"Asia/Choibalsan":                  "Asia/Ulaanbaatar",
	"Asia/Chungking":                   "Asia/Shanghai",
	"Asia/Dacca":                       "Asia/Dhaka",
	"Asia/Katmandu":                    "Asia/Kathmandu",
	"Asia/Macao":                       "Asia/Macau",
	"Asia/Rangoon":                     "Asia/Yangon",
	"Asia/Saigon":                      "Asia/Ho_Chi_Minh",
	"Asia/Thimbu":                      "Asia/Thimphu",
	"Asia/Ujung_Pandang":               "Asia/Makassar",
	"Asia/Ulan_Bator":                  "Asia/Ulaanbaatar",
	"Atlantic/Faeroe":                  "Atlantic/Faroe",
	"Australia/ACT":                    "Australia/Sydney",
	"Australia/LHI":                    "Australia/Lord_Howe",
	"Australia/NSW":                    "Australia/Sydney",
	"Australia/North":                  "Australia/Darwin",
	"Australia/Queensland":             "Australia/Brisbane",
	"Australia/South":                  "Australia/Adelaide",
	"Australia/Tasmania":               "Australia/Hobart",
	"Australia/Victoria":               "Australia/Melbourne",
	"Australia/West":                   "Australia/Perth",
	"Brazil/Acre":                      "America/Rio_Branco",
	"Brazil/DeNoronha":                 "America/Noronha",
	"Brazil/East":                      "America/Sao_Paulo",
	"Brazil/West":                      "America/Manaus",
	"Canada/Atlantic":                  "America/Halifax",
	"Canada/Central":                   "America/Winnipeg",
	"Canada/Eastern":                   "America/Toronto",
	"Canada/Mountain":                  "America/Edmonton",
	"Canada/Newfoundland":              "America/St_Johns",
	"Canada/Pacific":                   "America/Vancouver",
	"Canada/Saskatchewan":              "America/Regina",
	"Canada/Yukon":                     "America/Whitehorse",
	"Chile/Continental":                "America/Santiago",
	"Chile/EasterIsland":               "Pacific/Easter",
	"Cuba":                             "America/Havana",
	"Egypt":                            "Africa/Cairo",
	"Eire":                             "Europe/Dublin",
	"Europe/Kiev":                      "Europe/Kyiv",
	"Europe/Uzhgorod":                  "Europe/Kyiv",
	"Europe/Zaporozhye":                "Europe/Kyiv",
	"GB":                               "Europe/London",
	"GB-Eire":                          "Europe/London",
	"Greenwich":                        "Etc/GMT",
	"Hongkong":                         "Asia/Hong_Kong",
	"Iceland":                          "Atlantic/Reykjavik",
	"Iran":                             "Asia/Tehran",
	"Israel":                           "Asia/Jerusalem",
	"Jamaica":                          "America/Jamaica",
	"Japan":                            "Asia/Tokyo",
	"Kwajalein":                        "Pacific/Kwajalein",
	"Libya":                            "Africa/Tripoli",
	"Mexico/BajaNorte":                 "America/Tijuana",
	"Mexico/BajaSur":                   "America/Mazatlan",
	"Mexico/General":                   "America/Mexico_City",
	"NZ":                               "Pacific/Auckland",
	"NZ-CHAT":                          "Pacific/Chatham",
	"Navajo":                           "America/Denver",
	"PRC":                              "Asia/Shanghai",
	"Pacific/Enderbury":                "Pacific/Kanton",
	"Pacific/Ponape":                   "Pacific/Pohnpei",
	"Pacific/Truk":                     "Pacific/Chuuk",
	"Poland":                           "Europe/Warsaw",
	"Portugal":                         "Europe/Lisbon",
	"ROC":                              "Asia/Taipei",
	"ROK":                              "Asia/Seoul",
	"Singapore":                        "Asia/Singapore",
	"Turkey":                           "Europe/Istanbul",
	"US/Alaska":                        "America/Anchorage",
	"US/Aleutian":                      "America/Adak",
	"US/Arizona":                       "America/Phoenix",
	"US/Central":                       "America/Chicago",
	"US/East-Indiana":                  "America/Indiana/Indianapolis",
	"US/Eastern":                       "America/New_York",
	"US/Hawaii":                        "Pacific/Honolulu",
	"US/Indiana-Starke":                "America/Indiana/Knox",
	"US/Michigan":                      "America/Detroit",
	"US/Mountain":                      "America/Denver",
	"US/Pacific":                       "America/Los_Angeles",
	"US/Samoa":                         "Pacific/Pago_Pago",
	"Universal":                        "Etc/UTC",
	"W-SU":                             "Europe/Moscow",
}

// localZone is the one name LoadLocation accepts that we must refuse. It
// resolves to the SERVER's zone, which is precisely what a rider's day is not
// allowed to depend on, and it is a name Postgres does not know at all — `at
// time zone 'Local'` is an error, so letting it through cost the rider their
// streak bonus without a word and 500'd their own page. POST /api/me/timezone
// validates with LoadLocation and so accepts it from any client.
const localZone = "Local"

// ZoneName is Zone's answer as Postgres wants it, for the queries that bucket
// in SQL (`at time zone $tz`). Derived from Zone rather than validated again,
// so the SQL and the Go cannot disagree about which zone a rider is in.
func ZoneName(tz *string) string {
	return Zone(tz).String()
}

// DayStart is the bucket key for the day t falls on in loc: t's local
// calendar date, returned as UTC midnight.
//
// UTC midnight rather than local midnight is deliberate. These are bucket
// keys, not instants: they are compared with Equal, stepped with AddDate and
// formatted as dates, and the other half of every comparison is a bare date
// out of Postgres, which pgx hands back as UTC midnight. A local-midnight key
// carries the same calendar day and never compares equal to one of those, so
// mixing the two silently finds nothing rather than failing loudly.
func DayStart(t time.Time, loc *time.Location) time.Time {
	y, m, d := t.In(loc).Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
}

// DayKey is DayStart as the string the daily-load maps are keyed by.
func DayKey(t time.Time, loc *time.Location) string {
	return DayStart(t, loc).Format(time.DateOnly)
}

// WeekStart is the Monday of t's week in loc, as UTC midnight — the streak's
// bucket, matching Postgres `date_trunc('week', started_at at time zone tz)`,
// whose rows this is compared against. See DayStart on why UTC midnight.
func WeekStart(t time.Time, loc *time.Location) time.Time {
	local := t.In(loc)
	y, m, d := local.Date()
	offset := (int(local.Weekday()) + 6) % 7
	return time.Date(y, m, d-offset, 0, 0, 0, 0, time.UTC)
}
