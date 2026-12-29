/** The cabinet's boards, and your runs on their way to them. */
import { api } from '#lib/api.ts';
import type { ArcadeView } from '#lib/lounge/memory.ts';

export function createArcadeScores(crew: string) {
	let view = $state<ArcadeView | undefined>();
	let failed = $state(false);
	let saving = $state(false);
	/** Your best at each game since the arcade opened, saved or not. */
	const here = $state<Record<string, number>>({});
	/** The best run at each game the server has not taken, and why. */
	let unsaved = $state<Record<string, { score: number; message: string }>>({});

	async function load() {
		const res = await api<ArcadeView>(`/api/crews/${crew}/arcade`);
		failed = !res.ok;
		if (res.ok) view = res.data;
	}

	/** Sends a run, and reads the boards again once it is on them. */
	async function save(game: string, score: number): Promise<boolean> {
		here[game] = Math.max(here[game] ?? 0, score);
		saving = true;
		const res = await api(`/api/crews/${crew}/arcade`, {
			method: 'POST',
			json: { game, score },
		});
		saving = false;
		const waiting = unsaved[game]?.score ?? -1;
		if (!res.ok) {
			if (score >= waiting)
				unsaved[game] = { score, message: res.error.message };
			return false;
		}
		if (score >= waiting) delete unsaved[game];
		await load();
		return true;
	}

	return {
		load,
		save,
		get view() {
			return view;
		},
		/** The last read of the boards did not work. */
		get failed() {
			return failed;
		},
		get saving() {
			return saving;
		},
		unsaved: (game: string) => unsaved[game],
		/** Your best ever at a game, this visit's runs with it; undefined while the boards are unread. */
		best: (game: string) =>
			view && Math.max(view.games[game]?.best ?? 0, here[game] ?? 0),
	};
}
