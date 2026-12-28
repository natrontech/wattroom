import { account } from '#lib/account.svelte.ts';
import { api } from '#lib/api.ts';
import { uploadImage } from '#lib/chat/upload.ts';
import { dmHeads } from '#lib/dm/heads.svelte.ts';
import {
	MaxChannelLines,
	type ChatEdit,
	type ChatReactionCount,
} from '#lib/protocol.ts';
import type { Draft } from '#lib/messages/desk.svelte.ts';
import { isFinal, readOrder } from '#lib/messages/reads.ts';
import { createReactions } from '#lib/messages/reacting.svelte.ts';
import {
	messageTimeline,
	type TimelineMessage,
} from '#lib/messages/timeline.ts';
import { sendPoke } from '#lib/poke.ts';

/**
 * A DM thread's data (#672, reactions in #777) — the same reactive-store
 * shape as a channel's thread (chat-thread.svelte.ts), read on the lobby ping
 * both riders get for every write (#2937) and polled behind it, with a post
 * going over HTTP and a merge-by-id on every page so the millisecond-truncated
 * `after` boundary can't duplicate a line. Where the reader had read up to
 * arrives with the first page and is moved by `POST .../read` — the reader's
 * own cursor, on every device they use and never on the peer's (ADR-0012
 * amended, #2711).
 *
 * Reactions ride separately from the incremental `after` fetch: the server
 * returns the pair's FULL current reaction map on every poll (not scoped to
 * the messages that poll happened to bring back), because a reaction on a
 * message already loaded here would otherwise never surface — `after`
 * excludes it from `messages` on every later page.
 */
export const POLL_MS = 5_000;

/** What a thread opens on; the rest of the log is a tap away. */
const PAGE = 200;

interface DmLine {
	id: string;
	mine: boolean;
	text: string;
	imageId?: string;
	at: number;
	editedAt?: number;
	deletedAt?: number;
	/** When a temporary line runs out (#2644). */
	expiresAt?: number;
	/** A poke (#2721); `text` is what came with it. */
	poke?: boolean;
}

