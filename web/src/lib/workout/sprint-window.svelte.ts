import type { SprintState } from '#lib/protocol.ts';
import { serverNow } from '#lib/server-clock.ts';
import type { Segment } from './types';

/** How far ahead a sprint block is counted in on screen: docs/SPEC.md's klaxon lead. */
export const SPRINT_LEAD_SECONDS = 3;

/** What the window is computed from — the session reads it out on every sync. */
export interface SprintClock {
	segments: Segment[];
	segment: Segment | undefined;
	index: number;
	/** The workout second. */
	clock: number;
	done: boolean;
	/** The ride is over: no window. */
	over: boolean;
}

/**
 * The sprint window as a session's SprintMoment reads it (#1793): the
 * sprint block under way, or the one starting within SPRINT_LEAD_SECONDS
 * so the screen counts it in, in the server clock's ms the moment reads.
 * Computed once per block rather than every tick, so "left" runs down
 * smoothly instead of being re-anchored on every second. #1529 flipped the
 * trainer to slope for a solo sprint and left the screen reading "no
 * target — spin easy" for the whole window.
 */
export function createSprintWindow(read: () => SprintClock) {
	let window = $state<SprintState | null>(null);
	// The block and where it sits: +1 min before or in a sprint moves its
	// window, and that re-anchors it (#4445).
	let key: string | null | undefined = null;
	return {
		/** The sprint block on screen, or the one about to be — null otherwise. */
		get current() {
			return window;
		},
		/** The clock jumped (Skip, its Undo): the same block starts at another moment. */
		jumped() {
			key = undefined;
		},
		sync() {
			const { segments, segment, index, clock, done, over } = read();
			let next: number | null = null;
			let startsIn = 0;
			let seconds = 0;
			let start = 0;
			const following = segments[index + 1];
			if (over) {
				next = null;
			} else if (segment?.kind === 'sprint' && !done) {
				next = index;
				start = segment.startSeconds;
				startsIn = start - clock;
				seconds = segment.seconds;
			} else if (
				following?.kind === 'sprint' &&
				following.startSeconds - clock <= SPRINT_LEAD_SECONDS
			) {
				next = index + 1;
				start = following.startSeconds;
				startsIn = start - clock;
				seconds = following.seconds;
			}
			const at = next === null ? null : `${next}:${start}:${seconds}`;
			if (at === key) return;
			key = at;
			if (next === null) {
				window = null;
				return;
			}
			const startsAtMs = serverNow() + startsIn * 1000;
			window = { startsAtMs, endsAtMs: startsAtMs + seconds * 1000 };
		},
	};
}
