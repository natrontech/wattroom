import { hrZoneRanges } from '#lib/components/zones.ts';
import { durationSeconds } from './engine';
import type { Workout } from './types';

/**
 * The curated library: every focus from 20 or 30 minutes up to a long day, and
 * the weeks of a plan each fits (docs/spec/workouts.md).
 *
 * Catalogue metadata wraps the workout rather than extending it: `Workout` is the
 * interchange format specified in docs/SPEC.md, and an id or a focus label is our
 * shelving, not part of the file someone might import or export.
 *
 * Every intensity below sits in a zone defined by docs/SPEC.md's Coggan table —
 * nothing here is an invented prescription. "Sweet spot" is the one named band that
 * is not a Coggan zone: it straddles tempo and threshold at 88–94 % FTP, which is
 * the standard definition and the one WATTROOM.md names.
 */
export type Focus =
	| 'Recovery'
	| 'Endurance'
	| 'Tempo'
	| 'Sweet spot'
	| 'Threshold'
	| 'VO₂ max'
	| 'Anaerobic'
	| 'Cadence'
	| 'Heart rate';

/** The weeks of a training plan a workout belongs in. */
export const PHASES = ['base', 'build', 'peak', 'taper', 'recovery'] as const;
export type Phase = (typeof PHASES)[number];

export interface LibraryWorkout {
	id: string;
	focus: Focus;
	/** One line on what it is for — the only onboarding most riders read. */
	summary: string;
	/** The weeks it fits; the detail names them and the search finds them. */
	phases: Phase[];
	workout: Workout;
}

const warm = (seconds: number, from: number, to: number) =>
	({ type: 'warmup', seconds, from, to }) as const;
const cool = (seconds: number, from: number, to: number) =>
	({ type: 'cooldown', seconds, from, to }) as const;
const hold = (seconds: number, target: number) =>
	({ type: 'steady', seconds, target }) as const;
// Cadence-band blocks (#66): ERG holds the watts, the rpm is the workout.
// The bands are docs/spec/workouts.md's.
const grind = (seconds: number, target: number, low: number, high: number) =>
	({
		type: 'steady',
		seconds,
		target,
		cadenceLow: low,
		cadenceHigh: high,
	}) as const;
const repeat = (times: number, steps: Workout['steps']) =>
	({ type: 'repeat', times, steps }) as const;
const sprint = (seconds: number) => ({ type: 'sprint', seconds }) as const;

