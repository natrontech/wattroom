/**
 * What each cue sounds like (WATTROOM.md feel layer, #33): its tune, and the
 * recording it is played on. Data only; cues.ts is the engine that plays it.
 * Everything a ride makes is a recorded instrument (recorded/SOURCES.md):
 * bare oscillators and filtered noise are what a rider called beeps and static.
 */

/** What a cue can be struck on: recorded/instruments.flac holds one take or more of each (cue-graph.ts). */
export type Instrument = 'marimba' | 'cowbell' | 'drum' | 'wood';

export interface Voice {
	type: Instrument | OscillatorType;
	/** Hz: a marimba's or an oscillator's note. The others have none, and 440 is the take as it was recorded. */
	freq: number;
	/** offset from cue start, seconds */
	at: number;
	/** seconds before it is damped: an instrument rings on a little past it */
	dur: number;
	/** peak gain before the master mix, 0–1 */
	gain: number;
	/** An oscillator's sweep to this frequency across its life. */
	to?: number;
	/** An oscillator's pitch wobble, for a cat. */
	wobble?: { rate: number; depth: number };
	/** An oscillator's lowpass, swept. */
	filter?: { from: number; to: number };
}

export interface Cue {
	id: CueId;
	label: string;
	hint: string;
	voices: Voice[];
}

export type CueId =
	| 'countdown'
	| 'lead-in'
	| 'go'
	| 'poke'
	| 'klaxon'
	| 'elimination'
	| 'fanfare'
	| 'cheer'
	| 'cowbell'
	| 'reaction'
	| 'block'
	| 'join'
	| 'leave'
	| 'chat'
	| 'fault'
	| 'recover'
	| 'handoff'
	| 'shutter'
	| 'equip'
	| 'handup'
	| 'prime'
	| 'shift-up'
	| 'shift-down'
	| 'climb'
	| 'summit'
	| 'finale'
	| 'split'
	| 'match'
	| 'horn'
	| 'wheel-in'
	| 'wheel-out'
	| 'whoosh'
	| 'cuckoo'
	| 'purr'
	| 'blub';

/** A minor triad reads as tension, a major one as reward — the whole emotional vocabulary. */
const note = (semitonesFromA4: number) => 440 * 2 ** (semitonesFromA4 / 12);

/** One stroke on the marimba, in semitones from A4. */
const hit = (
	semitones: number,
	at: number,
	gain: number,
	dur = 0.3,
): Voice => ({
	type: 'marimba',
	freq: note(semitones),
	at,
	dur,
	gain,
});

