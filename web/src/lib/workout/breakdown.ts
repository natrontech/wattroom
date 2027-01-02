import { zoneOfSegment } from '#lib/components/zones.ts';
import { bandText, blockLabel, blockWords } from './block';
import { flatten } from './engine';
import type { Workout, WorkoutStep } from './types';

/** One step as a rider reads it before the ride. */
export interface StepLine {
	/** 1–7, or 0 where no watts are asked. */
	zone: number;
	/** "Warm-up", "Threshold", "Sprint". */
	label: string;
	/** "5 min" */
	length: string;
	/** In the rider's own watts, "239 W" or "106–186 W"; a heart-rate hold's bpm; empty for a sprint. */
	target: string;
	/** What else it asks for: "85–95 rpm", "under 145 bpm". */
	bands: string[];
}

/** A repeat and what it repeats. */
export interface StepSet {
	times: number;
	lines: (StepLine | StepSet)[];
}

/**
 * A workout in words, step by step, a repeat said once: what the shape cannot
 * say before you ride it. Drawn off the engine's own timeline, so it reads as
 * the ride's blocks do.
 */
export function breakdown(workout: Workout, ftp: number): StepSet['lines'] {
	const segments = flatten(workout);
	const walk = (steps: WorkoutStep[], path: number[]): StepSet['lines'] =>
		steps.flatMap((step, i) => {
			const here = [...path, i];
			if (step.type === 'repeat') {
				const lines = walk(step.steps, here);
				return step.times === 1 ? lines : [{ times: step.times, lines }];
			}
			const at = here.join();
			const seg = segments.find((s) => s.stepPath.join() === at);
			if (!seg) return [];
			const [target, length, cadence] = blockWords(seg, ftp);
			const heart = !seg.hrHold && bandText(seg.hrLow, seg.hrHigh, 'bpm', 0);
			return [
				{
					zone: zoneOfSegment(seg, ftp),
					label: blockLabel(seg, workout, ftp),
					length,
					target: seg.kind === 'steady' || seg.kind === 'ramp' ? target : '',
					bands: [cadence, heart && heart.text].filter((b) => !!b) as string[],
				},
			];
		});
	return walk(workout.steps, []);
}
