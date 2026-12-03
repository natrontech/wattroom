import { confirm } from '#lib/confirm.svelte.ts';
import { play } from '#lib/sound/cues.ts';
import { toasts } from '#lib/toast.svelte.ts';

/** How long End ride on a free ride alone can be taken back (UX-07). */
export const END_UNDO_SECONDS = 5;

/**
 * End ride on a free ride alone runs at once and can be taken back (UX-07;
 * AGENTS.md: reversible actions run at once with an undo toast). End stops
 * the ride counting and closes its screen; Undo rides the same ride on.
 * Only the save cannot be taken back: it files the ride with its XP and
 * sends it to Strava, and the server keys a ride on its start, so a ride
 * resumed after its save could never be saved whole. The save waits for
 * the window to close, the trainer held until then. Walking away from the
 * ride's screen closes it at once (`settle`).
 */
export function createEndWindow(
	ride: {
		/** Stop counting and close the riding screen. */
		stop(): void;
		/** Undo: the same ride rides on. */
		resume(): void;
		/** Save it, and let the trainer go. */
		settle(): void;
	},
	seconds = END_UNDO_SECONDS,
) {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let toast: number | undefined;
	function close() {
		clearTimeout(timer);
		timer = undefined;
		if (toast !== undefined) toasts.dismiss(toast);
		toast = undefined;
	}
	const ending = {
		/** End was pressed and can still be taken back. */
		get open() {
			return timer !== undefined;
		},
		end() {
			if (timer !== undefined) return;
			ride.stop();
			play('block', { semitones: -5, say: 'Ride ended' });
			timer = setTimeout(() => ending.settle(), seconds * 1000);
			toast = toasts.push('Ride ended', { undo: ending.undo, seconds });
		},
		undo() {
			if (timer === undefined) return;
			close();
			ride.resume();
			play('go', { say: 'Riding again' });
		},
		settle() {
			if (timer === undefined) return;
			close();
			ride.settle();
		},
	};
	return ending;
}

/**
 * End ride on a workout asks first (#2623): the rest of the workout cannot
 * be resumed, and one stray tap filed a cut ride (errors.md). The riding
 * screen's End ride and the ride dock's ask the same question.
 */
export function askToEndWorkout(): Promise<boolean> {
	return confirm({
		title: 'End the ride?',
		body: 'The rest of the workout cannot be resumed. What you have ridden is saved if it is a minute or longer.',
		action: 'End the ride',
		cancel: 'Keep riding',
	});
}

/**
 * The ramp test ends itself when the rider blows, so stopping it early asks
 * (#2623): its screen's button and the ride dock's.
 */
export function askToStopRamp(): Promise<boolean> {
	return confirm({
		title: 'Stop the ramp test here?',
		body: 'The test cannot be resumed. Your result is worked out from what you have ridden so far.',
		action: 'Stop the test',
		cancel: 'Keep going',
	});
}