export const library: LibraryWorkout[] = [
	// ── Recovery: ≤ 55 % FTP ────────────────────────────────────────────────────
	{
		id: 'recovery-spin',
		phases: ['recovery', 'taper'],
		focus: 'Recovery',
		summary:
			'Easy spinning to move blood, not to train. Should feel like nothing.',
		workout: {
			name: 'Recovery Spin',
			author: 'wattroom',
			steps: [warm(300, 0.35, 0.5), hold(1800, 0.5), cool(300, 0.45, 0.3)],
		},
	},
	{
		id: 'openers',
		phases: ['taper'],
		focus: 'Recovery',
		summary:
			'Pre-event activation: short raises to wake the legs without spending anything.',
		workout: {
			name: 'Openers',
			author: 'wattroom',
			// The raises are sprints on purpose: openers are "wind it up", not a
			// prescribed ERG number — slope mode, the watts are yours. Fifteen
			// seconds each, SPEC's sprint moment: a minute all-out three times
			// was the opposite of "without spending anything" (#1395).
			steps: [
				warm(600, 0.4, 0.65),
				repeat(3, [sprint(15), hold(225, 0.55)]),
				repeat(2, [sprint(15), hold(165, 0.5)]),
				cool(420, 0.55, 0.35),
			],
		},
	},
	{
		id: 'legs-loosener',
		phases: ['recovery', 'taper'],
		focus: 'Recovery',
		summary: 'Twenty easy minutes for the day after something hard.',
		workout: {
			name: 'Legs Loosener',
			author: 'wattroom',
			steps: [warm(300, 0.3, 0.45), hold(900, 0.48), cool(180, 0.4, 0.3)],
		},
	},
	{
		id: 'easy-20',
		focus: 'Recovery',
		phases: ['recovery', 'taper'],
		summary:
			'Twenty minutes of nothing much, when that is all the day has room for.',
		workout: {
			name: 'Easy 20',
			author: 'wattroom',
			steps: [warm(180, 0.35, 0.5), hold(840, 0.5), cool(180, 0.45, 0.3)],
		},
	},
	{
		id: 'recovery-45',
		focus: 'Recovery',
		phases: ['recovery', 'taper'],
		summary:
			'Three quarters of an hour of nothing. Put a film on and keep it this easy.',
		workout: {
			name: 'Recovery 45',
			author: 'wattroom',
			steps: [warm(300, 0.35, 0.5), hold(2100, 0.5), cool(300, 0.45, 0.3)],
		},
	},

	// ── Endurance: 56–75 % FTP ──────────────────────────────────────────────────
	{
		id: 'endurance-60',
		phases: ['base', 'build', 'recovery'],
		focus: 'Endurance',
		summary:
			'An hour of steady aerobic work. The bread and butter of a base block.',
		workout: {
			name: 'Endurance 60',
			author: 'wattroom',
			steps: [warm(600, 0.45, 0.65), hold(2400, 0.68), cool(600, 0.6, 0.4)],
		},
	},
	{
		id: 'endurance-90',
		phases: ['base', 'build'],
		focus: 'Endurance',
		summary: 'Ninety minutes at conversational pace. Long, dull and effective.',
		workout: {
			name: 'Endurance 90',
			author: 'wattroom',
			steps: [warm(600, 0.45, 0.65), hold(4200, 0.7), cool(600, 0.6, 0.4)],
		},
	},
	{
		id: 'endurance-surges',
		phases: ['base'],
		focus: 'Endurance',
		summary:
			'Steady endurance broken up by short tempo lifts, to stop it being boring.',
		workout: {
			name: 'Endurance with Surges',
			author: 'wattroom',
			steps: [
				warm(600, 0.45, 0.65),
				repeat(6, [hold(120, 0.85), hold(360, 0.65)]),
				cool(420, 0.6, 0.4),
			],
		},
	},
	{
		id: 'endurance-30',
		focus: 'Endurance',
		phases: ['base', 'recovery', 'taper'],
		summary: 'A short aerobic ride for a day with no time. Better than none.',
		workout: {
			name: 'Endurance 30',
			author: 'wattroom',
			steps: [warm(300, 0.45, 0.65), hold(1260, 0.68), cool(240, 0.6, 0.4)],
		},
	},
	{
		id: 'endurance-45',
		focus: 'Endurance',
		phases: ['base', 'recovery'],
		summary: 'Steady aerobic work that fits before dinner.',
		workout: {
			name: 'Endurance 45',
			author: 'wattroom',
			steps: [warm(480, 0.45, 0.65), hold(1920, 0.68), cool(300, 0.6, 0.4)],
		},
	},
	{
		id: 'endurance-fast-finish',
		focus: 'Endurance',
		phases: ['base', 'build'],
		summary:
			'Two hours, the last half hour at tempo on legs that are already tired.',
		workout: {
			name: 'Endurance 120 Fast Finish',
			author: 'wattroom',
			steps: [
				warm(600, 0.45, 0.65),
				hold(4500, 0.67),
				hold(1500, 0.8),
				cool(600, 0.6, 0.4),
			],
		},
	},
	{
		id: 'endurance-150-sprints',
		focus: 'Endurance',
		phases: ['base'],
		summary:
			'A long ride with a short sprint every twenty minutes, to keep it honest.',
		workout: {
			name: 'Endurance 150 with Sprints',
			author: 'wattroom',
			steps: [
				warm(600, 0.45, 0.65),
				repeat(6, [hold(1185, 0.65), sprint(15)]),
				cool(1200, 0.6, 0.4),
			],
		},
	},
	{
		id: 'endurance-180',
		focus: 'Endurance',
		phases: ['base'],
		summary:
			'The long one. Eat early, drink often, stay under the pace you want to ride.',
		workout: {
			name: 'Endurance 180',
			author: 'wattroom',
			steps: [warm(600, 0.45, 0.65), hold(9600, 0.65), cool(600, 0.6, 0.4)],
		},
	},
	{
		id: 'endurance-75-builder',
		focus: 'Endurance',
		phases: ['base', 'build'],
		summary:
			'Three twenties, each a little firmer than the last. All of it still easy to talk through.',
		workout: {
			name: 'Endurance 75 Builder',
			author: 'wattroom',
			steps: [
				warm(600, 0.45, 0.6),
				hold(1200, 0.62),
				hold(1200, 0.67),
				hold(1200, 0.72),
				cool(300, 0.6, 0.4),
			],
		},
	},
	{
		id: 'endurance-120-rolling',
		focus: 'Endurance',
		phases: ['base', 'build'],
		summary:
			'Two hours of rolling road: a lift, a settle, a stretch on the flat, six times.',
		workout: {
			name: 'Endurance 120 Rolling Road',
			author: 'wattroom',
			steps: [
				warm(720, 0.45, 0.62),
				repeat(6, [hold(480, 0.62), hold(240, 0.8), hold(240, 0.7)]),
				cool(720, 0.6, 0.4),
			],
		},
	},

	// ── Tempo: 76–90 % FTP ──────────────────────────────────────────────────────
	{
		id: 'tempo-3x10',
		phases: ['base'],
		focus: 'Tempo',
		summary:
			'Three tempo blocks. Comfortably hard, and a gentle way into structure.',
		workout: {
			name: 'Tempo 3×10',
			author: 'wattroom',
			steps: [
				warm(600, 0.45, 0.7),
				repeat(3, [hold(600, 0.82), hold(300, 0.55)]),
				cool(300, 0.55, 0.4),
			],
		},
	},
	{
		id: 'tempo-2x20',
		phases: ['base', 'build'],
		focus: 'Tempo',
		summary:
			'Two long tempo efforts. Sustainable, but you will know you did it.',
		workout: {
			name: 'Tempo 2×20',
			author: 'wattroom',
			steps: [
				warm(600, 0.45, 0.7),
				repeat(2, [hold(1200, 0.8), hold(300, 0.55)]),
				cool(300, 0.55, 0.4),
			],
		},
	},
	{
		id: 'tempo-45',
		phases: ['base'],
		focus: 'Tempo',
		summary: 'One continuous tempo block. Simple, and harder than it reads.',
		workout: {
			name: 'Tempo 45',
			author: 'wattroom',
			steps: [warm(600, 0.45, 0.7), hold(2700, 0.8), cool(300, 0.55, 0.4)],
		},
	},
	{
		id: 'tempo-2x8',
		focus: 'Tempo',
		phases: ['base'],
		summary:
			'Half an hour with some work in it. A good second ride of the week.',
		workout: {
			name: 'Tempo 2×8',
			author: 'wattroom',
			steps: [
				warm(360, 0.45, 0.7),
				hold(480, 0.82),
				hold(180, 0.55),
				hold(480, 0.82),
				cool(300, 0.55, 0.4),
			],
		},
	},
	{
		id: 'tempo-3x15',
		focus: 'Tempo',
		phases: ['base'],
		summary:
			'Forty-five minutes of tempo in three pieces, with the rests kept short.',
		workout: {
			name: 'Tempo 3×15',
			author: 'wattroom',
			steps: [
				warm(600, 0.45, 0.7),
				repeat(3, [hold(900, 0.8), hold(240, 0.6)]),
				cool(480, 0.55, 0.4),
			],
		},
	},
	{
		id: 'tempo-4x20',
		focus: 'Tempo',
		phases: ['base', 'build'],
		summary:
			'A two-hour day of long tempo. Bring food; the fourth block is won in the first hour.',
		workout: {
			name: 'Tempo 4×20',
			author: 'wattroom',
			steps: [
				warm(600, 0.45, 0.7),
				repeat(4, [hold(1200, 0.8), hold(300, 0.6)]),
				cool(600, 0.55, 0.4),
			],
		},
	},
	{
		id: 'tempo-climb-2x15',
		focus: 'Tempo',
		phases: ['base', 'build'],
		summary:
			'Two steady climbs at the cadence a real one leaves you: 70–80 rpm, seated.',
		workout: {
			name: 'Steady Climb 2×15',
			author: 'wattroom',
			steps: [
				warm(480, 0.45, 0.7),
				grind(900, 0.84, 70, 80),
				hold(180, 0.55),
				grind(900, 0.84, 70, 80),
				cool(240, 0.55, 0.4),
			],
		},
	},
	{
		id: 'tempo-pyramid',
		focus: 'Tempo',
		phases: ['base', 'build'],
		summary:
			'Up to twelve minutes and back down. The short blocks are the harder ones.',
		workout: {
			name: 'Tempo Pyramid',
			author: 'wattroom',
			steps: [
				warm(480, 0.45, 0.7),
				hold(300, 0.87),
				hold(120, 0.55),
				hold(480, 0.82),
				hold(120, 0.55),
				hold(720, 0.78),
				hold(120, 0.55),
				hold(480, 0.82),
				hold(120, 0.55),
				hold(300, 0.87),
				cool(360, 0.55, 0.4),
			],
		},
	},
	{
		id: 'long-pass-3x30',
		focus: 'Tempo',
		phases: ['base', 'build'],
		summary:
			'Three half hours of climbing with the valley between them. Eat on every descent.',
		workout: {
			name: 'Long Pass 3×30',
			author: 'wattroom',
			steps: [
				warm(600, 0.45, 0.7),
				repeat(3, [grind(1800, 0.78, 70, 85), hold(300, 0.55)]),
				hold(600, 0.6),
				cool(600, 0.55, 0.4),
			],
		},
	},

	// ── Sweet spot: 88–94 % FTP ─────────────────────────────────────────────────
	{
		id: 'sweet-spot-2x20',
		phases: ['base', 'build'],
		focus: 'Sweet spot',
		summary:
			'The classic. Most of the benefit of threshold work at a fraction of the cost.',
		workout: {
			name: 'Sweet Spot 2×20',
			author: 'wattroom',
			steps: [
				warm(600, 0.45, 0.7),
				repeat(2, [grind(1200, 0.9, 85, 95), hold(300, 0.55)]),
				cool(300, 0.6, 0.4),
			],
		},
	},
	{
		id: 'sweet-spot-3x12',
		phases: ['base', 'build'],
		focus: 'Sweet spot',
		summary:
			'Three shorter sweet-spot blocks — the same work, easier to hold together.',
		workout: {
			name: 'Sweet Spot 3×12',
			author: 'wattroom',
			steps: [
				warm(600, 0.45, 0.7),
				repeat(3, [grind(720, 0.91, 85, 95), hold(300, 0.55)]),
				cool(300, 0.6, 0.4),
			],
		},
	},
	{
		id: 'sweet-spot-4x8',
		phases: ['base', 'build'],
		focus: 'Sweet spot',
		summary:
			'Short sweet-spot reps at the top of the band. A good first structured session.',
		workout: {
			name: 'Sweet Spot 4×8',
			author: 'wattroom',
			steps: [
				warm(600, 0.45, 0.7),
				repeat(4, [grind(480, 0.93, 85, 95), hold(240, 0.55)]),
				cool(300, 0.6, 0.4),
			],
		},
	},
	{
		id: 'sweet-spot-over-unders',
		phases: ['build'],
		focus: 'Sweet spot',
		summary:
			'Alternating just under and just over. Teaches you to clear lactate while riding.',
		workout: {
			name: 'Sweet Spot Over-Unders',
			author: 'wattroom',
			steps: [
				warm(600, 0.45, 0.7),
				repeat(3, [
					repeat(4, [grind(120, 0.88, 85, 95), grind(60, 1.0, 85, 95)]),
					hold(300, 0.55),
				]),
				cool(300, 0.6, 0.4),
			],
		},
	},
	{
		// Historic id (#1395): it is 95 minutes, not 60, but the id is the URL
		// riders have shared (/ride?w=sweet-spot-60) and a rename breaks it.
		id: 'sweet-spot-60',
		phases: ['build'],
		focus: 'Sweet spot',
		summary: 'A big sweet-spot day. Three long blocks; pace the first one.',
		workout: {
			name: 'Sweet Spot 3×20',
			author: 'wattroom',
			steps: [
				warm(600, 0.45, 0.7),
				repeat(3, [grind(1200, 0.89, 85, 95), hold(300, 0.55)]),
				cool(300, 0.6, 0.4),
			],
		},
	},
	{
		id: 'sweet-spot-2x8',
		focus: 'Sweet spot',
		phases: ['base', 'build'],
		summary: 'Sweet spot in half an hour, for the day that got away from you.',
		workout: {
			name: 'Sweet Spot 2×8',
			author: 'wattroom',
			steps: [
				warm(360, 0.45, 0.75),
				grind(480, 0.9, 85, 95),
				hold(180, 0.55),
				grind(480, 0.9, 85, 95),
				cool(300, 0.6, 0.4),
			],
		},
	},
	{
		id: 'sweet-spot-3x8',
		focus: 'Sweet spot',
		phases: ['base', 'build'],
		summary: 'Three short blocks and home in forty-five minutes.',
		workout: {
			name: 'Sweet Spot 3×8',
			author: 'wattroom',
			steps: [
				warm(480, 0.45, 0.75),
				repeat(3, [grind(480, 0.9, 85, 95), hold(180, 0.55)]),
				cool(240, 0.6, 0.4),
			],
		},
	},
	{
		id: 'sweet-spot-4x20',
		focus: 'Sweet spot',
		phases: ['build'],
		summary:
			'Eighty minutes of sweet spot. A big day, for legs that have done 3×20.',
		workout: {
			name: 'Sweet Spot 4×20',
			author: 'wattroom',
			steps: [
				warm(600, 0.45, 0.75),
				repeat(4, [grind(1200, 0.89, 85, 95), hold(300, 0.55)]),
				cool(600, 0.6, 0.4),
			],
		},
	},
	{
		id: 'sweet-spot-ladder',
		focus: 'Sweet spot',
		phases: ['base', 'build'],
		summary:
			'Six, eight, ten, twelve minutes. Each rung is longer and a touch easier.',
		workout: {
			name: 'Sweet Spot Ladder',
			author: 'wattroom',
			steps: [
				warm(600, 0.45, 0.72),
				grind(360, 0.94, 85, 95),
				hold(180, 0.55),
				grind(480, 0.92, 85, 95),
				hold(180, 0.55),
				grind(600, 0.9, 85, 95),
				hold(180, 0.55),
				grind(720, 0.88, 85, 95),
				cool(300, 0.6, 0.4),
			],
		},
	},
	{
		id: 'sweet-spot-surges',
		focus: 'Sweet spot',
		phases: ['build', 'peak'],
		summary:
			'Sweet spot with a half-minute surge every three minutes. Surge, then settle without easing off.',
		workout: {
			name: 'Sweet Spot Surges',
			author: 'wattroom',
			steps: [
				warm(600, 0.45, 0.75),
				repeat(3, [
					repeat(4, [grind(150, 0.88, 85, 95), grind(30, 1.05, 95, 105)]),
					hold(240, 0.55),
				]),
				cool(420, 0.6, 0.4),
			],
		},
	},
	{
		id: 'sweet-spot-climb-3x15',
		focus: 'Sweet spot',
		phases: ['build'],
		summary:
			'Three climbs at 70–80 rpm, just under the effort that breaks you.',
		workout: {
			name: 'Sweet Spot Climb 3×15',
			author: 'wattroom',
			steps: [
				warm(600, 0.45, 0.75),
				repeat(3, [grind(900, 0.9, 70, 80), hold(240, 0.55)]),
				cool(480, 0.6, 0.4),
			],
		},
	},
	{
		id: 'sweet-spot-2x30',
		focus: 'Sweet spot',
		phases: ['build'],
		summary:
			'Two half hours. Long enough that how you eat and sit starts to matter.',
		workout: {
			name: 'Sweet Spot 2×30',
			author: 'wattroom',
			steps: [
				warm(600, 0.45, 0.75),
				repeat(2, [grind(1800, 0.88, 85, 95), hold(300, 0.55)]),
				cool(600, 0.6, 0.4),
			],
		},
	},

	// ── Threshold: 91–105 % FTP ─────────────────────────────────────────────────
	{
		id: 'threshold-2x20',
		phases: ['build'],
		focus: 'Threshold',
		summary: 'Twenty minutes at FTP, twice. The session that moves the number.',
		workout: {
			name: 'Threshold 2×20',
			author: 'wattroom',
			steps: [
				warm(600, 0.45, 0.7),
				repeat(2, [grind(1200, 1.0, 85, 95), hold(600, 0.5)]),
				cool(300, 0.55, 0.4),
			],
		},
	},
	{
		id: 'threshold-3x12',
		phases: ['build'],
		focus: 'Threshold',
		summary: 'Three threshold blocks with full recovery. Hard, but repeatable.',
		workout: {
			name: 'Threshold 3×12',
			author: 'wattroom',
			steps: [
				warm(600, 0.45, 0.7),
				repeat(3, [grind(720, 1.0, 85, 95), hold(360, 0.5)]),
				cool(300, 0.55, 0.4),
			],
		},
	},
	{
		id: 'threshold-over-unders',
		phases: ['build', 'peak'],
		focus: 'Threshold',
		summary:
			'Over and under FTP without rest between. The most honest session here.',
		workout: {
			name: 'Threshold Over-Unders',
			author: 'wattroom',
			steps: [
				warm(600, 0.45, 0.7),
				repeat(3, [
					repeat(5, [grind(60, 1.05, 85, 95), grind(120, 0.95, 85, 95)]),
					hold(300, 0.5),
				]),
				cool(300, 0.55, 0.4),
			],
		},
	},
	{
		id: 'threshold-4x8',
		phases: ['build'],
		focus: 'Threshold',
		summary:
			'Short threshold reps slightly over FTP. Sharper than 2×20, less grim.',
		workout: {
			name: 'Threshold 4×8',
			author: 'wattroom',
			steps: [
				warm(600, 0.45, 0.7),
				repeat(4, [grind(480, 1.03, 85, 95), hold(240, 0.5)]),
				cool(300, 0.55, 0.4),
			],
		},
	},
	{
		id: 'threshold-2x6',
		focus: 'Threshold',
		phases: ['build', 'taper'],
		summary: 'Two short spells at FTP. Enough to remember what it feels like.',
		workout: {
			name: 'Threshold 2×6',
			author: 'wattroom',
			steps: [
				warm(480, 0.45, 0.8),
				grind(360, 1.0, 85, 95),
				hold(240, 0.5),
				grind(360, 1.0, 85, 95),
				cool(360, 0.55, 0.4),
			],
		},
	},
	{
		id: 'threshold-3x6',
		focus: 'Threshold',
		phases: ['build', 'taper'],
		summary:
			'Threshold in forty-five minutes, in pieces short enough to hold cleanly.',
		workout: {
			name: 'Threshold 3×6',
			author: 'wattroom',
			steps: [
				warm(720, 0.45, 0.8),
				repeat(3, [grind(360, 1.0, 85, 95), hold(240, 0.5)]),
				cool(180, 0.55, 0.4),
			],
		},
	},
	{
		id: 'threshold-3x10',
		focus: 'Threshold',
		phases: ['build'],
		summary: 'Half an hour at FTP inside the hour. The step before 2×20.',
		workout: {
			name: 'Threshold 3×10',
			author: 'wattroom',
			steps: [
				warm(720, 0.45, 0.8),
				repeat(3, [grind(600, 1.0, 85, 95), hold(300, 0.5)]),
				cool(180, 0.55, 0.4),
			],
		},
	},
	{
		id: 'threshold-long-over-unders',
		focus: 'Threshold',
		phases: ['build', 'peak'],
		summary: 'Four sets of over and under. The unders are not a rest.',
		workout: {
			name: 'Long Over-Unders',
			author: 'wattroom',
			steps: [
				warm(900, 0.45, 0.8),
				repeat(4, [
					repeat(4, [grind(120, 0.95, 85, 95), grind(60, 1.05, 85, 95)]),
					hold(300, 0.5),
				]),
				cool(420, 0.55, 0.4),
			],
		},
	},
	{
		id: 'threshold-3x20',
		focus: 'Threshold',
		phases: ['build'],
		summary:
			'An hour just under FTP. For strong riders, rested, and not often.',
		workout: {
			name: 'Threshold 3×20',
			author: 'wattroom',
			steps: [
				warm(900, 0.45, 0.8),
				repeat(3, [grind(1200, 0.98, 85, 95), hold(420, 0.5)]),
				cool(240, 0.55, 0.4),
			],
		},
	},
	{
		id: 'threshold-5x5',
		focus: 'Threshold',
		phases: ['build'],
		summary:
			'Five fives a touch over FTP. The first hard threshold day after a base block.',
		workout: {
			name: 'Threshold 5×5',
			author: 'wattroom',
			steps: [
				warm(600, 0.45, 0.8),
				repeat(5, [grind(300, 1.03, 85, 95), hold(180, 0.5)]),
				cool(300, 0.55, 0.4),
			],
		},
	},
	{
		id: 'threshold-steps',
		focus: 'Threshold',
		phases: ['build', 'peak'],
		summary:
			'Every block starts under FTP and ends over it. Hold something back for the last three minutes.',
		workout: {
			name: 'Threshold Steps 3×9',
			author: 'wattroom',
			steps: [
				warm(720, 0.45, 0.8),
				repeat(3, [
					grind(180, 0.93, 85, 95),
					grind(180, 0.98, 85, 95),
					grind(180, 1.04, 85, 95),
					hold(300, 0.5),
				]),
				cool(360, 0.55, 0.4),
			],
		},
	},
	{
		id: 'threshold-climb-4x10',
		focus: 'Threshold',
		phases: ['build', 'peak'],
		summary:
			'Four climbs at the edge of FTP, in the gear a steep road gives you: 70–80 rpm.',
		workout: {
			name: 'Threshold Climb 4×10',
			author: 'wattroom',
			steps: [
				warm(900, 0.45, 0.8),
				repeat(4, [grind(600, 0.97, 70, 80), hold(300, 0.5)]),
				cool(300, 0.55, 0.4),
			],
		},
	},
	{
		id: 'hour-of-power',
		focus: 'Threshold',
		phases: ['build', 'peak'],
		summary:
			'One hour without a rest, a short kick every four minutes. Settle while the legs still burn.',
		workout: {
			name: 'Hour of Power',
			author: 'wattroom',
			steps: [
				warm(600, 0.45, 0.8),
				repeat(15, [grind(220, 0.88, 80, 95), grind(20, 1.05, 80, 95)]),
				cool(300, 0.55, 0.4),
			],
		},
	},

	// ── VO₂ max: 106–120 % FTP ──────────────────────────────────────────────────
	{
		id: 'vo2-5x3',
		phases: ['build', 'peak'],
		focus: 'VO₂ max',
		summary: 'Five three-minute efforts. Long enough to hurt properly.',
		workout: {
			name: 'VO₂ 5×3',
			author: 'wattroom',
			steps: [
				warm(720, 0.4, 0.75),
				repeat(5, [grind(180, 1.15, 95, 110), hold(180, 0.5)]),
				cool(420, 0.55, 0.35),
			],
		},
	},
	{
		id: 'vo2-6x2',
		phases: ['build', 'peak'],
		focus: 'VO₂ max',
		summary: 'Shorter, sharper VO₂ reps at the top of the band.',
		workout: {
			name: 'VO₂ 6×2',
			author: 'wattroom',
			steps: [
				warm(720, 0.4, 0.75),
				repeat(6, [grind(120, 1.2, 95, 110), hold(180, 0.5)]),
				cool(420, 0.55, 0.35),
			],
		},
	},
	{
		id: 'vo2-4x4',
		phases: ['build', 'peak'],
		focus: 'VO₂ max',
		summary: 'Four by four — the most studied interval in endurance sport.',
		workout: {
			name: 'VO₂ 4×4',
			author: 'wattroom',
			steps: [
				warm(720, 0.4, 0.75),
				repeat(4, [grind(240, 1.1, 95, 110), hold(240, 0.5)]),
				cool(420, 0.55, 0.35),
			],
		},
	},
	{
		id: 'vo2-30-30',
		phases: ['build', 'peak'],
		focus: 'VO₂ max',
		summary:
			'Thirty on, thirty off. Enormous time at VO₂ for how survivable it feels.',
		workout: {
			name: 'VO₂ 30/30s',
			author: 'wattroom',
			steps: [
				warm(720, 0.4, 0.75),
				repeat(3, [
					repeat(10, [grind(30, 1.2, 95, 110), hold(30, 0.5)]),
					hold(300, 0.5),
				]),
				cool(420, 0.55, 0.35),
			],
		},
	},
	{
		id: 'vo2-quick-20',
		focus: 'VO₂ max',
		phases: ['build', 'taper'],
		summary: 'Eight fast half-minutes in twenty minutes, warm-up and all.',
		workout: {
			name: 'VO₂ Quick 20',
			author: 'wattroom',
			steps: [
				warm(360, 0.45, 0.8),
				repeat(8, [grind(30, 1.2, 95, 110), hold(30, 0.5)]),
				cool(360, 0.55, 0.35),
			],
		},
	},
	{
		id: 'vo2-primer-30',
		focus: 'VO₂ max',
		phases: ['taper'],
		summary:
			'The day before it counts: a few hard seconds, a lot of easy ones.',
		workout: {
			name: 'VO₂ Primer',
			author: 'wattroom',
			steps: [
				warm(600, 0.4, 0.75),
				grind(120, 0.9, 85, 95),
				hold(180, 0.55),
				repeat(3, [grind(30, 1.2, 95, 110), hold(120, 0.5)]),
				cool(450, 0.5, 0.35),
			],
		},
	},
	{
		id: 'vo2-4x3',
		focus: 'VO₂ max',
		phases: ['build', 'peak'],
		summary:
			'Four three-minute efforts in forty-five minutes. The first one should feel too easy.',
		workout: {
			name: 'VO₂ 4×3',
			author: 'wattroom',
			steps: [
				warm(720, 0.4, 0.8),
				repeat(4, [grind(180, 1.15, 95, 110), hold(180, 0.5)]),
				cool(540, 0.55, 0.35),
			],
		},
	},
	{
		id: 'vo2-30-15',
		focus: 'VO₂ max',
		phases: ['build', 'peak'],
		summary:
			'Three sets of thirteen, thirty seconds on and fifteen off. The rests are too short on purpose.',
		workout: {
			name: 'VO₂ 30/15s',
			author: 'wattroom',
			steps: [
				warm(900, 0.4, 0.8),
				repeat(3, [
					repeat(13, [grind(30, 1.18, 95, 110), hold(15, 0.5)]),
					hold(180, 0.5),
				]),
				cool(405, 0.55, 0.35),
			],
		},
	},
	{
		id: 'vo2-4x8',
		focus: 'VO₂ max',
		phases: ['build'],
		summary:
			'Eight minutes just over FTP, four times. Pace the first as if it were the last.',
		workout: {
			name: 'VO₂ 4×8',
			author: 'wattroom',
			steps: [
				warm(900, 0.4, 0.8),
				repeat(4, [grind(480, 1.06, 90, 100), hold(240, 0.5)]),
				cool(720, 0.55, 0.35),
			],
		},
	},
	{
		id: 'vo2-5x5',
		focus: 'VO₂ max',
		phases: ['build', 'peak'],
		summary:
			'Five by five with full rests, then a spell of easy riding on top.',
		workout: {
			name: 'VO₂ 5×5',
			author: 'wattroom',
			steps: [
				warm(1200, 0.4, 0.8),
				repeat(5, [grind(300, 1.08, 95, 105), hold(300, 0.5)]),
				hold(720, 0.6),
				cool(480, 0.55, 0.35),
			],
		},
	},
	{
		id: 'vo2-pyramid',
		focus: 'VO₂ max',
		phases: ['build', 'peak'],
		summary:
			'One, two, three minutes, and back down. As much rest as work all the way.',
		workout: {
			name: 'VO₂ Pyramid',
			author: 'wattroom',
			steps: [
				warm(900, 0.4, 0.8),
				grind(60, 1.2, 95, 110),
				hold(60, 0.5),
				grind(120, 1.15, 95, 110),
				hold(120, 0.5),
				grind(180, 1.12, 95, 110),
				hold(180, 0.5),
				grind(180, 1.12, 95, 110),
				hold(180, 0.5),
				grind(120, 1.15, 95, 110),
				hold(120, 0.5),
				grind(60, 1.2, 95, 110),
				cool(420, 0.5, 0.35),
			],
		},
	},
	{
		id: 'vo2-15-15',
		focus: 'VO₂ max',
		phases: ['build', 'peak'],
		summary:
			'Fifteen on, fifteen off, twenty times over, twice. The watch does the pacing.',
		workout: {
			name: 'VO₂ 15/15s',
			author: 'wattroom',
			steps: [
				warm(720, 0.4, 0.8),
				repeat(2, [
					repeat(20, [grind(15, 1.2, 95, 110), hold(15, 0.5)]),
					hold(300, 0.5),
				]),
				cool(480, 0.55, 0.35),
			],
		},
	},
	{
		id: 'vo2-hard-start',
		focus: 'VO₂ max',
		phases: ['build', 'peak'],
		summary:
			'A hard first minute, then two you can hold. It gets your breathing up sooner than an even three.',
		workout: {
			name: 'VO₂ Hard Starts 5×3',
			author: 'wattroom',
			steps: [
				warm(900, 0.4, 0.8),
				repeat(5, [
					grind(60, 1.2, 95, 110),
					grind(120, 1.06, 90, 105),
					hold(180, 0.5),
				]),
				cool(600, 0.55, 0.35),
			],
		},
	},
	{
		id: 'vo2-40-20',
		focus: 'VO₂ max',
		phases: ['build', 'peak'],
		summary:
			'Forty on, twenty off, three sets of eight. Count the sets, not the efforts.',
		workout: {
			name: 'VO₂ 40/20s',
			author: 'wattroom',
			steps: [
				warm(900, 0.4, 0.8),
				repeat(3, [
					repeat(8, [grind(40, 1.15, 95, 110), hold(20, 0.5)]),
					hold(240, 0.5),
				]),
				cool(540, 0.55, 0.35),
			],
		},
	},
	{
		id: 'vo2-3-2-1',
		focus: 'VO₂ max',
		phases: ['build', 'peak'],
		summary:
			'Three, two, one: each effort shorter and harder than the last, the rests shrinking too.',
		workout: {
			name: 'VO₂ 3-2-1s',
			author: 'wattroom',
			steps: [
				warm(720, 0.4, 0.8),
				repeat(3, [
					grind(180, 1.1, 95, 110),
					hold(90, 0.5),
					grind(120, 1.15, 95, 110),
					hold(60, 0.5),
					grind(60, 1.2, 95, 110),
					hold(300, 0.5),
				]),
				cool(450, 0.55, 0.35),
			],
		},
	},
	{
		id: 'vo2-6x4',
		focus: 'VO₂ max',
		phases: ['build', 'peak'],
		summary:
			'Six fours with full rests, twenty-four minutes of it. Do it fresh or not at all.',
		workout: {
			name: 'VO₂ 6×4',
			author: 'wattroom',
			steps: [
				warm(900, 0.4, 0.8),
				repeat(6, [grind(240, 1.08, 95, 105), hold(240, 0.5)]),
				cool(720, 0.55, 0.35),
			],
		},
	},

	// ── Anaerobic: 121–150 % FTP ────────────────────────────────────────────────
	{
		id: 'anaerobic-8x1',
		phases: ['peak'],
		focus: 'Anaerobic',
		summary:
			'One-minute efforts well over threshold. Full recovery between; use it.',
		workout: {
			name: 'Anaerobic 8×1',
			author: 'wattroom',
			steps: [
				warm(720, 0.4, 0.7),
				repeat(8, [grind(60, 1.35, 100, 120), hold(240, 0.45)]),
				cool(420, 0.55, 0.35),
			],
		},
	},
	{
		id: 'attacks',
		phases: ['peak'],
		focus: 'Anaerobic',
		summary: 'Repeated attacks off a tempo base — for the ability to go again.',
		workout: {
			name: 'Attacks',
			author: 'wattroom',
			steps: [
				warm(720, 0.4, 0.7),
				repeat(4, [
					grind(30, 1.4, 100, 120),
					hold(150, 0.8),
					grind(30, 1.4, 100, 120),
					hold(300, 0.5),
				]),
				cool(420, 0.55, 0.35),
			],
		},
	},
	{
		id: 'sprint-sharpener',
		phases: ['base', 'peak'],
		focus: 'Anaerobic',
		summary:
			'Six all-out sprints. No ERG target — the trainer gets out of your way.',
		workout: {
			name: 'Sprint Sharpener',
			author: 'wattroom',
			steps: [
				warm(600, 0.45, 0.7),
				repeat(6, [{ type: 'sprint', seconds: 15 }, hold(285, 0.5)]),
				cool(300, 0.5, 0.35),
			],
		},
	},
	{
		id: 'sprints-30',
		focus: 'Anaerobic',
		phases: ['base', 'peak'],
		summary:
			'Five sprints and home. The watts are yours; the trainer steps aside.',
		workout: {
			name: 'Sprints 30',
			author: 'wattroom',
			steps: [
				warm(600, 0.45, 0.75),
				repeat(5, [sprint(15), hold(165, 0.5)]),
				cool(300, 0.5, 0.35),
			],
		},
	},
	{
		id: 'anaerobic-5x1',
		focus: 'Anaerobic',
		phases: ['peak'],
		summary: 'Five hard minutes with long rests, in thirty-five.',
		workout: {
			name: 'Anaerobic 5×1',
			author: 'wattroom',
			steps: [
				warm(600, 0.4, 0.8),
				repeat(5, [grind(60, 1.35, 100, 120), hold(180, 0.45)]),
				cool(300, 0.55, 0.35),
			],
		},
	},
	{
		id: 'crit-hour',
		focus: 'Anaerobic',
		phases: ['peak'],
		summary:
			'Corner, sprint, settle, again. Four sets of the race you have entered.',
		workout: {
			name: 'Crit Hour',
			author: 'wattroom',
			steps: [
				warm(720, 0.4, 0.8),
				repeat(4, [
					repeat(6, [grind(20, 1.35, 100, 120), hold(40, 0.8)]),
					hold(240, 0.5),
				]),
				cool(480, 0.55, 0.35),
			],
		},
	},
	{
		id: 'race-rehearsal',
		focus: 'Anaerobic',
		phases: ['peak'],
		summary:
			'Two and a half hours with the hard parts at the end, where races put them.',
		workout: {
			name: 'Race Rehearsal',
			author: 'wattroom',
			steps: [
				warm(900, 0.4, 0.75),
				hold(2400, 0.68),
				repeat(3, [grind(600, 0.95, 85, 95), hold(300, 0.55)]),
				hold(1200, 0.65),
				repeat(4, [grind(60, 1.25, 100, 120), hold(120, 0.5)]),
				hold(780, 0.55),
				cool(300, 0.5, 0.35),
			],
		},
	},
	{
		id: 'tabata-3x8',
		focus: 'Anaerobic',
		phases: ['peak'],
		summary:
			'Twenty seconds on, ten off, eight times. Three sets; the third is the workout.',
		workout: {
			name: 'Tabata 3×8',
			author: 'wattroom',
			steps: [
				warm(900, 0.4, 0.8),
				repeat(3, [
					repeat(8, [grind(20, 1.35, 100, 120), hold(10, 0.45)]),
					hold(300, 0.5),
				]),
				cool(480, 0.55, 0.35),
			],
		},
	},
	{
		id: 'anaerobic-6x90',
		focus: 'Anaerobic',
		phases: ['peak'],
		summary:
			'Ninety seconds is where a sprint stops working and the wall starts. Six times, long rests.',
		workout: {
			name: 'Anaerobic 6×90 s',
			author: 'wattroom',
			steps: [
				warm(900, 0.4, 0.8),
				repeat(6, [grind(90, 1.25, 100, 115), hold(270, 0.45)]),
				cool(540, 0.55, 0.35),
			],
		},
	},
	{
		id: 'lead-out',
		focus: 'Anaerobic',
		phases: ['peak'],
		summary:
			'Wind it up, hold the front, sprint. Five lead-outs with time to breathe between them.',
		workout: {
			name: 'Lead-Out',
			author: 'wattroom',
			steps: [
				warm(900, 0.4, 0.8),
				repeat(5, [
					grind(120, 0.9, 90, 100),
					grind(30, 1.25, 100, 120),
					sprint(15),
					hold(255, 0.5),
				]),
				cool(600, 0.55, 0.35),
			],
		},
	},
	{
		id: 'late-attacks',
		focus: 'Anaerobic',
		phases: ['peak'],
		summary:
			'Forty minutes of steady riding first, so the five attacks land on tired legs.',
		workout: {
			name: 'Late Attacks',
			author: 'wattroom',
			steps: [
				warm(900, 0.4, 0.7),
				hold(2400, 0.7),
				repeat(5, [grind(40, 1.4, 100, 120), hold(200, 0.6)]),
				hold(480, 0.65),
				cool(420, 0.55, 0.35),
			],
		},
	},

	// ── Cadence: the rpm is the work, whatever the watts ───────────────────────
	{
		id: 'spin-ups-45',
		focus: 'Cadence',
		phases: ['recovery', 'base'],
		summary:
			'A rest day that keeps the legs quick: five fast minutes at almost no load.',
		workout: {
			name: 'Easy Spin-Ups',
			author: 'wattroom',
			steps: [
				warm(600, 0.4, 0.5),
				repeat(5, [grind(60, 0.55, 105, 120), hold(180, 0.5)]),
				hold(600, 0.5),
				cool(300, 0.45, 0.35),
			],
		},
	},
	{
		id: 'cadence-pyramid',
		phases: ['base', 'recovery'],
		focus: 'Cadence',
		summary:
			'Endurance power throughout — the work is holding the cadence you are told.',
		workout: {
			name: 'Cadence Pyramid',
			author: 'wattroom',
			// The prose always said "hold the cadence you are told" — the steps
			// finally say it too (#66): up the pyramid and back down.
			steps: [
				warm(600, 0.45, 0.6),
				grind(300, 0.68, 85, 95),
				hold(120, 0.6),
				grind(300, 0.68, 95, 105),
				hold(120, 0.6),
				grind(300, 0.68, 105, 115),
				hold(120, 0.6),
				grind(300, 0.68, 95, 105),
				hold(120, 0.6),
				grind(300, 0.68, 85, 95),
				cool(300, 0.55, 0.4),
			],
		},
	},
	{
		id: 'leg-speed-45',
		focus: 'Cadence',
		phases: ['base', 'recovery'],
		summary:
			'Easy watts at three cadences, each faster than the last. Smooth, not bouncing.',
		workout: {
			name: 'Leg Speed',
			author: 'wattroom',
			steps: [
				warm(480, 0.45, 0.62),
				repeat(4, [
					grind(120, 0.65, 80, 90),
					grind(120, 0.65, 90, 100),
					grind(120, 0.65, 100, 110),
					hold(120, 0.55),
				]),
				cool(300, 0.55, 0.4),
			],
		},
	},
	{
		id: 'torque-3x6',
		focus: 'Cadence',
		phases: ['base'],
		summary:
			'Three short low-cadence blocks, a first taste of the big gear. Stop if your knees complain.',
		workout: {
			name: 'Torque 3×6',
			author: 'wattroom',
			steps: [
				warm(600, 0.45, 0.65),
				repeat(3, [grind(360, 0.8, 55, 65), hold(240, 0.55)]),
				cool(300, 0.55, 0.4),
			],
		},
	},
	{
		id: 'torque-blocks',
		phases: ['base'],
		focus: 'Cadence',
		summary:
			'Low-cadence strength work: ERG holds the watts, you hold 55–65 rpm. Stay seated.',
		workout: {
			name: 'Torque Blocks',
			author: 'wattroom',
			steps: [
				warm(600, 0.4, 0.65),
				repeat(4, [grind(360, 0.85, 55, 65), hold(240, 0.5)]),
				cool(300, 0.5, 0.35),
			],
		},
	},
	{
		id: 'torque-4x8',
		focus: 'Cadence',
		phases: ['base'],
		summary:
			'The big gear for longer: seated, still hips, 55–65 rpm. Stop if your knees complain.',
		workout: {
			name: 'Torque 4×8',
			author: 'wattroom',
			steps: [
				warm(720, 0.45, 0.7),
				repeat(4, [grind(480, 0.83, 55, 65), hold(300, 0.55)]),
				hold(480, 0.6),
				cool(180, 0.55, 0.4),
			],
		},
	},
	{
		id: 'spin-up-ladder',
		focus: 'Cadence',
		phases: ['base', 'recovery'],
		summary:
			'Half an hour of easy watts, the legs a little faster every minute. Ease off when you bounce.',
		workout: {
			name: 'Spin-Up Ladder',
			author: 'wattroom',
			steps: [
				warm(360, 0.4, 0.55),
				repeat(3, [
					grind(60, 0.6, 90, 100),
					grind(60, 0.6, 100, 110),
					grind(60, 0.6, 110, 120),
					hold(180, 0.5),
				]),
				cool(360, 0.5, 0.35),
			],
		},
	},
	{
		id: 'cadence-switches',
		focus: 'Cadence',
		phases: ['base', 'build'],
		summary:
			'The same watts in two gears: two minutes of grinding, two of spinning. Feel what each one costs.',
		workout: {
			name: 'Cadence Switches',
			author: 'wattroom',
			steps: [
				warm(480, 0.45, 0.7),
				repeat(2, [
					repeat(3, [grind(120, 0.8, 55, 65), grind(120, 0.8, 95, 105)]),
					hold(240, 0.55),
				]),
				cool(300, 0.55, 0.4),
			],
		},
	},
	{
		id: 'high-cadence-hour',
		focus: 'Cadence',
		phases: ['base', 'build'],
		summary:
			'Three tens at endurance watts, all of them at 95–105 rpm. Breathing goes up before the legs do.',
		workout: {
			name: 'High-Cadence Hour',
			author: 'wattroom',
			steps: [
				warm(600, 0.45, 0.62),
				repeat(3, [grind(600, 0.7, 95, 105), hold(240, 0.55)]),
				cool(480, 0.55, 0.4),
			],
		},
	},
	{
		id: 'torque-to-speed',
		focus: 'Cadence',
		phases: ['base', 'build'],
		summary:
			'Five minutes in the big gear, then two of fast legs while the strength is still there.',
		workout: {
			name: 'Torque to Speed',
			author: 'wattroom',
			steps: [
				warm(600, 0.45, 0.7),
				repeat(4, [
					grind(300, 0.85, 55, 65),
					grind(120, 0.65, 100, 110),
					hold(180, 0.5),
				]),
				cool(600, 0.55, 0.4),
			],
		},
	},
	{
		id: 'sweet-spot-gears',
		focus: 'Cadence',
		phases: ['build'],
		summary:
			'Three sweet-spot blocks that change gear half way: 70–80 rpm, then 95–105, and again.',
		workout: {
			name: 'Sweet Spot in Two Gears',
			author: 'wattroom',
			steps: [
				warm(600, 0.45, 0.75),
				repeat(3, [
					repeat(2, [grind(180, 0.9, 70, 80), grind(180, 0.9, 95, 105)]),
					hold(180, 0.55),
				]),
				cool(300, 0.6, 0.4),
			],
		},
	},
	{
		id: 'big-gear-5x5',
		focus: 'Cadence',
		phases: ['build'],
		summary:
			'Near threshold in the big gear. For knees that have done Torque 4×8 without a word.',
		workout: {
			name: 'Big Gear 5×5',
			author: 'wattroom',
			steps: [
				warm(720, 0.45, 0.8),
				repeat(5, [grind(300, 0.95, 55, 65), hold(240, 0.5)]),
				cool(180, 0.5, 0.35),
			],
		},
	},
	{
		id: 'three-gears-90',
		focus: 'Cadence',
		phases: ['base'],
		summary:
			'Ninety minutes at one power and three cadences, so a long ride is never one long gear.',
		workout: {
			name: 'Endurance 90 in Three Gears',
			author: 'wattroom',
			steps: [
				warm(600, 0.45, 0.65),
				repeat(4, [
					grind(360, 0.68, 70, 80),
					grind(360, 0.68, 85, 95),
					grind(360, 0.68, 100, 110),
				]),
				cool(480, 0.6, 0.4),
			],
		},
	},
];

