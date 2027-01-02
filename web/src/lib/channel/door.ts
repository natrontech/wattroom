import { play } from '#lib/sound/cues.ts';

/** A rider through the channel's door and its call's within this came, or went, once. */
const TOGETHER_MS = 10_000;
/** A goodbye waits this long: a page reloaded and a blink of the Wi-Fi are neither a leave nor a join. */
const BACK_MS = 3000;

/** What is heard at the door: each rider's coming and going, once. */
export function createDoor() {
	const said = new Map<string, number>();
	const leaving = new Map<string, ReturnType<typeof setTimeout>>();
	/** Whether this is the first time in `TOGETHER_MS`, and it is from now on. */
	function news(event: 'join' | 'leave', rider: string): boolean {
		const key = `${event} ${rider}`;
		const now = Date.now();
		if (now - (said.get(key) ?? -Infinity) < TOGETHER_MS) return false;
		said.set(key, now);
		return true;
	}
	return {
		join(rider: string, say: string) {
			clearTimeout(leaving.get(rider));
			const back = leaving.delete(rider);
			if (news('join', rider) && !back) play('join', { say });
		},
		leave(rider: string, say: string) {
			if (leaving.has(rider)) return;
			leaving.set(
				rider,
				setTimeout(() => {
					leaving.delete(rider);
					if (news('leave', rider)) play('leave', { say });
				}, BACK_MS),
			);
		},
		close() {
			for (const going of leaving.values()) clearTimeout(going);
		},
	};
}
