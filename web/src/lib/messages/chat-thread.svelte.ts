import { api } from '#lib/api.ts';
import { uploadImage } from '#lib/chat/upload.ts';
import { presence } from '#lib/presence.svelte.ts';
import {
	MaxChannelLines,
	type ChatEdit,
	type ChatLine,
	type ChatReactionCount,
} from '#lib/protocol.ts';
import type { Announcement } from '#lib/channels.ts';
import type { Draft } from '#lib/messages/desk.svelte.ts';
import { isFinal, readOrder } from '#lib/messages/reads.ts';
import { createReactions } from '#lib/messages/reacting.svelte.ts';

/**
 * One chat read and written over HTTP — a text channel's (#2448). No socket:
 * chat left the tick (#2437), so the backlog is the whole truth and is read
 * again whenever the caller hears the lobby ping. `base` is the API the
 * thread lives under: `/api/channels/{id}`.
 */
interface BacklogMessage extends ChatLine {
	id: string;
	reactions?: Record<string, number>;
	mine?: string[];
}

/** What a thread opens on; the rest of the log is a tap away. */
const PAGE = 100;
/** Room for lines that came since the last read, so none falls off the top. */
const NEWS = 50;
/** How long a failed read waits before it is asked again. */
export const RETRY_MS = 5_000;