// Test fixtures: resolvable by id (CI rides in real time and needs a short
// one), never listed — a two-minute 'workout' with a product name was how a
// smoke fixture ended up in the curated library once.
const fixtures: LibraryWorkout[] = [
	{
		id: 'smoke-test',
		phases: [],
		focus: 'Recovery',
		summary: 'CI fixture — just over a minute, end to end.',
		workout: {
			// Half a minute of ramp and a little more of steady: the seam the e2e
			// ride proves needs a step transition and a real-time clock, not a long
			// ride. This is the dominant term in CI's slowest job, so the length is
			// the minimum that exercises both step kinds AND saves: the server keeps
			// no ride under 60 samples, and at exactly 60 s a busy machine that
			// loses one second got the smoke ride refused (#2788).
			name: 'Smoke Test',
			author: 'wattroom',
			steps: [warm(30, 0.4, 0.65), hold(35, 0.75)],
		},
	},
	{
		id: 'sprint-smoke',
		phases: [],
		focus: 'Recovery',
		summary: 'CI fixture — a sprint straight after the count-in.',
		workout: {
			// The riding surface's loudest minute in the fewest seconds: the
			// count-in, the sprint's own armed countdown, its window and its
			// podium, for the reduced-motion gate (#3208) to watch.
			name: 'Sprint Smoke',
			author: 'wattroom',
			steps: [hold(5, 0.5), sprint(15), hold(40, 0.5)],
		},
	},
];

