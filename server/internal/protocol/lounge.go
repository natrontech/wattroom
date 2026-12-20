package protocol

// LoungeState is the shared half of a voice channel's lounge (ADR-0094): what
// any rider in the channel may flip for everyone in it. Ephemeral, like a
// channel event: the hub holds it while the channel is up and nothing keeps
// it. The zero value is the scene as it opens, so a channel nobody has touched
// sends nothing.
type LoungeState struct {
	// The desk lamp, which the scene opens with on.
	LampOff bool `json:"lampOff,omitempty"`
	// From LoungeWeathers. "" is rain, the scene's default.
	Weather string `json:"weather,omitempty"`
	// How often the cat has been petted since the channel came up. Every
	// screen wakes its cat when this goes up, so a pet is seen by everyone.
	Pets int `json:"pets,omitempty"`
	// From LoungeRadioStyles: house radio plays that style for everyone in the
	// channel. "" is Records, real CC0 lofi tracks; "chip", "ambient",
	// "synthwave" and "acoustic" are crates of real tracks too, and "mix" is
	// Synth, the station generated in the browser. "lofi" is kept for clients
	// from before the crates; they play their generated lofi.
	RadioStyle string `json:"radioStyle,omitempty"`
	// How far house radio runs ahead of the server clock, in ms. Next track
	// moves it on to the next record or tune's start, so every screen skips
	// together; it only ever grows, so a flip carrying an old value cannot
	// play a skipped track again.
	RadioShiftMs int64 `json:"radioShiftMs,omitempty"`
	// The stove is lit and the room glows warm. It never changes what plays.
	Fire bool `json:"fire,omitempty"`
	// From LoungeMoods: the preset that set the window, lamp and fire
	// together, and the sky the room is lit by. The radio is never part of it,
	// and a lamp, stove or weather changed by hand keeps it. "" is none, the
	// window at Zurich's hour.
	Mood string `json:"mood,omitempty"`
	// The advent calendar's last door opened, by Zurich's date
	// ("2026-12-04"): it and every door before it stand open. It never goes
	// back, and a date past tomorrow is dropped.
	Advent string `json:"advent,omitempty"`
	// When two riders smashed the Escalade marmite together, in Unix ms. The
	// hub sets it from their smash emotes; a client's value is ignored.
	SmashedAt int64 `json:"smashedAt,omitempty"`
}

// LoungeOp is one rider's change to the lounge: only the parts it names,
// which the hub applies to its own copy. Two riders flipping different
// things in the same tick both land, where a whole LoungeState from each
// would leave only the second. An absent field is left as it is.
type LoungeOp struct {
	LampOff *bool `json:"lampOff,omitempty"`
	// From LoungeWeathers.
	Weather *string `json:"weather,omitempty"`
	Fire    *bool   `json:"fire,omitempty"`
	// From LoungeMoods, or "" for none: the window at Zurich's hour.
	Mood *string `json:"mood,omitempty"`
	// From LoungeRadioStyles, or "" for records.
	RadioStyle *string `json:"radioStyle,omitempty"`
	// Where house radio skips to; it only ever grows.
	RadioShiftMs *int64 `json:"radioShiftMs,omitempty"`
	// A pet of the cat: one more, whatever else the op carries.
	Pet bool `json:"pet,omitempty"`
	// Today's advent door as a Zurich date (YYYY-MM-DD): every door through
	// it is open. It only ever grows.
	Advent *string `json:"advent,omitempty"`
}

// LoungeWeathers is the closed set behind the lounge's window. The client keeps
// its own copy in web/src/lib/lounge/state.ts, read side by side in a test.
var LoungeWeathers = []string{"rain", "clear", "snow"}

// LoungeRadioStyles is the closed set of house radio styles a channel may
// pick. The client keeps its own copy in web/src/lib/lounge/state.ts.
var LoungeRadioStyles = []string{"mix", "lofi", "chip", "ambient", "synthwave", "acoustic"}

// LoungeMoods is the closed set of moods a channel may pick. The client keeps
// its own copy, with what each sets, in web/src/lib/lounge/state.ts.
var LoungeMoods = []string{"rainy", "snow", "sunny", "arcade"}

