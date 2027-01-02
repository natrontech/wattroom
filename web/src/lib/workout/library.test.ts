import { describe, expect, it } from 'vitest';
import type { Workout } from './types';
import { durationSeconds, flatten, targetAt } from './engine';
import { effortOf } from './effort';
import {
	byFocus,
	byId,
	focuses,
	isHeartWorkout,
	library as watts,
	libraryFor,
	PHASES,
} from './library';
import { validateWorkout } from './validate';

const FTP = 250;
const LTHR = 170;
// Everything a rider with an LTHR has: the heart-rate workouts too.
const library = libraryFor(LTHR);

describe('library', () => {
	it('ships the 50 workouts and more docs/spec/workouts.md promises', () => {
		expect(library.length).toBeGreaterThanOrEqual(50);
	});

	it('has unique ids', () => {
		const ids = library.map((entry) => entry.id);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it('names no two alike: a planned ride is matched by its name', () => {
		const names = library.map((entry) => entry.workout.name);
		expect(new Set(names).size).toBe(names.length);
	});

	it('asks for a cadence in every block a Cadence workout is about', () => {
		for (const { id, workout } of byFocus('Cadence'))
			expect(
				flatten(workout).filter((seg) => seg.cadenceLow !== undefined).length,
				id,
			).toBeGreaterThanOrEqual(3);
	});

	it('covers every focus', () => {
		for (const focus of focuses) {
			expect(
				byFocus(focus, LTHR).length,
				`${focus} has no workouts`,
			).toBeGreaterThan(0);
		}
	});

	it('every workout has a name, a summary and a positive duration', () => {
		for (const entry of library) {
			expect(entry.workout.name, entry.id).toBeTruthy();
			expect(entry.summary, entry.id).toBeTruthy();
			expect(durationSeconds(entry.workout), entry.id).toBeGreaterThan(0);
		}
	});

	/**
	 * The library is curated content, so the risk is drift rather than crashes: a
	 * "recovery" session quietly containing threshold work is worse than a broken one,
	 * because nobody notices until a rider is cooked on their rest day.
	 *
	 * Bands are docs/SPEC.md's Coggan zones. Sweet spot is the one named band that is
	 * not a Coggan zone — 88–94 % FTP by the standard definition.
	 */
	it('keeps its hardest sustained effort inside the band its focus claims', () => {
		const ceilings: Record<string, number> = {
			Recovery: 0.75, // warmups and openers legitimately touch tempo briefly
			Endurance: 0.9,
			Tempo: 0.9,
			'Sweet spot': 1.05, // over-unders cross FTP on purpose
			Threshold: 1.05,
			'VO₂ max': 1.2,
			Anaerobic: 1.5,
			Cadence: 0.95, // the rpm is the work
			'Heart rate': 1,
		};

		for (const entry of library) {
			const peak = Math.max(
				...flatten(entry.workout)
					.filter((segment) => segment.kind !== 'sprint')
					.map((segment) =>
						Math.max(segment.fromFraction ?? 0, segment.toFraction ?? 0),
					),
			);
			expect(
				peak,
				`${entry.id} (${entry.focus}) peaks at ${peak}`,
			).toBeLessThanOrEqual(ceilings[entry.focus]);
		}
	});

	it('produces a real ERG target at the start of every workout', () => {
		for (const entry of library) {
			const segments = flatten(entry.workout);
			const { targetWatts } = targetAt(segments, FTP, 0);
			// Sprint-first workouts would legitimately have none; none of ours start that way.
			expect(targetWatts, entry.id).not.toBeNull();
			expect(targetWatts!, entry.id).toBeGreaterThan(0);
		}
	});

	it('arms no sprint longer than the 15 s sprint moment docs/SPEC.md defines', () => {
		const sprints = (steps: Workout['steps']): number[] =>
			steps.flatMap((step) =>
				step.type === 'sprint'
					? [step.seconds]
					: step.type === 'repeat'
						? sprints(step.steps)
						: [],
			);
		for (const entry of library) {
			for (const seconds of sprints(entry.workout.steps)) {
				expect(
					seconds,
					`${entry.id} arms a ${seconds} s sprint`,
				).toBeLessThanOrEqual(15);
			}
		}
	});

	it('passes its own validation, whatever the rider’s LTHR', () => {
		for (const lthr of [100, LTHR, 210])
			for (const { id, workout } of libraryFor(lthr))
				expect(validateWorkout(workout), `${id} at ${lthr}`).toMatchObject({
					ok: true,
				});
	});

	it('has heart-rate workouts only for a rider with an LTHR, each one a hold', () => {
		expect(libraryFor(undefined)).toEqual(watts);
		expect(byId('heart-zone-2-60')).toBeUndefined();
		expect(isHeartWorkout('heart-zone-2-60')).toBe(true);
		for (const { id, workout } of byFocus('Heart rate', LTHR))
			expect(
				flatten(workout).some((seg) => seg.hrHold),
				id,
			).toBe(true);
	});

	it('fills every length from half an hour to three hours, and every week of a plan', () => {
		const minutes = watts.map((e) => durationSeconds(e.workout) / 60);
		for (const [from, to] of [
			[0, 30],
			[30, 45],
			[45, 60],
			[60, 90],
			[90, 120],
			[120, 180],
		])
			expect(
				minutes.filter((m) => m > from && m <= to).length,
				`${from}–${to} min`,
			).toBeGreaterThanOrEqual(3);
		for (const phase of PHASES)
			expect(
				watts.filter((e) => e.phases.includes(phase)).length,
				phase,
			).toBeGreaterThanOrEqual(3);
	});

	it('rates every workout, and keeps a recovery week off the hard ones', () => {
		const levels = new Set(library.map((e) => effortOf(e.workout, FTP)));
		expect([...levels].sort()).toEqual([1, 2, 3, 4, 5]);
		for (const e of library.filter((x) => x.phases.includes('recovery')))
			expect(effortOf(e.workout, FTP), e.id).toBeLessThanOrEqual(2);
	});

	it('finds workouts by id and misses cleanly', () => {
		expect(byId('sweet-spot-2x20')?.workout.name).toBe('Sweet Spot 2×20');
		expect(byId('nope')).toBeUndefined();
	});

	it('orders a focus shortest first, so the easy way in is at the top', () => {
		const durations = byFocus('Sweet spot').map((entry) =>
			durationSeconds(entry.workout),
		);
		expect(durations).toEqual([...durations].sort((a, b) => a - b));
	});
});