/** A step ridden to a heart-rate zone: the watts start at `target` and follow the heart (#67). */
type Beat = [seconds: number, target: number, zone: 1 | 2 | 3 | 4];

const HEART: {
	id: string;
	name: string;
	phases: Phase[];
	summary: string;
	/** Between a warm-up and a cool-down of five or ten minutes. */
	beats: Beat[];
	ends?: number;
}[] = [
	{
		id: 'heart-recovery-30',
		name: 'Heart Recovery 30',
		phases: ['recovery', 'taper'],
		summary: 'Your heart rate never leaves zone 1. If it climbs, the watts go.',
		beats: [[1200, 0.5, 1]],
		ends: 300,
	},
	{
		id: 'heart-zone-2-45',
		name: 'Heart Zone 2 45',
		phases: ['base', 'recovery'],
		summary: 'Zone 2 by your heart, whatever the watts turn out to be.',
		beats: [[2100, 0.65, 2]],
		ends: 300,
	},
	{
		id: 'heart-zone-2-60',
		name: 'Heart Zone 2 60',
		phases: ['base', 'build', 'recovery'],
		summary:
			'An aerobic hour your heart sets the pace of. Tired days get easier by themselves.',
		beats: [[2400, 0.65, 2]],
	},
	{
		id: 'heart-zone-2-90',
		name: 'Heart Zone 2 90',
		phases: ['base', 'build'],
		summary:
			'Ninety minutes in zone 2. Watch the watts drift down as you tire.',
		beats: [[4200, 0.65, 2]],
	},
	{
		id: 'heart-zone-2-120',
		name: 'Heart Zone 2 120',
		phases: ['base'],
		summary: 'Two hours in zone 2, the trainer easing off as your heart rises.',
		beats: [[6000, 0.65, 2]],
	},
	{
		id: 'heart-ladder',
		name: 'Heart Ladder',
		phases: ['base', 'build'],
		summary: 'Up through three heart zones and back down again.',
		beats: [
			[600, 0.62, 2],
			[600, 0.82, 3],
			[480, 0.95, 4],
			[600, 0.8, 3],
			[600, 0.62, 2],
		],
	},
	{
		id: 'heart-tempo-2x20',
		name: 'Heart Tempo 2×20',
		phases: ['base', 'build'],
		summary:
			'Two long blocks in heart zone 3. Give it five minutes to get there.',
		beats: [
			[1200, 0.82, 3],
			[300, 0.5, 1],
			[1200, 0.82, 3],
		],
	},
	{
		id: 'heart-threshold-3x12',
		name: 'Heart Threshold 3×12',
		phases: ['build'],
		summary:
			'Three blocks in heart zone 4. The heart takes minutes to arrive; do not chase it.',
		beats: [
			[720, 0.95, 4],
			[300, 0.5, 1],
			[720, 0.95, 4],
			[300, 0.5, 1],
			[720, 0.95, 4],
		],
	},
];

