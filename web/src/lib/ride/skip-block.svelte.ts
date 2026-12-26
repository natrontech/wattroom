import { toasts } from '#lib/toast.svelte.ts';
import { blockLabel } from '#lib/workout/block.ts';
import type { Segment, Workout } from '#lib/workout/types.ts';

/** How long a Skip can be taken back: a rider at full gas finds Undo late. */
export const SKIP_UNDO_SECONDS = 8;

/** As much of a workout session as Skip and its Undo read. */
export type SkippableRide = {
	workout: Workout;
	ftp: number;
	info: { segment: Segment | undefined };
	/** The last Skip can still be taken back: not after End or another workout. */
	readonly skipped: boolean;
	skip(): boolean;
	undoSkip(): void;
};

let close: (() => void) | undefined;

/**
 * Skip block, from the bar and from the phone: it runs at once and can be
 * taken back (AGENTS.md: reversible actions run at once with an undo toast).
 * One toast at a time, since Undo takes back the last Skip only, and it goes
 * with the ride or the workout it belongs to. The session's own skip() stays
 * silent: the ramp test ends its ramp with it.
 */
export function skipBlock(ride: SkippableRide) {
	const name = blockLabel(ride.info.segment, ride.workout, ride.ftp);
	if (!ride.skip()) return;
	close?.();
	const id = toasts.push(`Skipped ${name}`, {
		undo: () => ride.undoSkip(),
		seconds: SKIP_UNDO_SECONDS,
		ride: true,
	});
	// A root of its own: the phone skips while the rider reads another page.
	const stop = $effect.root(() => {
		$effect(() => {
			if (!ride.skipped || !toasts.items.some((t) => t.id === id)) close?.();
		});
	});
	close = () => {
		close = undefined;
		stop();
		toasts.dismiss(id);
	};
}
