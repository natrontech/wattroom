/**
 * WattRoom's training plans (docs/spec/workouts.md "Training plans"): a goal,
 * a few weeks, and library workouts in the order a week rides them. Written
 * by hand from the library, never generated. The server keeps which one a
 * rider follows and its days; what a plan is lives here, as the library does.
 */
import { todayRows } from '#lib/home/today.ts';
import type { Progression } from '#lib/progression.ts';
import type { ServerRide } from '#lib/ride/list.ts';
import { durationSeconds } from './engine';
import { effortOf, plannedLoad, type EffortLevel } from './effort';
import { byId, type Phase } from './library';
import {
	dayStart,
	localDay,
	mondayOf,
	type Following,
	type PlannedRide,
} from './plan.svelte';
import { buildRampTest, RAMP } from './ramp';
import type { Workout } from './types';

export interface TrainingWeek {
	phase: Phase;
	/** Library ids, one for each of the week's days in order. */
	rides: string[];
}

export interface TrainingPlan {
	id: string;
	name: string;
	/** What the rider has at the end of it. */
	goal: string;
	/** Who it is for, and how it gets there. */
	about: string;
	weeks: TrainingWeek[];
}

/**
 * The ramp test in a plan. It is no library workout: it measures the FTP the
 * others are written in, and it has a screen of its own. How long and how much
 * is where a test tends to end, not a prescription.
 */
export const RAMP_TEST = {
	id: 'ramp-test',
	name: 'Ramp test',
	minutes: 28,
	load: 30,
} as const;

const week = (phase: Phase, ...rides: string[]): TrainingWeek => ({
	phase,
	rides,
});

