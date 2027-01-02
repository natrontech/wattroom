/**
 * Every sound the app makes, and its name for the caption (WATTROOM.md feel
 * layer, #33). Each is one finished recording, `pack/<id>.mp3`; cues.ts plays
 * it. How they are made, and from what: pack/SOURCES.md.
 *
 * One family, one instrument, so a rider knows who is speaking before they
 * know what was said. An event gets the sound that means it, never another
 * one moved up or down: a rider cannot tell a fifth from a fourth mid-effort.
 */
export const CUES = {
	// The ride, harp and plucked strings: what your legs do next.
	'count-3': 'Starting in 3',
	'count-2': 'Starting in 2',
	'count-1': 'Starting in 1',
	go: 'Go',
	/** The last three seconds before a harder block: soft, rising into `harder`. */
	'lead-3': 'Harder block in 3',
	'lead-2': 'Harder block in 2',
	'lead-1': 'Harder block in 1',
	harder: 'The target went up',
	easier: 'The target went down',
	pause: 'Paused',
	resume: 'Resumed',
	/** Strokes that speed up, strokes that slow down: the cadence itself. */
	'cadence-faster': 'Pedal faster',
	'cadence-slower': 'Pedal slower',
	'cadence-good': 'Cadence on target',
	/** A bike computer's lap call, the same note twice: a mark went by. */
	split: 'Split',
	match: 'A match burnt',
	'wheel-in': 'In a wheel',
	'wheel-out': 'In the wind',
	pass: 'A rider going by',

	// The contest, brass and timpani.
	/** A roll that climbs for three seconds, under the last two ticks, into `go`. */
	sprint: 'Sprint in 3 seconds',
	handoff: 'You are on front',
	podium: 'The result is in',
	medal: 'A medal',
	'level-up': 'Level up',
	finish: 'Finished',
	elimination: 'A rider is out',
	'life-lost': 'You lost a life',

	// The road, a horn in the mountains.
	climb: 'Climb ahead',
	summit: 'Summit',
	/** On the beat of the paper going off (finale.ts). */
	finale: 'Line ahead',
	/** The pacer's. */
	bell: 'The pacer',

	// People, a kalimba.
	join: 'Someone joined',
	leave: 'Someone left',
	away: 'Someone stepped away',
	back: 'Someone is back',
	invite: 'A session is open',
	share: 'A screen share started',

	// What they send: a hand chime for words, the thing itself for the rest.
	chat: 'Chat message',
	poke: 'Someone wants you',
	bottle: 'A bottle',
	reaction: 'A reaction',
	cheer: 'A cheer',
	cheers: 'The crowd cheers',
	cowbell: 'Cowbell',

	// Your own controls: clicks.
	'mic-on': 'Mic on',
	'mic-off': 'Mic muted',
	on: 'On',
	off: 'Off',
	'shift-up': 'Shift harder',
	'shift-down': 'Shift easier',
	shutter: 'Photo',
	equip: 'Ready',

	// Trouble and its end, a piano over low strings.
	fault: 'Something broke',
	recover: 'Back online',

	// The lounge's own things.
	cuckoo: 'Cuckoo',
	purr: 'Purr',
	blub: 'Blub',
	lamp: 'The lamp',
	stove: 'The stove',
	window: 'The window',
	swish: 'Swish',
} as const;

export type CueId = keyof typeof CUES;
