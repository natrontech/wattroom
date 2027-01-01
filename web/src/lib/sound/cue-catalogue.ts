/**
 * What each cue sounds like (WATTROOM.md feel layer, #33): the voices —
 * oscillator, sweep, envelope, filter — per cue id. Data only; cues.ts is
 * the engine that plays it. Split for size (code-quality.md).
 */

/** What every voice has, whatever makes the sound. */
interface Envelope {
	/** offset from cue start, seconds */
	at: number;
	dur: number;
	/** peak gain before the master mix, 0–1 */
	gain?: number;
	/** seconds to that peak: a strike unless it says otherwise, a swell when it does (the crowd's) */
	rise?: number;
	/**
	 * A filter sweep: lowpass unless it says otherwise — the single most
	 * synthwave-sounding thing available. A bandpass is for a struck metal
	 * body, which is all partials and no floor (the cowbell).
	 */
	filter?: { from: number; to?: number; q?: number; type?: 'bandpass' };
}

export interface Voice extends Envelope {
	type: OscillatorType;
	/** start frequency in Hz */
	freq: number;
	/** sweep to this frequency across the voice's life */
	to?: number;
	/** cents; a little detune is what stops a square wave sounding like a phone */
	detune?: number;
	/** pitch wobble, for klaxons */
	wobble?: { rate: number; depth: number };
}

/** White noise through the filter — a click, not a note (#3209). */
export interface NoiseVoice extends Envelope {
	type: 'noise';
}

