import type { ApiResult } from '#lib/api.ts';
import type { ChatReactionCount } from '#lib/protocol.ts';

/**
 * A thread's reactions, a text channel's and a DM's alike: what the server
 * last said, with the presses still on their way laid over it. A press shows
 * at once, count and all; a read that was asked before it cannot take it back;
 * and pressing twice quickly ends where the rider left it, because the second
 * press waits for the first one's answer instead of racing it.
 */
export function createReactions(
	post: (id: string, cheer: string) => Promise<ApiResult<ChatReactionCount>>,
) {
	let counts = $state.raw<Record<string, Record<string, number>>>({});
	/** "id:cheer" → I pressed it, as the server has it. */
	let mine = $state.raw<Record<string, boolean>>({});
	/** "id:cheer" → what I want it to be, while asking. */
	let wanted = $state.raw<Record<string, boolean>>({});

	const split = (key: string) => {
		const at = key.indexOf(':');
		return [key.slice(0, at), key.slice(at + 1)];
	};
	const shownMine = $derived({ ...mine, ...wanted });
	const shownCounts = $derived.by(() => {
		const out = { ...counts };
		for (const [key, on] of Object.entries(wanted)) {
			if (on === !!mine[key]) continue;
			const [id, cheer] = split(key);
			const was = out[id]?.[cheer] ?? 0;
			out[id] = { ...out[id], [cheer]: Math.max(0, was + (on ? 1 : -1)) };
		}
		return out;
	});

	return {
		get counts() {
			return shownCounts;
		},
		get mine() {
			return shownMine;
		},
		/** What a read says; the presses on their way stay on top of it. */
		learn(
			said: Record<string, Record<string, number>>,
			pressed: Record<string, readonly string[] | undefined>,
		) {
			counts = said;
			mine = Object.fromEntries(
				Object.entries(pressed).flatMap(([id, cheers]) =>
					(cheers ?? []).map((cheer) => [`${id}:${cheer}`, true]),
				),
			);
		},
		/** Toggle mine; the refusal, or null once it stands. */
		async toggle(id: string, cheer: string): Promise<string | null> {
			const key = `${id}:${cheer}`;
			const asking = key in wanted;
			wanted = { ...wanted, [key]: !shownMine[key] };
			if (asking) return null;
			for (let left = 4; ; left -= 1) {
				const res = await post(id, cheer);
				const { [key]: want, ...rest } = wanted;
				if (!res.ok) {
					wanted = rest;
					return res.error.message;
				}
				counts = {
					...counts,
					[id]: { ...counts[id], [cheer]: res.data.count },
				};
				mine = { ...mine, [key]: res.data.added };
				// Pressed again meanwhile: ask once more, but not for ever.
				if (res.data.added !== want && left > 0) continue;
				wanted = rest;
				return null;
			}
		},
	};
}
