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

export function createChatThread(base: string) {
	let messages = $state<ChatLine[]>([]);
	let announcement = $state<Announcement | null>(null);
	let reactions = $state<Record<string, Record<string, number>>>({});
	let myReacts = $state<Record<string, boolean>>({});
	// Where you had read up to when this thread opened — the "N new" line
	// sits above the first message past it, and stays put while you read.
	let readAt = $state<number | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let closed = false;
	// Reads overlap on a busy lobby; only the newest may land, or an older
	// answer would put back a line that has since been deleted.
	let issued = 0;
	let landed = 0;
	let limit = PAGE;
	let hasEarlier = $state(false);

	/**
	 * A read still out when one of my writes lands was asked before it, and
	 * would take my line out again until the next ping: ask anew.
	 */
	const outdateReads = () => {
		if (landed !== issued) void load();
	};

	async function load() {
		const mine = ++issued;
		const asked = limit;
		const res = await api<{
			messages: BacklogMessage[];
			readAt: number;
			announcement?: Announcement;
		}>(`${base}/chat?limit=${asked}`);
		if (closed || mine !== issued) return;
		landed = mine;
		loading = false;
		if (!res.ok) {
			error = res.error.message;
			return;
		}
		error = null;
		const first = readAt === null;
		if (first) readAt = res.data.readAt ?? 0;
		const had = new Set(messages.map((m) => m.id));
		const fresh = res.data.messages.some((m) => !had.has(m.id));
		const counts: Record<string, Record<string, number>> = {};
		const pressed: Record<string, boolean> = {};
		for (const m of res.data.messages) {
			if (m.reactions) counts[m.id] = m.reactions;
			for (const cheer of m.mine ?? []) pressed[`${m.id}:${cheer}`] = true;
		}
		messages = res.data.messages.map(
			({ reactions: _r, mine: _m, ...line }) => line,
		);
		reactions = counts;
		myReacts = pressed;
		announcement = res.data.announcement ?? null;
		hasEarlier = asked < MaxChannelLines && messages.length >= asked;
		// Reading is what clears the badge — only when you could actually
		// have read it: a thread left open in a hidden tab keeps its count.
		if ((first || fresh) && !document.hidden) void markRead();
	}

	async function markRead() {
		// Up to the newest line on screen, not "now" (#2755): one that landed
		// after this load stays unread until a load shows it.
		const res = await api(`${base}/read`, {
			method: 'POST',
			json: { upTo: messages.at(-1)?.id },
		});
		// The sidebar's count comes off the lobby's list: ask for it again,
		// or a "1" sits on the thread you are reading until the next ping.
		if (res.ok) presence.reload();
	}

	const onVisible = () => {
		if (!document.hidden && messages.length > 0) void markRead();
	};

	return {
		get messages() {
			return messages;
		},
		get announcement() {
			return announcement;
		},
		get reactions() {
			return reactions;
		},
		get myReacts() {
			return myReacts;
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
		/** Lines older than the ones shown are still in the log. */
		get hasEarlier() {
			return hasEarlier;
		},
		/** Show the whole log, not only its newest page. */
		earlier() {
			limit = MaxChannelLines;
			void load();
		},
		start() {
			void load();
			document.addEventListener('visibilitychange', onVisible);
		},
		/** Read the backlog again — on the lobby ping, and after a write. */
		reload() {
			void load();
		},
		/** Try again after a failed load — the retry button's whole job. */
		retry() {
			loading = true;
			void load();
		},
		/** Returns the refusal, or null once the line is in the thread. */
		async send(
			text: string,
			image?: Blob,
			expiresIn?: number,
		): Promise<string | null> {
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
			outdateReads();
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
			outdateReads();
			return null;
		},
		/** Take a line out for good (#2417). */
		async remove(id: string): Promise<string | null> {
			const res = await api(`${base}/chat/${id}`, { method: 'DELETE' });
			if (!res.ok) return res.error.message;
			messages = messages.filter((m) => m.id !== id);
			outdateReads();
			return null;
		},
		/** Toggle my reaction — optimistic; the answer corrects the count. */
		async react(id: string, cheer: string): Promise<string | null> {
			const key = `${id}:${cheer}`;
			const was = !!myReacts[key];
			myReacts = { ...myReacts, [key]: !was };
			const res = await api<ChatReactionCount>(`${base}/chat/reactions`, {
				method: 'POST',
				json: { messageId: id, emoji: cheer },
			});
			if (!res.ok) {
				myReacts = { ...myReacts, [key]: was };
				return res.error.message;
			}
			reactions = {
				...reactions,
				[id]: { ...reactions[id], [cheer]: res.data.count },
			};
			myReacts = { ...myReacts, [key]: res.data.added };
			outdateReads();
			return null;
		},
		close() {
			closed = true;
			document.removeEventListener('visibilitychange', onVisible);
		},
	};
}

export type ChatThread = ReturnType<typeof createChatThread>;
