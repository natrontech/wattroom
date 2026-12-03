/**
 * A call at most once every ms: the first at once, any more inside the
 * window folded into one when it closes, so the last word always lands.
 */
export function throttle(fn: () => void, ms: number) {
	let last = -Infinity;
	let timer: ReturnType<typeof setTimeout> | undefined;
	return {
		call() {
			if (timer) return;
			const wait = last + ms - Date.now();
			if (wait <= 0) {
				last = Date.now();
				fn();
				return;
			}
			timer = setTimeout(() => {
				timer = undefined;
				last = Date.now();
				fn();
			}, wait);
		},
		stop() {
			clearTimeout(timer);
			timer = undefined;
		},
	};
}