export const trainingPlans: TrainingPlan[] = [
	{
		id: 'back-on-the-bike',
		name: 'Back on the Bike',
		goal: 'Three rides a week, and they feel normal again.',
		about:
			'For a first winter indoors, or the weeks after a break. It starts short, adds a little every week and ends with a ramp test, so what comes next fits you.',
		weeks: [
			week('base', 'spin-up-ladder', 'endurance-30', 'endurance-45'),
			week('base', 'tempo-2x8', 'endurance-45', 'endurance-60'),
			week('base', 'tempo-climb-2x15', 'endurance-45', 'endurance-75-builder'),
			week('recovery', 'recovery-spin', 'spin-up-ladder', 'ramp-test'),
		],
	},
	{
		id: 'build-your-base',
		name: 'Build Your Base',
		goal: 'Ride three hours steady, and still talk at the end.',
		about:
			'The long rides grow and one tempo ride a week keeps the legs honest. Begin here when hard weeks are still months away.',
		weeks: [
			week('base', 'tempo-3x10', 'endurance-60', 'endurance-90'),
			week('base', 'tempo-2x20', 'endurance-60', 'endurance-120-rolling'),
			week(
				'base',
				'tempo-3x15',
				'endurance-75-builder',
				'endurance-fast-finish',
			),
			week('recovery', 'cadence-pyramid', 'recovery-45', 'endurance-60'),
			week(
				'base',
				'sweet-spot-3x12',
				'endurance-75-builder',
				'endurance-150-sprints',
			),
			week('base', 'sweet-spot-2x20', 'endurance-75-builder', 'endurance-180'),
		],
	},
	{
		id: 'raise-your-ftp',
		name: 'Raise Your FTP',
		goal: 'More watts for an hour, measured before and after.',
		about:
			'A ramp test, four weeks of sweet spot and threshold around one easy week, and the same test again. Every target follows the number the first one gives you.',
		weeks: [
			week('build', 'ramp-test', 'sweet-spot-3x12', 'endurance-90'),
			week('build', 'threshold-3x10', 'sweet-spot-4x8', 'endurance-90'),
			week(
				'build',
				'threshold-4x8',
				'sweet-spot-2x20',
				'endurance-120-rolling',
			),
			week('recovery', 'cadence-pyramid', 'recovery-45', 'endurance-60'),
			week(
				'build',
				'threshold-3x12',
				'sweet-spot-climb-3x15',
				'endurance-120-rolling',
			),
			week('taper', 'threshold-3x6', 'openers', 'ramp-test'),
		],
	},
	{
		id: 'vo2-block',
		name: 'VO₂ Block',
		goal: 'A higher ceiling: hard minutes you can repeat.',
		about:
			'Two hard rides a week for three weeks, everything else easy, then a test. Short and demanding, so come to it rested and with a base under you.',
		weeks: [
			week('build', 'vo2-5x3', 'vo2-30-30', 'endurance-90'),
			week('build', 'vo2-4x4', 'vo2-40-20', 'endurance-120-rolling'),
			week('peak', 'vo2-6x4', 'vo2-30-15', 'endurance-90'),
			week('taper', 'recovery-45', 'vo2-primer-30', 'ramp-test'),
		],
	},
	{
		id: 'climb-a-long-pass',
		name: 'Climb a Long Pass',
		goal: 'An hour and more uphill at one steady power.',
		about:
			'Long efforts just under threshold, and the low cadence a real climb leaves you with. The last week is light: ride the pass at the end of it.',
		weeks: [
			week('base', 'tempo-climb-2x15', 'torque-3x6', 'endurance-90'),
			week('base', 'tempo-2x20', 'torque-blocks', 'endurance-120-rolling'),
			week('build', 'sweet-spot-3x12', 'big-gear-5x5', 'endurance-fast-finish'),
			week('recovery', 'cadence-pyramid', 'recovery-45', 'endurance-60'),
			week(
				'build',
				'sweet-spot-climb-3x15',
				'torque-to-speed',
				'endurance-fast-finish',
			),
			week(
				'build',
				'threshold-climb-4x10',
				'torque-to-speed',
				'long-pass-3x30',
			),
			week('build', 'hour-of-power', 'sweet-spot-gears', 'tempo-4x20'),
			week('taper', 'threshold-3x6', 'recovery-spin', 'openers'),
		],
	},
	{
		id: 'long-day-out',
		name: 'Long Day Out',
		goal: 'A gran fondo or a big tour, with something left for its end.',
		about:
			'One ride a week grows to three hours, the others stay short enough to fit a working week. The last week is light: the big day comes at the end of it.',
		weeks: [
			week('base', 'tempo-2x20', 'endurance-45', 'endurance-90'),
			week('base', 'tempo-3x15', 'endurance-60', 'endurance-120-rolling'),
			week('base', 'sweet-spot-3x12', 'endurance-60', 'endurance-150-sprints'),
			week('recovery', 'leg-speed-45', 'recovery-45', 'endurance-60'),
			week('base', 'sweet-spot-2x20', 'endurance-60', 'endurance-150-sprints'),
			week('base', 'tempo-pyramid', 'endurance-60', 'endurance-180'),
			week('build', 'sweet-spot-2x30', 'endurance-60', 'long-pass-3x30'),
			week('taper', 'threshold-2x6', 'recovery-spin', 'openers'),
		],
	},
	{
		id: 'race-ready',
		name: 'Race Ready',
		goal: 'Follow the attacks, and still sprint at the end.',
		about:
			'Four rides a week: VO₂ max and threshold first, then attacks, lead-outs and a race rehearsal. The last week drops the hours and keeps the sharpness.',
		weeks: [
			week(
				'build',
				'vo2-5x3',
				'spin-ups-45',
				'threshold-3x10',
				'endurance-75-builder',
			),
			week(
				'build',
				'vo2-40-20',
				'endurance-45',
				'threshold-over-unders',
				'endurance-75-builder',
			),
			week(
				'recovery',
				'recovery-45',
				'leg-speed-45',
				'recovery-spin',
				'endurance-60',
			),
			week('peak', 'attacks', 'endurance-45', 'vo2-3-2-1', 'endurance-90'),
			week(
				'peak',
				'anaerobic-6x90',
				'endurance-45',
				'race-rehearsal',
				'recovery-spin',
			),
			week(
				'taper',
				'vo2-quick-20',
				'recovery-spin',
				'threshold-2x6',
				'openers',
			),
		],
	},
	{
		id: 'smoother-legs',
		name: 'Smoother Legs',
		goal: 'At home in any gear, from 55 rpm to 110.',
		about:
			'The rpm is the work, so most of it is easy on the lungs. Good between two harder plans, or beside other sport.',
		weeks: [
			week('base', 'spin-up-ladder', 'torque-3x6', 'endurance-60'),
			week('base', 'leg-speed-45', 'torque-blocks', 'endurance-60'),
			week(
				'build',
				'cadence-switches',
				'torque-to-speed',
				'endurance-75-builder',
			),
			week('recovery', 'cadence-pyramid', 'recovery-45', 'endurance-45'),
			week('build', 'sweet-spot-gears', 'high-cadence-hour', 'three-gears-90'),
		],
	},
];

export const trainingById = (id: string): TrainingPlan | undefined =>
	trainingPlans.find((plan) => plan.id === id);

export interface PlanRide {
	id: string;
	name: string;
	minutes: number;
	load: number;
	/** The ramp test's is drawn as far as the rider's FTP says they get. */
	workout: Workout;
	/** Absent on the ramp test: as hard as the rider can go. */
	effort?: EffortLevel;
}

function rampAsRidden(ftp: number): Workout {
	const ramp = buildRampTest();
	return {
		...ramp,
		steps: ramp.steps.filter(
			(step) =>
				step.type !== 'steady' ||
				!step.watts ||
				step.watts <= Math.max(ftp, RAMP.startWatts) / RAMP.ftpFraction,
		),
	};
}

/** One ride of a plan as it is shown and sent; the library test holds every id. */
export function planRide(id: string, ftp: number): PlanRide {
	if (id === RAMP_TEST.id) return { ...RAMP_TEST, workout: rampAsRidden(ftp) };
	const { workout } = byId(id)!;
	return {
		id,
		name: workout.name,
		minutes: Math.round(durationSeconds(workout) / 60),
		load: plannedLoad(workout, ftp),
		workout,
		effort: effortOf(workout, ftp) ?? undefined,
	};
}

