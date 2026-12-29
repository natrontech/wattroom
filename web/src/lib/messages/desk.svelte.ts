import { account } from '#lib/account.svelte.ts';
import { createPendingImage } from '#lib/chat/pending-image.svelte.ts';

/** A line as the composer hands it over. */
export interface Draft {
	text: string;
	image?: Blob;
	/** A temporary line's timer in seconds (#2644). */
	expiresIn?: number;
	/** Goes as a poke (#2721); a DM only, and words only. */
	poke?: boolean;
}

/** A line on its way, or one that did not get there. */
export interface Outgoing extends Draft {
	key: string;
	at: number;
	/** The picture as the rider has it, until the server's own is drawn. */
	preview?: string;
	/** Why it did not go; null while it is going. */
	refused: string | null;
}

type Deliver = (draft: Draft) => Promise<string | null>;

let made = 0;

/**
 * What a rider has written in one thread and the server does not have yet: the
 * draft with its picture and timer, and the lines on their way. It belongs to
 * the thread and not to the page showing it, so going to another channel and
 * back finds the half-written line, and a line refused meanwhile is still
 * there to send again.
 */
export function createDesk() {
	let text = $state('');
	let expiresIn = $state(0);
	const picture = createPendingImage();
	let outgoing = $state.raw<Outgoing[]>([]);
	let deliver: Deliver | null = null;
	let sending = false;

	const change = (key: string, to: Partial<Outgoing>) =>
		(outgoing = outgoing.map((o) => (o.key === key ? { ...o, ...to } : o)));
	const drop = (key: string) => {
		const gone = outgoing.find((o) => o.key === key);
		outgoing = outgoing.filter((o) => o.key !== key);
		if (gone?.preview) URL.revokeObjectURL(gone.preview);
	};

	/** One at a time, so lines arrive in the order they were written. */
	async function work() {
		if (sending) return;
		sending = true;
		for (;;) {
			const line = outgoing.find((o) => o.refused === null);
			if (!line || !deliver) break;
			const refused = await deliver(line);
			if (refused === null) drop(line.key);
			else change(line.key, { refused });
		}
		sending = false;
	}

	return {
		/** The words in the box. */
		get text() {
			return text;
		},
		set text(to: string) {
			text = to;
		},
		/**
		 * A temporary message (#2644): the timer stays set for every line until
		 * the rider takes it off. A run of lines meant to vanish is one choice.
		 */
		get expiresIn() {
			return expiresIn;
		},
		set expiresIn(to: number) {
			expiresIn = to;
		},
		picture,
		get outgoing() {
			return outgoing;
		},
		/** How this thread sends; the page showing it says so. */
		via(way: Deliver) {
			deliver = way;
			void work();
		},
		send(draft: Draft) {
			outgoing = [
				...outgoing,
				{
					...draft,
					key: `out-${(made += 1)}`,
					at: Date.now(),
					preview: draft.image && URL.createObjectURL(draft.image),
					refused: null,
				},
			];
			void work();
		},
		/** Send a refused line again, after the ones already waiting. */
		again(key: string) {
			const line = outgoing.find((o) => o.key === key);
			if (!line) return;
			outgoing = [
				...outgoing.filter((o) => o !== line),
				{ ...line, at: Date.now(), refused: null },
			];
			void work();
		},
		drop,
	};
}

export type Desk = ReturnType<typeof createDesk>;

const desks = new Map<string, Desk>();

/** The desk of one thread, for whoever is signed in; it lasts for the session. */
export function deskOf(thread: string): Desk {
	const key = `${account.me?.id}:${thread}`;
	const desk = desks.get(key) ?? createDesk();
	desks.set(key, desk);
	return desk;
}