/** Whether an id is a heart-rate workout, which needs the rider's LTHR to exist. */
export const isHeartWorkout = (id: string): boolean =>
	HEART.some((entry) => entry.id === id);

/**
 * The heart-rate workouts for one rider (docs/spec/workouts.md): their zones in
 * bpm, off their LTHR. None without one: a guessed zone is no target. Zone 1
 * is a ceiling, the others a band.
 */
function heartWorkouts(lthr: number | undefined): LibraryWorkout[] {
	if (!lthr) return [];
	const zones = hrZoneRanges(lthr);
	return HEART.map(({ id, name, phases, summary, beats, ends = 600 }) => ({
		id,
		focus: 'Heart rate',
		phases,
		summary,
		workout: {
			name,
			author: 'wattroom',
			steps: [
				warm(ends, 0.4, 0.6),
				...beats.map(([seconds, target, zone]) => {
					const { low, high } = zones[zone - 1];
					return {
						type: 'steady' as const,
						seconds,
						target,
						...(zone > 1 && { hrLow: low }),
						hrHigh: high,
						hrHold: true,
					};
				}),
				cool(ends, 0.5, 0.35),
			],
		},
	}));
}

/** The whole curated library as this rider can ride it, heart-rate workouts included. */
export const libraryFor = (lthr: number | undefined): LibraryWorkout[] => [
	...library,
	...heartWorkouts(lthr),
];

