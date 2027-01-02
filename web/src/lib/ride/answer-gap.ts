/**
 * The hub passes a riding screen's gear, pause or view answer once per kind
 * every 100 ms (server remoteMinGap), a few bunched by the network aside, and
 * drops the rest without a word. A press answered right after another answer
 * of its kind was lost, and the phone kept showing Pause on a paused ride. So
 * the first answer goes at once and a later one waits out the gap, the newest
 * replacing any still waiting: the phone always ends on the screen's state.
 */
export const ANSWER_GAP_MS = 150;

export function answerer<T>(
	send: (state: T) => void,
	now = () => Date.now(),
): (state: T) => void {
	let last = -Infinity;
	let waiting: ReturnType<typeof setTimeout> | undefined;
	const say = (state: T) => {
		clearTimeout(waiting);
		const wait = last + ANSWER_GAP_MS - now();
		if (wait > 0) {
			waiting = setTimeout(() => say(state), wait);
			return;
		}
		last = now();
		send(state);
	};
	return say;
}