export function createDmThread(peerId: string, peerName: () => string) {
	// Oldest first, and only written when a line changed: every write redraws
	// the thread, and most polls bring nothing.
	let raw = $state.raw<DmLine[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let trying = $state(false);
	// Taken from the first page, before this open marks the thread read —
	// the "N new" line marks what's new since the LAST time you had it open,
	// and must not creep down the list while you are reading it.
	let readAt = $state<number | null>(null);
	const reactions = createReactions((id, cheer) =>
		api<ChatReactionCount>(`/api/dms/${peerId}/reactions`, {
			method: 'POST',
			json: { messageId: id, emoji: cheer },
		}),
	);
	const order = readOrder();
	let timer: ReturnType<typeof setInterval> | null = null;
	let closed = false;
	// The newest line the server knows this rider has read.
	let markedId: string | undefined;
	let limit = PAGE;
	let hasEarlier = $state(false);
	// The newest line a READ brought. Not the newest on screen: that may be
	// mine, sent a second after a line of theirs nobody has read in yet, and
	// asking past it would lose theirs for good.
	let readTo = 0;

	const timeline = $derived(
		messageTimeline(
			raw.map((m): TimelineMessage => ({
				id: m.id,
				from: m.mine ? 'You' : peerName(),
				fromId: m.mine ? account.me?.id : peerId,
				text: m.text,
				imageId: m.imageId,
				at: m.at,
				editedAt: m.editedAt,
				deletedAt: m.deletedAt,
				expiresAt: m.expiresAt,
				poke: m.poke
					? m.mine
						? `poked ${peerName()}`
						: 'poked you'
					: undefined,
			})),
		),
	);

	/** Lines not here yet, in their place by time. */
	function add(lines: DmLine[]) {
		const seen = new Set(raw.map((m) => m.id));
		const fresh = lines.filter((m) => !seen.has(m.id));
		if (fresh.length) raw = [...raw, ...fresh].sort((a, b) => a.at - b.at);
	}
	const change = (id: string, to: Partial<DmLine>) =>
		(raw = raw.map((m) => (m.id === id ? { ...m, ...to } : m)));
	const takeBack = (m: DmLine): DmLine => ({
		...m,
		text: '',
		imageId: undefined,
		deletedAt: m.at,
	});

	/** Reads out when my write stood say what was before it. */
	const wrote = () => {
		order.wrote();
		void load(from());
	};

	/**
	 * Where the next read starts: after the newest line read, or from the start
	 * while the earlier lines somebody asked for have not come in, so a poll
	 * makes good for a read that failed.
	 */
	const from = () => (hasEarlier && limit === MaxChannelLines ? 0 : readTo);

	async function load(after: number) {
		const mine = order.begin();
		const asked = limit;
		const res = await api<{
			messages: DmLine[];
			reactions?: Record<string, Record<string, number>>;
			myReacts?: Record<string, string[]>;
			edits?: Record<string, ChatEdit>;
			deleted?: string[];
			readAt?: number;
		}>(`/api/dms/${peerId}?limit=${asked}${after ? `&after=${after}` : ''}`);
		if (closed) return;
		// An answer overtaken by a newer one, or asked before a write of mine
		// stood: its lines are still lines, its reactions are old.
		const newest = order.lands(mine);
		if (!res.ok) {
			if (!newest) return;
			loading = false;
			error = res.error.message;
			trying = !isFinal(res.error.error);
			return;
		}
		loading = false;
		error = null;
		trying = false;
		if (readAt === null) readAt = res.data.readAt ?? 0;
		// `after` is millisecond-truncated, so the boundary message can come
		// back — merge by id, never blind-append. A whole page's older lines go
		// above what is here, and a line of mine that landed while this read
		// was out stays.
		add(res.data.messages);
		readTo = Math.max(readTo, res.data.messages.at(-1)?.at ?? 0);
		if (!after)
			hasEarlier = asked < MaxChannelLines && res.data.messages.length >= asked;
		// Reactions cover the WHOLE pair, not just this page's messages
		// (server-side note in dms.go's handleThread) — replaced wholesale
		// on every poll, so a reaction on an already-loaded message still
		// surfaces even though `after` kept it out of `messages` here.
		if (newest)
			reactions.learn(res.data.reactions ?? {}, res.data.myReacts ?? {});
		// Edits cover the WHOLE pair for a second reason on top of the one
		// reactions have (#865): rewriting a line leaves its created_at
		// alone, so `after` can never bring the new text back with the
		// messages. Applied over whatever is loaded, on every poll. Tombstones
		// (#2418) the same way: a line the reader is looking at goes to
		// "Message deleted" on the next poll.
		const { edits = {}, deleted = [] } = res.data;
		const gone = new Set(deleted);
		const stale = (m: DmLine) =>
			gone.has(m.id)
				? !m.deletedAt
				: (edits[m.id]?.editedAt ?? 0) > (m.editedAt ?? 0);
		if (raw.some(stale))
			raw = raw.map((m) => {
				if (!stale(m)) return m;
				if (gone.has(m.id)) return takeBack(m);
				const { text, editedAt } = edits[m.id];
				return { ...m, text, editedAt };
			});
		// Read only when you could actually have seen it — a thread left open
		// in a hidden tab must keep the badge (audit #219), and loses it on
		// the first poll after you are back, with nothing new in it.
		if (raw.length > 0 && raw.at(-1)?.id !== markedId && !document.hidden)
			void markRead();
	}

	async function markRead() {
		// Up to the newest line on screen, not "now" (#2750): one that landed
		// after this fetch stays unread until a poll shows it.
		const upTo = raw.at(-1)?.id;
		const before = markedId;
		markedId = upTo;
		const res = await api(`/api/dms/${peerId}/read`, {
			method: 'POST',
			json: { upTo },
		});
		// The badge comes off the heads: ask for them again, or a dot sits on
		// the thread you are reading until the next poll.
		if (res.ok) dmHeads.refresh();
		else if (markedId === upTo) markedId = before;
	}

	// Nobody reads a hidden tab, so nothing is polled for it: the lobby ping
	// still moves the badges, and coming back reads at once.
	const onBack = () => {
		if (!document.hidden) void load(from());
	};

	return {
		/**
		 * Take back a line this rider sent (#2418). Sender only — there is no
		 * owner of a conversation. The poll carries the tombstone to the other
		 * side; here it stands at once.
		 */
		async remove(id: string): Promise<string | null> {
			const res = await api(`/api/dms/${peerId}/messages/${id}`, {
				method: 'DELETE',
			});
			if (!res.ok) return res.error.message;
			raw = raw.map((m) => (m.id === id ? takeBack(m) : m));
			return null;
		},
		canRemove: (message: { id?: string; fromId?: string }) =>
			message.fromId === account.me?.id,
		get timeline() {
			return timeline;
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
		get reactions() {
			return reactions.counts;
		},
		get myReacts() {
			return reactions.mine;
		},
		start() {
			void load(0);
			timer = setInterval(onBack, POLL_MS);
			document.addEventListener('visibilitychange', onBack);
			window.addEventListener('online', onBack);
		},
		/** Read what is new — on the lobby ping every write in here raises. */
		reload: onBack,
		/** Lines older than the ones shown are still in the log. */
		get hasEarlier() {
			return hasEarlier;
		},
		/** Show the whole log, not only its newest page. */
		earlier() {
			limit = MaxChannelLines;
			void load(0);
		},
		/** Try again after a failed load — the retry button's whole job. */
		retry() {
			loading = true;
			void load(0);
		},
		/** Returns the refusal, or null once the line is in the thread. */
		async send({
			text,
			image,
			expiresIn,
			poke,
		}: Draft): Promise<string | null> {
			// A poke (#2721), with words or without.
			if (poke) {
				const refusal = await sendPoke(peerId, text);
				if (!refusal) await load(from());
				return refusal;
			}
			let imageId: string | undefined;
			if (image) {
				const up = await uploadImage(`/api/dms/${peerId}/images`, image);
				if (!up.ok) return up.error.message;
				imageId = up.data.id;
			}
			const res = await api<{ id: string; at?: number; expiresAt?: number }>(
				`/api/dms/${peerId}`,
				{ method: 'POST', json: { text, imageId, expiresIn } },
			);
			if (!res.ok) return res.error.message;
			// The answer says enough to stand in the thread without another read.
			const { id, at, expiresAt } = res.data;
			if (at) add([{ id, mine: true, text, imageId, at, expiresAt }]);
			wrote();
			return null;
		},
		/** Rewrite one of my messages (#865); the peer sees it on their poll. */
		async edit(id: string, text: string): Promise<string | null> {
			const res = await api<ChatEdit>(`/api/dms/${peerId}/messages/${id}`, {
				method: 'PATCH',
				json: { text },
			});
			if (!res.ok) return res.error.message;
			change(id, { text: res.data.text, editedAt: res.data.editedAt });
			return null;
		},
		/** Toggle my reaction — at once; the answer corrects the count. */
		async react(id: string, cheer: string): Promise<string | null> {
			const refused = await reactions.toggle(id, cheer);
			if (!refused) order.wrote();
			return refused;
		},
		close() {
			closed = true;
			if (timer) clearInterval(timer);
			document.removeEventListener('visibilitychange', onBack);
			window.removeEventListener('online', onBack);
		},
	};
}