export const CUES: Record<CueId, Cue> = {
	countdown: {
		id: 'countdown',
		label: 'Countdown tick',
		hint: 'Each of the last three seconds before a session starts — rising as zero approaches.',
		voices: [hit(4, 0, 0.31)],
	},

	// The 3-2-1 before a harder block (docs/spec/workouts.md). Not the start's
	// ticks: those say a session or a sprint starts. The block tone's own key
	// instead, and softer than it, so the tone lands as the answer. No lower
	// than A4: an octave down is gone on a phone's speaker.
	'lead-in': {
		id: 'lead-in',
		label: 'Harder block in 3-2-1',
		hint: 'Each of the last three seconds before a harder block — soft, rising into the block tone.',
		voices: [hit(0, 0, 0.17)],
	},

	go: {
		id: 'go',
		label: 'Go',
		hint: 'Zero. Higher and fuller than the ticks, so it is unmistakably the last one.',
		voices: [
			hit(11, 0, 0.38, 0.6),
			hit(6, 0, 0.23, 0.6),
			hit(-1, 0, 0.38, 0.6),
		],
	},

	poke: {
		id: 'poke',
		label: 'Poke',
		hint: 'One rider is asking for your attention. Clearer than presence, gentler than the sprint klaxon.',
		voices: [hit(2, 0, 0.23), hit(9, 0.14, 0.23), hit(14, 0.28, 0.23)],
	},

	// A roll on two notes, growing: it has to cut through a hard effort, and it
	// does that by moving, not by being harsh.
	klaxon: {
		id: 'klaxon',
		label: 'Sprint klaxon',
		hint: 'Three seconds before a sprint window opens. A fast roll, growing: the one cue allowed to be loud.',
		voices: Array.from({ length: 12 }, (_, i) =>
			hit(i % 2 ? 7 : 2, i * 0.075, 0.089 + i * 0.016, 0.12),
		),
	},

	elimination: {
		id: 'elimination',
		label: 'Elimination sting',
		hint: "You're out of a Backyard round, or you burned your last life.",
		voices: [
			hit(3, 0, 0.28),
			hit(0, 0.13, 0.28),
			hit(-4, 0.26, 0.32),
			hit(-9, 0.39, 0.36, 0.6),
		],
	},

	fanfare: {
		id: 'fanfare',
		label: 'Medal fanfare',
		hint: 'A medal, a category promotion, a level or an achievement gained, or a new best on a road. SPEC: promotions announce, demotions stay silent.',
		voices: [
			hit(0, 0, 0.29),
			hit(4, 0.11, 0.29),
			hit(7, 0.22, 0.29),
			hit(12, 0.33, 0.33, 0.7),
			hit(4, 0.33, 0.18, 0.7),
			hit(-12, 0.33, 0.29, 0.7),
		],
	},

	cheer: {
		id: 'cheer',
		label: 'Cheer',
		hint: "A spectator's cheer landing on your dashboard. Deliberately tiny — these arrive in bursts.",
		voices: [hit(7, 0, 0.13, 0.1), hit(16, 0.06, 0.13, 0.15)],
	},

	// The roadside's one fixed sound (#3022, ADR-0064): a cowbell struck twice,
	// over in under half a second, so a crowd of them is a clatter and no drone.
	cowbell: {
		id: 'cowbell',
		label: 'Cowbell',
		hint: 'Someone at the roadside rang the bell for you. The one sound a spectator can make that is not a rider reaction.',
		voices: [0, 0.15].map((at): Voice => ({
			type: 'cowbell',
			freq: 440,
			at,
			dur: 0.2,
			gain: 0.26,
		})),
	},

	reaction: {
		id: 'reaction',
		label: 'Rider reaction',
		hint: 'A flame or a skull from someone too gassed to talk. Softer than a cheer — it comes from inside the session.',
		voices: [hit(12, 0, 0.072, 0.1), hit(16, 0.06, 0.072, 0.12)],
	},

	block: {
		id: 'block',
		label: 'Block change',
		hint: 'Not in WATTROOM.md — proposed. The target just changed and you are not looking at the screen.',
		voices: [hit(0, 0, 0.16), hit(7, 0.1, 0.16)],
	},

	// Presence pair (#148): quiet chrome, not a klaxon. Rising = someone
	// arrived, falling = someone left — distinguishable without looking.
	join: {
		id: 'join',
		label: 'Rider joined',
		hint: 'Someone arrived in the voice channel. Two soft rising notes.',
		voices: [hit(-5, 0, 0.12), hit(2, 0.1, 0.12)],
	},

	leave: {
		id: 'leave',
		label: 'Rider left',
		hint: 'Someone left the voice channel. The join pair, reversed and softer.',
		voices: [hit(2, 0, 0.1), hit(-5, 0.1, 0.1)],
	},

	chat: {
		id: 'chat',
		label: 'Chat message',
		hint: 'A message landed — a chat channel or a DM. Quieter than a cheer — words wait.',
		voices: [hit(9, 0, 0.093, 0.12), hit(14, 0.07, 0.093, 0.15)],
	},

	// Team Relay's handover (#845): you are on front now, at 110 % FTP.
	// Deliberately not the klaxon: a sprint happens once, a relay rotates every
	// 60–90 s, and nothing repetitive survives an hour. Two notes up a fourth,
	// each doubled an octave down: directive, over in a quarter second.
	handoff: {
		id: 'handoff',
		label: 'You are on front',
		hint: 'Team Relay handed you the front. Go to the target now — clear without being the klaxon, because this comes round every minute.',
		voices: [
			hit(2, 0, 0.26),
			hit(-10, 0, 0.22),
			hit(7, 0.12, 0.29),
			hit(-5, 0.12, 0.22),
		],
	},

	// The fault pair (#834): a banner is the wrong channel on its own — the
	// rider is three metres away, sweating, not reading. Falling = something
	// broke, rising = it came back, and neither is allowed to sound like the
	// sprint klaxon, which means "go", not "stop".
	fault: {
		id: 'fault',
		label: 'Something broke',
		hint: 'A trainer, the connection, voice or the mic dropped — or an action failed. Two falling notes, urgent but not the klaxon.',
		voices: [hit(-2, 0, 0.27), hit(-9, 0.14, 0.3, 0.45)],
	},

	recover: {
		id: 'recover',
		label: 'Back online',
		hint: 'The fault cleared itself. The fault pair inverted, so the ear hears an answer.',
		voices: [hit(-9, 0, 0.2), hit(-2, 0.12, 0.23, 0.4)],
	},

	// The roadside and the world (#3209, ADR-0064): presence, never a ride
	// control, so each is quieter than anything a session says to the rider.
	shutter: {
		id: 'shutter',
		label: 'Photo',
		hint: 'A photo was taken. Two small clicks of wood, open and shut.',
		voices: [
			{ type: 'wood', freq: 740, at: 0, dur: 0.05, gain: 0.051 },
			{ type: 'wood', freq: 590, at: 0.07, dur: 0.05, gain: 0.051 },
		],
	},

	equip: {
		id: 'equip',
		label: 'Kit on',
		hint: 'Something new went on your bike or your kit. Two soft notes; nothing to act on.',
		voices: [hit(4, 0, 0.11, 0.2), hit(11, 0.08, 0.11, 0.25)],
	},

	handup: {
		id: 'handup',
		label: 'Hand-up',
		hint: 'A bottle from the roadside. Presence only (ADR-0064): it sounds, and changes nothing you ride.',
		voices: [hit(0, 0, 0.069, 0.12), hit(7, 0.06, 0.069, 0.15)],
	},

	// A spectator opened a scored window (ADR-0064): three notes up, no roll. A
	// Prime changes what is scored, never the trainer, so it must not sound
	// like "sprint now".
	prime: {
		id: 'prime',
		label: 'Prime open',
		hint: 'A spectator opened a Prime — a scored window that leaves your trainer alone. Gentler than the sprint klaxon.',
		voices: [hit(5, 0, 0.19), hit(9, 0.12, 0.19), hit(12, 0.24, 0.22, 0.45)],
	},

	// A virtual gear (ADR-0084, #3330): one soft click of wood, higher for
	// Harder and lower for Easier. Quiet, since a road has a rider shifting
	// every few seconds.
	'shift-up': {
		id: 'shift-up',
		label: 'Shift harder',
		hint: 'A virtual gear went harder. One soft click, high.',
		voices: [{ type: 'wood', freq: 554, at: 0, dur: 0.06, gain: 0.097 }],
	},

	'shift-down': {
		id: 'shift-down',
		label: 'Shift easier',
		hint: 'A virtual gear went easier. One soft click, low.',
		voices: [{ type: 'wood', freq: 349, at: 0, dur: 0.06, gain: 0.094 }],
	},

	// A road's climbs (#3645): the climb card opens, and its top is reached.
	// Rising a fourth says "up ahead" without the sprint's urgency; the top
	// resolves it, the way recover answers fault.
	climb: {
		id: 'climb',
		label: 'Climb ahead',
		hint: 'A classified climb starts soon: the climb card opens. Two notes rising a fourth.',
		voices: [hit(-5, 0, 0.22), hit(0, 0.18, 0.25, 0.45)],
	},

	summit: {
		id: 'summit',
		label: 'Summit',
		hint: 'Over the top of the climb, or a week added to a rider streak in the lounge. A major arpeggio, up.',
		voices: [hit(4, 0, 0.2), hit(7, 0.11, 0.2), hit(12, 0.22, 0.23, 0.5)],
	},

	// The line you ride up to in the world, a finish or the top of a climb:
	// the paper going off either side, two soft thumps with no crack to them.
	// The people there are the ambience's (ambience.ts), under the 3D world fader.
	finale: {
		id: 'finale',
		label: 'Line ahead',
		hint: 'You ride up to a finish, a lap’s end or the top of a climb in the 3D world: the paper goes off.',
		// On the paper's own beat (finale.ts VOLLEYS_S).
		voices: [0, 0.55].map((at): Voice => ({
			type: 'drum',
			freq: 440,
			at,
			dur: 0.35,
			gain: at ? 0.11 : 0.15,
		})),
	},

	// Your ghost's gap called along a road (#3246): a bike computer's lap
	// call, the same note twice, so it never reads as a fault or a reward.
	split: {
		id: 'split',
		label: 'Split call',
		hint: 'Your ghost’s gap, called at a quarter, halfway, three quarters and 500 m to go. The same short note twice.',
		voices: [hit(12, 0, 0.14, 0.12), hit(12, 0.15, 0.14, 0.2)],
	},

	// A match burns (#3263): a quarter of your W′ is spent. One low stroke,
	// so it reads as effort and never as a reward.
	match: {
		id: 'match',
		label: 'Match burnt',
		hint: 'A quarter of your W′ is spent: one of the RACE page’s four matches burns. One low, soft stroke.',
		voices: [hit(-12, 0, 0.11, 0.4)],
	},

	// The pacer's call (#3281): high, then a fourth down. It sounds when you
	// pick a pacer, and at hairpins within 50 m.
	horn: {
		id: 'horn',
		label: 'Pacer call',
		hint: 'The pacer you picked, and the pacer near you at a hairpin. Two tones, high then low.',
		voices: [hit(7, 0, 0.25, 0.25), hit(2, 0.2, 0.25, 0.4)],
	},

	// The wheel (#3265): low and soft, since a race enters and leaves wheels all
	// the time. Down into one, out of the wind; up again out of it. A rider
	// going by is one note, panned to the side they passed on. Never a rush of
	// air: noise that short is heard as static.
	'wheel-in': {
		id: 'wheel-in',
		label: 'Into a wheel',
		hint: 'You are in a rider’s wheel and out of the wind. Two low notes, falling.',
		voices: [hit(-5, 0, 0.065, 0.2), hit(-12, 0.11, 0.065, 0.3)],
	},
	'wheel-out': {
		id: 'wheel-out',
		label: 'Into the wind',
		hint: 'Out of the wheel and into the wind. Two low notes, rising.',
		voices: [hit(-12, 0, 0.063, 0.2), hit(-5, 0.11, 0.063, 0.3)],
	},
	whoosh: {
		id: 'whoosh',
		label: 'Rider going by',
		hint: 'A rider passed you, or you passed one: one soft note on that side.',
		voices: [hit(-8, 0, 0.081, 0.2)],
	},

	// The lounge's own (docs/spec/lounge.md): quiet, as a room is, and each
	// over in well under a second so a busy room clatters rather than drones.
	cuckoo: {
		id: 'cuckoo',
		label: 'Cuckoo',
		hint: 'The lounge clock calls: two notes down a major third, the bird every child knows.',
		voices: [
			{ type: 'sine', freq: note(7), at: 0, dur: 0.16, gain: 0.16 },
			{ type: 'sine', freq: note(3), at: 0.2, dur: 0.24, gain: 0.14 },
		],
	},

	purr: {
		id: 'purr',
		label: 'Purr',
		hint: 'The lounge cat, petted: a low rumble that wobbles, felt more than heard.',
		voices: [
			{
				type: 'sawtooth',
				freq: 55,
				at: 0,
				dur: 0.6,
				gain: 0.12,
				wobble: { rate: 22, depth: 6 },
				filter: { from: 260, to: 180 },
			},
		],
	},

	blub: {
		id: 'blub',
		label: 'Blub',
		hint: 'The goldfish jumped: one bubble, a quick upward sweep.',
		voices: [
			{
				type: 'sine',
				freq: note(-2),
				to: note(10),
				at: 0,
				dur: 0.09,
				gain: 0.16,
			},
		],
	},
};