export interface WeekSum {
	phase: Phase;
	minutes: number;
	load: number;
}

export const weekSums = (plan: TrainingPlan, ftp: number): WeekSum[] =>
	plan.weeks.map(({ phase, rides }) => {
		const list = rides.map((id) => planRide(id, ftp));
		return {
			phase,
			minutes: list.reduce((sum, r) => sum + r.minutes, 0),
			load: list.reduce((sum, r) => sum + r.load, 0),
		};
	});

/** "2–4 h", from a plan's lightest week to its biggest, to the half hour. */
export function weekHours(sums: WeekSum[]): string {
	const half = (minutes: number) => Math.round(minutes / 30) / 2;
	const all = sums.map((s) => half(s.minutes));
	const [low, high] = [Math.min(...all), Math.max(...all)];
	return low === high ? `${low} h` : `${low}–${high} h`;
}

export type Fit = 'fits' | 'more' | 'less';

/**
 * A plan's biggest week beside what the rider does now. Fitness is their load
 * a day over six weeks, so seven of it is their usual week. Unknown through
 * the cold start, when that average is not one yet.
 */
export function fitOf(
	sums: WeekSum[],
	load: Progression['load'],
): Fit | undefined {
	if (!load || load.building || load.fitness <= 0) return undefined;
	const share = Math.max(...sums.map((s) => s.load)) / (load.fitness * 7);
	return share > 1.5 ? 'more' : share < 0.8 ? 'less' : 'fits';
}

/** Days a week rides on, 0 Monday to 6 Sunday: spread, the long one on the weekend. */
export const usualDays = (rides: number): number[] =>
	rides === 4 ? [1, 3, 5, 6] : [1, 3, 5];

const addDays = (day: Date, n: number) =>
	new Date(day.getFullYear(), day.getMonth(), day.getDate() + n);

/** Mondays a plan can start on: today if it is one, then the next. */
export function startMondays(today: Date, n = 4): Date[] {
	const monday = mondayOf(today);
	const first = localDay(monday) === localDay(today) ? 0 : 7;
	return Array.from({ length: n }, (_, i) => addDays(monday, first + i * 7));
}

/** A plan laid on the calendar, as the server takes it. */
export function layOut(
	plan: TrainingPlan,
	monday: Date,
	days: readonly number[],
	ftp: number,
) {
	const on = [...days].sort((a, b) => a - b);
	return {
		plan: plan.id,
		startDay: localDay(monday),
		endDay: localDay(addDays(monday, plan.weeks.length * 7 - 1)),
		rides: plan.weeks.flatMap(({ rides }, w) =>
			rides.map((id, i) => {
				const { name, minutes } = planRide(id, ftp);
				return {
					day: localDay(addDays(monday, w * 7 + on[i])),
					libraryId: id,
					name,
					minutes,
				};
			}),
		),
	};
}

export interface Progress {
	/** Which week today is in, from 1; 0 before it starts, past its last once it is over. */
	week: number;
	/** Of the rides still in it: how many there are and how many are ridden. */
	total: number;
	done: number;
	/** How much of each week's Load is ridden, 0 to 1. */
	weeks: number[];
}

/** How far a rider is in the plan they follow: its days beside their rides. */
export function progressOf(
	following: Following,
	planned: readonly PlannedRide[],
	rides: readonly ServerRide[],
	ftp: number,
	today: Date,
): Progress {
	const start = dayStart(following.startDay);
	// Rounded: a night the clocks moved is 23 or 25 hours.
	const weekOf = (day: Date) =>
		Math.floor(Math.round((+addDays(day, 0) - +start) / 86_400_000) / 7);
	const count = weekOf(dayStart(following.endDay)) + 1;
	const load = Array.from({ length: count }, () => ({ all: 0, done: 0 }));
	const mine = planned.filter((ride) => ride.trainingId === following.id);
	let done = 0;
	for (const day of new Set(mine.map((ride) => ride.day)))
		// Every ride of the day, so one ride never does two of them.
		for (const { plan, ridden } of todayRows(planned, rides, day)) {
			if (plan.trainingId !== following.id) continue;
			if (ridden) done++;
			const week = load[weekOf(dayStart(day))];
			if (!week) continue; // moved past the plan's last day
			const cost = plannedCost(plan, ftp);
			week.all += cost;
			if (ridden) week.done += cost;
		}
	return {
		week: Math.min(Math.max(weekOf(today) + 1, 0), count + 1),
		total: mine.length,
		done,
		weeks: load.map((w) => (w.all > 0 ? w.done / w.all : 0)),
	};
}

/** A planned ride's Load, or its minutes where this app no longer knows it. */
const plannedCost = (ride: PlannedRide, ftp: number): number =>
	ride.libraryId === RAMP_TEST.id || (ride.libraryId && byId(ride.libraryId))
		? planRide(ride.libraryId, ftp).load
		: (ride.minutes ?? 0);