export function createChatThread(base: string) {
	let messages = $state.raw<ChatLine[]>([]);
	let announcement = $state.raw<Announcement | null>(null);
	const reactions = createReactions((id, cheer) =>
		api<ChatReactionCount>(`${base}/chat/reactions`, {
			method: 'POST',
			json: { messageId: id, emoji: cheer },
		}),
	);
	// Where you had read up to when this thread opened — the "N new" line
	// sits above the first message past it, and stays put while you read.
	let readAt = $state<number | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let trying = $state(false);
	let retry: ReturnType<typeof setTimeout> | undefined;
	let closed = false;
	const order = readOrder();
	let everything = false;
	let hasEarlier = $state(false);
	/** The oldest line shown: older ones come in when asked for, never alone. */
	let since = -Infinity;
	/** The newest line the server knows this rider has read. */
	let markedId: string | undefined;

	/** My write stands; a read asked before it must be asked anew. */
	const wrote = () => {
		if (order.wrote()) void load();
	};

	/** A line as it stood, when nothing in it changed: its row stays as it is. */
	const settle = (fresh: ChatLine[]) => {
		const had = new Map(messages.map((m) => [m.id, m]));
		return fresh.map((line) => {
			const was = had.get(line.id);
			return was && JSON.stringify(was) === JSON.stringify(line) ? was : line;
		});
	};

	async function load() {
		const mine = order.begin();
		const whole = everything;
		const limit = whole
			? MaxChannelLines
			: Math.min(MaxChannelLines, Math.max(PAGE, messages.length + NEWS));
		const res = await api<{
			messages: BacklogMessage[];
			readAt: number;
			announcement?: Announcement;
		}>(`${base}/chat?limit=${limit}`);
		if (closed || !order.lands(mine)) return;
		loading = false;
		clearTimeout(retry);
		if (!res.ok) {
			error = res.error.message;
			trying = !isFinal(res.error.error);
			if (trying) retry = setTimeout(() => void load(), RETRY_MS);
			return;
		}
		error = null;
		trying = false;
		if (readAt === null) {
			readAt = res.data.readAt ?? 0;
			if (res.data.messages.length >= limit)
				since = res.data.messages[0]?.at ?? since;
		}
		if (whole) since = -Infinity;
		const shown = res.data.messages.filter((m) => m.at >= since);
		reactions.learn(
			Object.fromEntries(
				shown.flatMap((m) => (m.reactions ? [[m.id, m.reactions]] : [])),
			),
			Object.fromEntries(shown.map((m) => [m.id, m.mine])),
		);
		messages = settle(
			shown.map(({ reactions: _r, mine: _m, ...line }) => line),
		);
		announcement = res.data.announcement ?? null;
		hasEarlier = since > -Infinity;
		markRead();
	}

	// Reading is what clears the badge — only when you could actually have
	// read it: a thread left open in a hidden tab keeps its count.
	function markRead() {
		// Up to the newest line on screen, not "now" (#2755): one that landed
		// after this load stays unread until a load shows it.
		const upTo = messages.at(-1)?.id;
		if (document.hidden || !upTo || upTo === markedId) return;
		markedId = upTo;
		void api(`${base}/read`, { method: 'POST', json: { upTo } }).then((res) => {
			// The sidebar's count comes off the lobby's list: ask for it again,
			// or a "1" sits on the thread you are reading until the next ping.
			if (res.ok) presence.reload();
			else if (markedId === upTo) markedId = undefined;
		});
	}

	// Nobody reads a hidden tab, so nothing is read for it; coming back does.
	const onVisible = () => {
		if (!document.hidden) void load();
	};
	const onOnline = () => void load();

	return {
		get messages() {
			return messages;
		},
		get announcement() {
			return announcement;
		},
		get reactions() {
			return reactions.counts;
		},
		get myReacts() {
			return reactions.mine;
		},
		get readAt() {
			return readAt;
		},
		get loading() {
			return loading;
		},
		get error() {
			return error;
		},
		/** The last read failed and is being asked again by itself. */
		get trying() {
			return trying;
		},
		/** Lines older than the ones shown are still in the log. */
		get hasEarlier() {
			return hasEarlier;
		},
		/** Show the whole log, not only its newest page. */
		earlier() {
			everything = true;
			void load();
		},
		start() {
			void load();
			document.addEventListener('visibilitychange', onVisible);
			window.addEventListener('online', onOnline);
		},
		/** Read the backlog again — on the lobby ping, and after a write. */
		reload() {
			if (!document.hidden) void load();
		},
		/** Try again after a failed load — the retry button's whole job. */
		retry() {
			loading = true;
			void load();
		},
		/** Returns the refusal, or null once the line is in the thread. */
		async send({ text, image, expiresIn }: Draft): Promise<string | null> {
			let imageId: string | undefined;
			if (image) {
				const up = await uploadImage(`${base}/chat/images`, image);
				if (!up.ok) return up.error.message;
				imageId = up.data.id;
			}
			const res = await api<ChatLine>(`${base}/chat`, {
				method: 'POST',
				json: { text, imageId, expiresIn },
			});
			if (!res.ok) return res.error.message;
			// Straight into the log: the lobby ping brings it too, a beat
			// later, and the sender should not wait to see their own words.
			if (!messages.some((m) => m.id === res.data.id))
				messages = [...messages, res.data];
			wrote();
			return null;
		},
		/** Rewrite one of my lines (#865). */
		async edit(id: string, text: string): Promise<string | null> {
			const res = await api<ChatEdit>(`${base}/chat/${id}`, {
				method: 'PATCH',
				json: { text },
			});
			if (!res.ok) return res.error.message;
			messages = messages.map((m) =>
				m.id === id
					? { ...m, text: res.data.text, editedAt: res.data.editedAt }
					: m,
			);
			wrote();
			return null;
		},
		/** Take a line out for good (#2417). */
		async remove(id: string): Promise<string | null> {
			const res = await api(`${base}/chat/${id}`, { method: 'DELETE' });
			if (!res.ok) return res.error.message;
			messages = messages.filter((m) => m.id !== id);
			wrote();
			return null;
		},
		/** Toggle my reaction — at once; the answer corrects the count. */
		async react(id: string, cheer: string): Promise<string | null> {
			const refused = await reactions.toggle(id, cheer);
			if (!refused) wrote();
			return refused;
		},
		close() {
			closed = true;
			clearTimeout(retry);
			document.removeEventListener('visibilitychange', onVisible);
			window.removeEventListener('online', onOnline);
		},
	};
}

export type ChatThread = ReturnType<typeof createChatThread>;