// MaxRoomSeat is how many places the cozy room has: the sofa's four, then the
// room's others. The client keeps their positions, in web/src/lib/lounge/scene.ts.
const MaxRoomSeat = 12

// LoungeEmotes is the closed set of what a rider can do for a moment in the
// cozy room. A heart goes to someone; a stadium starts the wave along the
// whole room on every screen; a smash hits the Escalade marmite and a dip
// goes into the fondue (docs/spec/lounge.md); the rest are their own.
var LoungeEmotes = []string{"wave", "dance", "cheers", "stretch", "heart", "stadium", "smash", "dip"}

// RoomAct is a rider's move in the cozy room. Paint, like the lounge itself:
// it never reaches a ride.
type RoomAct struct {
	// The place they took, from 1 to MaxRoomSeat; 0 lets the room seat them.
	// Absent leaves them where they are.
	Seat *int `json:"seat,omitempty"`
	// From LoungeEmotes.
	Emote string `json:"emote,omitempty"`
	// Whose heart it is: a rider's id.
	To string `json:"to,omitempty"`
	// A flip of the lamp, the window, the stove, the mood or house radio,
	// or a pet of the cat, for everyone in the channel.
	Lounge *LoungeOp `json:"lounge,omitempty"`
}

// RoomItem is something a crew can put in its cozy room: bought in Batzen,
// or, with Hours, unlocked by that much time together and never bought.
type RoomItem struct {
	Slot  string `json:"slot"`
	Price int32  `json:"price"`
	Hours int32  `json:"hours,omitempty"`
}

// RoomItems is the closed set of what a crew can furnish with, by id. The
// client keeps how each looks, in web/src/lib/lounge/furnish.ts.
var RoomItems = map[string]RoomItem{
	"rug.forest":   {"rug", 60, 0},
	"rug.navy":     {"rug", 60, 0},
	"rug.sand":     {"rug", 60, 0},
	"sofa.mustard": {"sofa", 120, 0},
	"sofa.forest":  {"sofa", 120, 0},
	"sofa.rose":    {"sofa", 120, 0},
	"wall.stripes": {"wall", 80, 0},
	"wall.plain":   {"wall", 80, 0},
	"sign.initial": {"sign", 100, 0},
	// Unlocked by the crew's time together in voice (docs/spec/lounge.md).
	"rug.fondue":  {"rug", 0, 10},
	"sofa.velvet": {"sofa", 0, 25},
	"sign.bike":   {"sign", 0, 50},
}

// The arcade's games (docs/spec/lounge.md). The client keeps how each plays,
// in web/src/lib/lounge/games/.
const (
	ArcadeBergpreis = "bergpreis"
	ArcadeFeedZone  = "feedzone"
	ArcadeDarts     = "darts"
	ArcadeBunnyHop  = "bunnyhop"
	ArcadePump      = "pump"
	ArcadeCadence   = "cadence"
)

// ArcadeMax is the closed set of the arcade's games, each with more than a
// perfect run of it can reach.
var ArcadeMax = map[string]int32{
	ArcadeBergpreis: 9999,
	ArcadeFeedZone:  9999,
	ArcadeDarts:     180,
	ArcadeBunnyHop:  9999,
	ArcadePump:      500,
	ArcadeCadence:   9999,
	// Matches won in a day: the hub writes these, never a client.
	ArcadeToeggeli: 1000,
}

// LoungeVisitors is the closed set of the album's rare visitors. The client
// keeps its own copy, VISITORS in web/src/lib/lounge/moments.ts.
var LoungeVisitors = []string{
	"fox", "cow", "star", "rainbow", "snail", "hedgehog",
	"mouse", "ibex", "sleigh", "bat", "drone", "marmot",
}

// LoungeMoments is the closed set of what a crew did together that the
// album keeps beside its visitors: "proscht" is three cheers within 5 s.
// The client keeps its own copy, MOMENTS in web/src/lib/lounge/album.ts.
var LoungeMoments = []string{"proscht"}

// HouseRadioTitle is house radio's line on the deck and in the channel's
// events: the station is generated, so it has no title of its own.
const HouseRadioTitle = "House radio"