export interface Cue {
	id: CueId;
	label: string;
	hint: string;
	voices: (Voice | NoiseVoice)[];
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
const A4 = 440;
const note = (semitonesFromA4: number) =>
	A4 * Math.pow(2, semitonesFromA4 / 12);

export const CUES: Record<CueId, Cue> = {
	countdown: {
		id: 'countdown',
		label: 'Countdown tick',
		hint: 'Each of the last three seconds before a session starts — rising as zero approaches.',
		voices: [
			{
				type: 'square',
				freq: note(4),
				at: 0,
				dur: 0.09,
				gain: 0.5,
				detune: 6,
				filter: { from: 2600, to: 1400 },
			},
		],
	},

	// The 3-2-1 before a harder block (docs/spec/workouts.md). Not the start's
	// ticks: those say a session or a sprint starts, and they outshout the block
	// tone this counts to. The block tone's own voice and key instead, about
	// 2 LU under it, so the tone lands as the answer. No lower than A4: an
	// octave down is gone on a phone's speaker.
	'lead-in': {
		id: 'lead-in',
		label: 'Harder block in 3-2-1',
		hint: 'Each of the last three seconds before a harder block — soft, rising into the block tone.',
		voices: [{ type: 'triangle', freq: note(0), at: 0, dur: 0.11, gain: 0.34 }],
	},

	go: {
		id: 'go',
		label: 'Go',
		hint: 'Zero. Higher and longer than the ticks, so it is unmistakably the last one.',
		voices: [
			{
				type: 'square',
				freq: note(11),
				at: 0,
				dur: 0.28,
				gain: 0.55,
				detune: 8,
				filter: { from: 3800, to: 1600 },
			},
			{
				type: 'sawtooth',
				freq: note(-1),
				at: 0,
				dur: 0.34,
				gain: 0.24,
				filter: { from: 900 },
			},
		],
	},

	poke: {
		id: 'poke',
		label: 'Poke',
		hint: 'One rider is asking for your attention. Clearer than presence, gentler than the sprint klaxon.',
		voices: [
			{ type: 'triangle', freq: note(2), at: 0, dur: 0.12, gain: 0.28 },
			{ type: 'triangle', freq: note(9), at: 0.14, dur: 0.12, gain: 0.3 },
			{ type: 'square', freq: note(14), at: 0.28, dur: 0.22, gain: 0.2 },
		],
	},

	klaxon: {
		id: 'klaxon',
		label: 'Sprint klaxon',
		hint: 'Three seconds before a sprint window opens. The one cue allowed to be rude.',
		voices: [
			{
				type: 'sawtooth',
				freq: 196,
				at: 0,
				dur: 0.85,
				gain: 0.42,
				detune: -9,
				wobble: { rate: 7, depth: 14 },
				filter: { from: 700, to: 2600, q: 6 },
			},
			{
				type: 'sawtooth',
				freq: 262,
				at: 0.04,
				dur: 0.8,
				gain: 0.34,
				detune: 11,
				wobble: { rate: 7, depth: 14 },
				filter: { from: 800, to: 2400, q: 6 },
			},
		],
	},

	elimination: {
		id: 'elimination',
		label: 'Elimination sting',
		hint: "You're out of a Backyard round, or you burned your last life.",
		voices: [
			{
				type: 'sawtooth',
				freq: note(3),
				to: note(-9),
				at: 0,
				dur: 0.55,
				gain: 0.4,
				filter: { from: 2200, to: 380, q: 3 },
			},
			{
				type: 'square',
				freq: note(-9),
				to: note(-21),
				at: 0.1,
				dur: 0.5,
				gain: 0.2,
				filter: { from: 1200, to: 260 },
			},
		],
	},

	fanfare: {
		id: 'fanfare',
		label: 'Medal fanfare',
		hint: 'A medal, a category promotion, a level or an achievement gained, or a new best on a road. SPEC: promotions announce, demotions stay silent.',
		voices: [
			{
				type: 'square',
				freq: note(0),
				at: 0,
				dur: 0.16,
				gain: 0.34,
				detune: 5,
			},
			{
				type: 'square',
				freq: note(4),
				at: 0.11,
				dur: 0.16,
				gain: 0.34,
				detune: 5,
			},
			{
				type: 'square',
				freq: note(7),
				at: 0.22,
				dur: 0.16,
				gain: 0.34,
				detune: 5,
			},
			{
				type: 'square',
				freq: note(12),
				at: 0.33,
				dur: 0.5,
				gain: 0.4,
				detune: 5,
				filter: { from: 4200, to: 1800 },
			},
			{
				type: 'sawtooth',
				freq: note(-12),
				at: 0.33,
				dur: 0.55,
				gain: 0.2,
				filter: { from: 800 },
			},
		],
	},

	cheer: {
		id: 'cheer',
		label: 'Cheer',
		hint: "A spectator's cheer landing on your dashboard. Deliberately tiny — these arrive in bursts.",
		voices: [
			{
				type: 'sine',
				freq: note(7),
				to: note(16),
				at: 0,
				dur: 0.14,
				gain: 0.3,
			},
		],
	},

	// The roadside's one fixed sound (#3022, ADR-0064): the TR-808 cowbell,
	// which is two square waves a little under a fifth apart — 540 and 800 Hz,
	// the 808's own pair — rung through one bandpass. Over in a third of a
	// second, so a crowd of them is a clatter rather than a drone.
	cowbell: {
		id: 'cowbell',
		label: 'Cowbell',
		hint: 'Someone at the roadside rang the bell for you. The one sound a spectator can make that is not a rider reaction.',
		voices: [
			{
				type: 'square',
				freq: 540,
				at: 0,
				dur: 0.3,
				gain: 0.34,
				filter: { from: 880, q: 3, type: 'bandpass' },
			},
			{
				type: 'square',
				freq: 800,
				at: 0,
				dur: 0.3,
				gain: 0.3,
				filter: { from: 880, q: 3, type: 'bandpass' },
			},
		],
	},

	reaction: {
		id: 'reaction',
		label: 'Rider reaction',
		hint: 'A flame or a skull from someone too gassed to talk. Softer than a cheer — it comes from inside the session.',
		voices: [
			{
				type: 'triangle',
				freq: note(12),
				to: note(16),
				at: 0,
				dur: 0.1,
				gain: 0.22,
			},
		],
	},

	block: {
		id: 'block',
		label: 'Block change',
		hint: 'Not in WATTROOM.md — proposed. The target just changed and you are not looking at the screen.',
		voices: [
			{ type: 'triangle', freq: note(0), at: 0, dur: 0.11, gain: 0.26 },
			{ type: 'triangle', freq: note(7), at: 0.1, dur: 0.18, gain: 0.26 },
		],
	},

	// Presence pair (#148): quiet chrome, not a klaxon. Rising = someone
	// arrived, falling = someone left — distinguishable without looking.
	join: {
		id: 'join',
		label: 'Rider joined',
		hint: 'Someone arrived in the voice channel. Two soft rising notes.',
		voices: [
			{ type: 'triangle', freq: note(-5), at: 0, dur: 0.09, gain: 0.18 },
			{ type: 'triangle', freq: note(2), at: 0.09, dur: 0.16, gain: 0.2 },
		],
	},

	leave: {
		id: 'leave',
		label: 'Rider left',
		hint: 'Someone left the voice channel. The join pair, reversed and softer.',
		voices: [
			{ type: 'triangle', freq: note(2), at: 0, dur: 0.09, gain: 0.16 },
			{ type: 'triangle', freq: note(-5), at: 0.09, dur: 0.16, gain: 0.16 },
		],
	},

	chat: {
		id: 'chat',
		label: 'Chat message',
		hint: 'A message landed — a chat channel or a DM. Quieter than a cheer — words wait.',
		voices: [
			{
				type: 'sine',
				freq: note(9),
				to: note(14),
				at: 0,
				dur: 0.07,
				gain: 0.16,
			},
			{ type: 'sine', freq: note(14), at: 0.07, dur: 0.09, gain: 0.13 },
		],
	},

	// Team Relay's handover (#845): you are on front now, at 110 % FTP.
	// Deliberately not the klaxon — that one is allowed to be rude because a
	// sprint happens once; a relay rotates every 60–90 s, and the pack's own
	// rule is that nothing repetitive survives an hour. Two notes up a fourth
	// and a filter opening: directive, over in a quarter second.
	handoff: {
		id: 'handoff',
		label: 'You are on front',
		hint: 'Team Relay handed you the front. Go to the target now — clear without being the klaxon, because this comes round every minute.',
		voices: [
			{
				type: 'square',
				freq: note(2),
				at: 0,
				dur: 0.1,
				gain: 0.3,
				detune: 5,
				filter: { from: 1600, to: 2600 },
			},
			{
				type: 'square',
				freq: note(7),
				at: 0.1,
				dur: 0.2,
				gain: 0.34,
				detune: 5,
				filter: { from: 2200, to: 3400 },
			},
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
		voices: [
			{
				type: 'triangle',
				freq: note(-2),
				at: 0,
				dur: 0.13,
				gain: 0.3,
				filter: { from: 1800, to: 900 },
			},
			{
				type: 'triangle',
				freq: note(-9),
				at: 0.13,
				dur: 0.26,
				gain: 0.32,
				detune: -7,
				filter: { from: 1400, to: 500 },
			},
		],
	},

	recover: {
		id: 'recover',
		label: 'Back online',
		hint: 'The fault cleared itself. The fault pair inverted and resolved a fifth up, so the ear hears an answer.',
		voices: [
			{
				type: 'triangle',
				freq: note(-9),
				at: 0,
				dur: 0.11,
				gain: 0.24,
				filter: { from: 900, to: 1600 },
			},
			{
				type: 'triangle',
				freq: note(-2),
				at: 0.1,
				dur: 0.22,
				gain: 0.26,
				filter: { from: 1200, to: 2400 },
			},
		],
	},

	// The roadside and the world (#3209, ADR-0064): presence, never a ride
	// control, so each is quieter than anything a session says to the rider.
	shutter: {
		id: 'shutter',
		label: 'Photo',
		hint: 'A photo was taken. A 30 ms click of filtered noise — a shutter, not a chime.',
		voices: [
			{
				type: 'noise',
				at: 0,
				dur: 0.03,
				gain: 0.2,
				filter: { from: 6000, to: 2500 },
			},
		],
	},

	equip: {
		id: 'equip',
		label: 'Kit on',
		hint: 'Something new went on your bike or your kit. Two soft notes; nothing to act on.',
		voices: [
			{ type: 'triangle', freq: note(4), at: 0, dur: 0.08, gain: 0.16 },
			{ type: 'triangle', freq: note(11), at: 0.08, dur: 0.14, gain: 0.18 },
		],
	},

	handup: {
		id: 'handup',
		label: 'Hand-up',
		hint: 'A bottle from the roadside. Presence only (ADR-0064): it sounds, and changes nothing you ride.',
		voices: [
			{
				type: 'triangle',
				freq: note(0),
				to: note(7),
				at: 0,
				dur: 0.12,
				gain: 0.2,
			},
		],
	},

	// A spectator opened a scored window (ADR-0064). Rising like the klaxon,
	// but two triangles where it has two detuned saws: a Prime changes what
	// is scored, never the trainer, so it must not sound like "sprint now".
	prime: {
		id: 'prime',
		label: 'Prime open',
		hint: 'A spectator opened a Prime — a scored window that leaves your trainer alone. Gentler than the sprint klaxon.',
		voices: [
			{
				type: 'triangle',
				freq: note(5),
				to: note(7),
				at: 0,
				dur: 0.14,
				gain: 0.28,
			},
			{
				type: 'triangle',
				freq: note(12),
				to: note(14),
				at: 0.14,
				dur: 0.26,
				gain: 0.3,
			},
		],
	},
	// A virtual gear (ADR-0084, #3330): two short ticks, rising for Harder and
	// falling for Easier — a derailleur's click, not a note, and quiet, since
	// a road has a rider shifting every few seconds.
	'shift-up': {
		id: 'shift-up',
		label: 'Shift harder',
		hint: 'A virtual gear went harder. Two short ticks, rising.',
		voices: [
			{
				type: 'noise',
				at: 0,
				dur: 0.03,
				gain: 0.3,
				filter: { from: 2400, q: 2, type: 'bandpass' },
			},
			{
				type: 'noise',
				at: 0.055,
				dur: 0.03,
				gain: 0.3,
				filter: { from: 3600, q: 2, type: 'bandpass' },
			},
		],
	},

	'shift-down': {
		id: 'shift-down',
		label: 'Shift easier',
		hint: 'A virtual gear went easier. Two short ticks, falling.',
		voices: [
			{
				type: 'noise',
				at: 0,
				dur: 0.03,
				gain: 0.3,
				filter: { from: 3600, q: 2, type: 'bandpass' },
			},
			{
				type: 'noise',
				at: 0.055,
				dur: 0.03,
				gain: 0.3,
				filter: { from: 2400, q: 2, type: 'bandpass' },
			},
		],
	},

	// A road's climbs (#3645): the climb card opens, and its top is reached.
	// Rising a fourth says "up ahead" without the sprint's urgency; the top
	// resolves it, the way recover answers fault.
	climb: {
		id: 'climb',
		label: 'Climb ahead',
		hint: 'A classified climb starts soon: the climb card opens. Two notes rising a fourth.',
		voices: [
			{
				type: 'triangle',
				freq: note(-5),
				at: 0,
				dur: 0.16,
				gain: 0.26,
				filter: { from: 900, to: 1800 },
			},
			{
				type: 'triangle',
				freq: note(0),
				at: 0.16,
				dur: 0.26,
				gain: 0.28,
				filter: { from: 1200, to: 2400 },
			},
		],
	},

	summit: {
		id: 'summit',
		label: 'Summit',
		hint: 'Over the top of the climb, or a week added to a rider streak in the lounge. A major arpeggio, up.',
		voices: [
			{ type: 'triangle', freq: note(4), at: 0, dur: 0.12, gain: 0.24 },
			{ type: 'triangle', freq: note(7), at: 0.1, dur: 0.12, gain: 0.26 },
			{ type: 'triangle', freq: note(12), at: 0.2, dur: 0.3, gain: 0.28 },
		],
	},

	// The line you ride up to in the world, a finish or the top of a climb:
	// the paper going off either side, the crowd's roar rising to the
	// crossing and falling away after it, and cowbells in it. All of it air
	// and metal, no notes, so it sits under the summit's arpeggio.
	finale: {
		id: 'finale',
		label: 'Line ahead',
		hint: 'You ride up to a finish, a lap’s end or the top of a climb in the 3D world: the paper goes off and the crowd roars.',
		voices: [
			// The two shots, on the paper's own beat (finale.ts VOLLEYS_S).
			...[0, 0.55].map((at): NoiseVoice => ({
				type: 'noise',
				at,
				dur: 0.2,
				gain: at ? 0.4 : 0.6,
				filter: { from: 2600, to: 240 },
			})),
			// The roar: three bands of one crowd, each cresting as you ride under.
			...[
				{ from: 620, to: 900, gain: 0.34, rise: 1.4 },
				{ from: 1300, to: 1700, gain: 0.2, rise: 1.25 },
				{ from: 2600, to: 2300, gain: 0.07, rise: 1.5 },
			].map(({ from, to, gain, rise }): NoiseVoice => ({
				type: 'noise',
				at: 0.05,
				dur: 4,
				gain,
				rise,
				filter: { from, to, q: 1.4, type: 'bandpass' },
			})),
			...[0.7, 0.93, 1.16, 1.39, 1.62, 1.85, 2.08].flatMap((at, i): Voice[] =>
				[540, 800].map((freq) => ({
					type: 'square',
					freq: freq * (i % 2 ? 1.12 : 1),
					at,
					dur: 0.2,
					gain: [0.06, 0.09, 0.12, 0.12, 0.1, 0.07, 0.05][i],
					filter: { from: 880, q: 3, type: 'bandpass' },
				})),
			),
		],
	},

	// Your ghost's gap called along a road (#3246): a bike computer's lap
	// beep, the same note twice, so it never reads as a fault or a reward.
	split: {
		id: 'split',
		label: 'Split call',
		hint: 'Your ghost’s gap, called at a quarter, halfway, three quarters and 500 m to go. The same short note twice.',
		voices: [
			{ type: 'sine', freq: note(12), at: 0, dur: 0.08, gain: 0.22 },
			{ type: 'sine', freq: note(12), at: 0.14, dur: 0.1, gain: 0.22 },
		],
	},

	// A match burns (#3263): a quarter of your W′ is spent. A strike of
	// noise rising through a bandpass, then the flare under it — a scrape
	// and a breath, never a note, so it reads as effort and not as a reward.
	match: {
		id: 'match',
		label: 'Match burnt',
		hint: 'A quarter of your W′ is spent: one of the RACE page’s four matches burns. A short strike, then a flare.',
		voices: [
			{
				type: 'noise',
				at: 0,
				dur: 0.06,
				gain: 0.22,
				filter: { from: 2400, to: 5200, q: 2, type: 'bandpass' },
			},
			{
				type: 'noise',
				at: 0.05,
				dur: 0.3,
				gain: 0.16,
				filter: { from: 600, to: 1600 },
			},
		],
	},

	// The pacer's horn (#3281): its own two-tone call, high then a fourth
	// down, square and detuned — a coach horn, never PostAuto's three-tone
	// triad. It sounds when you pick a pacer, and at hairpins within 50 m.
	horn: {
		id: 'horn',
		label: 'Pacer horn',
		hint: 'The pacer you picked, and the pacer near you at a hairpin. Two tones, high then low.',
		voices: [
			{
				type: 'square',
				freq: note(7),
				at: 0,
				dur: 0.22,
				gain: 0.16,
				detune: 6,
				filter: { from: 1800 },
			},
			{
				type: 'square',
				freq: note(2),
				at: 0.24,
				dur: 0.32,
				gain: 0.16,
				detune: -6,
				filter: { from: 1800 },
			},
		],
	},

	// The wheel (#3265): the air you hear, soft, since a race enters and
	// leaves wheels all the time. Into one the wind closes, its noise falling
	// away; out of one it opens again. A rider going by is a sweep of air,
	// panned to the side they passed on.
	'wheel-in': {
		id: 'wheel-in',
		label: 'Into a wheel',
		hint: 'You are in a rider’s wheel and out of the wind. A breath of air, falling away.',
		voices: [
			{
				type: 'noise',
				at: 0,
				dur: 0.4,
				gain: 0.12,
				filter: { from: 1800, to: 500 },
			},
		],
	},
	'wheel-out': {
		id: 'wheel-out',
		label: 'Into the wind',
		hint: 'Out of the wheel and into the wind. A breath of air, opening up.',
		voices: [
			{
				type: 'noise',
				at: 0,
				dur: 0.4,
				gain: 0.12,
				filter: { from: 500, to: 1800 },
			},
		],
	},
	whoosh: {
		id: 'whoosh',
		label: 'Rider going by',
		hint: 'A rider passed you, or you passed one: a sweep of air on that side.',
		voices: [
			{
				type: 'noise',
				at: 0,
				dur: 0.45,
				gain: 0.18,
				filter: { from: 400, to: 2400, q: 1.5, type: 'bandpass' },
			},
		],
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