export const byId = (id: string, lthr?: number): LibraryWorkout | undefined =>
	libraryFor(lthr).find((entry) => entry.id === id) ??
	fixtures.find((entry) => entry.id === id);

/** What each focus is for, in a line over its workouts. */
export const FOCUS_ABOUT: Record<Focus, string> = {
	Recovery: 'Moves the legs and costs nothing.',
	Endurance: 'Easy enough to talk. What everything else stands on.',
	Tempo: 'Comfortably hard, for a long time.',
	'Sweet spot': 'Just under threshold: a lot of work for what it costs.',
	Threshold: 'Around your FTP, the hardest you can hold for long.',
	'VO₂ max': 'Hard minutes, breathing as much as you can.',
	Anaerobic: 'Short and far over FTP: attacks, kicks and sprints.',
	Cadence:
		'The rpm is the work: big gears, fast legs, and changing between them.',
	'Heart rate': 'The trainer follows your heart, whatever the watts.',
};

export const focuses: Focus[] = [
	'Recovery',
	'Endurance',
	'Tempo',
	'Sweet spot',
	'Threshold',
	'VO₂ max',
	'Anaerobic',
	'Cadence',
	'Heart rate',
];

/** Sorted shortest-first within a focus, so a browsing rider sees the easy way in. */
export function byFocus(focus: Focus, lthr?: number): LibraryWorkout[] {
	return libraryFor(lthr)
		.filter((entry) => entry.focus === focus)
		.sort((a, b) => durationSeconds(a.workout) - durationSeconds(b.workout));
}
