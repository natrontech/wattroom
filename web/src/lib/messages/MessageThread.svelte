<script lang="ts">
	// The thread body shared by every chat surface (#672): the timeline, the four
	// states (errors.md), the composer. A text channel's own header (its name,
	// the way back to the crew) and a DM's (where they are) stay with the caller
	// — what differs surface to surface is what a line IS and what you can do to
	// it, not how the log scrolls or the box sends.
	import { goto } from '$app/navigation';
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import Copy from '@lucide/svelte/icons/copy';
	import Megaphone from '@lucide/svelte/icons/megaphone';
	import Pencil from '@lucide/svelte/icons/pencil';
	import RotateCw from '@lucide/svelte/icons/rotate-cw';
	import SmilePlus from '@lucide/svelte/icons/smile-plus';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { untrack, type Snippet } from 'svelte';
	import { account } from '#lib/account.svelte.ts';
	import { stickToBottom } from '#lib/chat/stick-to-bottom.ts';
	import { repeatedLinks } from '#lib/chat/unfurl.ts';
	import Banner from '#lib/components/Banner.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { confirm } from '#lib/confirm.svelte.ts';
	import type { MenuEntry } from '#lib/context-menu.svelte.ts';
	import { copyText } from '#lib/copy.ts';
	import EmojiPicker from '#lib/emoji/EmojiPicker.svelte';
	import { formatDay, sameDay } from '#lib/format.ts';
	import Composer from '#lib/messages/Composer.svelte';
	import { deskOf, type Outgoing } from '#lib/messages/desk.svelte.ts';
	import { mentionsMe } from '#lib/messages/mention.ts';
	import MessageLine from '#lib/messages/MessageLine.svelte';
	import type {
		ThreadMessage,
		ThreadSource,
	} from '#lib/messages/thread-types.ts';
	import { arrivedSince, type TimelineEntry } from '#lib/messages/timeline.ts';
	import { people } from '#lib/people.svelte.ts';
	import { personMenu } from '#lib/person-menu.ts';
	import { toasts } from '#lib/toast.svelte.ts';

	let {
		source,
		imageSrc,
		composerPlaceholder,
		composerLock = null,
		composerPoke,
		editHint,
		mentionNames = [],
		emptyState,
	}: {
		source: ThreadSource;
		/** Builds a message's image URL — the channel and DM endpoints differ. */
		imageSrc: (imageId: string) => string;
		composerPlaceholder: string;
		/** Why nothing can be sent here, when nothing can — it stands in the box's place. */
		composerLock?: string | null;
		/** A DM's send-as-a-poke toggle (#2721); a text channel has none. */
		composerPoke?: { on: boolean; toggle: () => void };
		/**
		 * Who sees an edit land — a channel, or the one person a DM has
		 * (#1819).
		 */
		editHint: string;
		/** People `@` can complete to beyond whoever has spoken (#1766). */
		mentionNames?: string[];
		emptyState: Snippet;
	} = $props();

	// What this rider wrote here and the server does not have yet. The page
	// keys the thread, so it is this one's for as long as this stands.
	const desk = untrack(() => deskOf(source.key));
	desk.via((draft) => source.send(draft));

	// A temporary line (#2644) leaves at its time by this reader's own clock:
	// the server stops serving it then, but a DM's poll never says "gone".
	// The clock ticks at the next expiry, or each minute for the countdowns.
	let now = $state(Date.now());
	$effect(() => {
		void now;
		const soonest = Math.min(
			...source.timeline.map((e) => e.message.expiresAt ?? Infinity),
		);
		if (soonest === Infinity) return;
		const wait = Math.min(Math.max(soonest - Date.now(), 0) + 50, 60_000);
		const tick = setTimeout(() => (now = Date.now()), wait);
		return () => clearTimeout(tick);
	});
	const timeline = $derived(
		source.timeline.filter(
			(e) => !e.message.expiresAt || e.message.expiresAt > now,
		),
	);
	const me = $derived(account.me?.id);

	// What is on its way stands under what is there, as the line it will be.
	type Row = TimelineEntry & { outgoing?: Outgoing };
	const rows = $derived<Row[]>([
		...timeline,
		...desk.outgoing.map((outgoing) => ({
			key: outgoing.key,
			at: outgoing.at,
			outgoing,
			message: {
				from: source.myName,
				fromId: me,
				text: outgoing.text,
				at: outgoing.at,
				poke: outgoing.poke ? 'Poke' : undefined,
			},
		})),
	]);

	// Who `@` completes to: the caller's people first (the crew's people),
	// then whoever has spoken here; never yourself.
	const names = $derived.by(() => {
		const spoke = timeline.map(
			(e) => people.face(e.message.fromId)?.name ?? e.message.from,
		);
		const all = new Set([...mentionNames, ...spoke]);
		all.delete(account.me?.displayName ?? '');
		all.delete('');
		return [...all];
	});

	// The "N new" line: above the first message from someone else since the
	// thread's readAt. A source with no readAt (never opened before, or the
	// notion doesn't apply) simply never draws one.
	const fresh = $derived(
		timeline.filter(
			({ message: m }) =>
				source.readAt !== null && m.fromId !== me && m.at > source.readAt,
		),
	);
	// A link said again draws no second card (#3734).
	const carded = new Map<string, string>();
	const repeats = $derived(
		repeatedLinks(
			timeline.map((e) => ({ key: e.key, text: e.message.text })),
			location.origin,
			carded,
		),
	);

	// Consecutive lines from one rider read as one turn — the header repeats
	// only after a gap, like every messenger.
	const GROUP_GAP_MS = 5 * 60_000;
	const sameTurn = (prev: ThreadMessage, line: ThreadMessage) =>
		(prev.fromId ?? prev.from) === (line.fromId ?? line.from) &&
		line.at - prev.at < GROUP_GAP_MS;

	// The line whose reaction is being picked, and what the picker sits beside.
	let reactingTo = $state<{ id: string; at: HTMLElement } | null>(null);
	const openPicker = (id: string, at: HTMLElement | null | undefined) => {
		reactingTo = at && reactingTo?.id !== id ? { id, at } : null;
	};

	// Editing a sent line (#865): the sender's own, text only, one at a time —
	// LineEditor keeps the draft and goes when this moves on.
	let editingId = $state<string | null>(null);

	const canEdit = (message: ThreadMessage) =>
		!!source.edit &&
		!!message.id &&
		message.fromId === me &&
		!!message.text &&
		!message.deletedAt;

	const canDelete = (message: ThreadMessage) =>
		!!source.remove &&
		!!message.id &&
		!message.deletedAt &&
		!!source.canRemove?.(message);
	async function removeLine(id: string, mine: boolean, from: string) {
		const yes = await confirm({
			title: mine ? 'Delete your message?' : `Delete ${from}'s message?`,
			body: mine
				? 'It goes for everyone, and it cannot be brought back.'
				: `It goes for everyone, including ${from}, and it cannot be brought back.`,
			action: 'Delete',
		});
		if (!yes) return;
		const refused = await source.remove?.(id);
		if (refused) toasts.push(refused, { tone: 'error' });
	}

	async function react(id: string, cheer: string) {
		reactingTo = null;
		const refused = await source.react?.(id, cheer);
		if (refused) toasts.push(refused, { tone: 'error' });
	}

	// The log's own scroll state, told by stickToBottom (#1765), and what
	// landed behind a reader who scrolled back — counted from the lines the
	// log held when they left (#2703). The way down is there whether anything
	// landed or not: your own line does not move you either (#1767).
	let log = $state<HTMLElement | null>(null);
	let pinned = $state(true);
	let seen = $state.raw<ReadonlySet<string>>(new Set());
	const missed = $derived(pinned ? 0 : arrivedSince(timeline, seen, me));
	$effect(() => {
		const node = log;
		if (!node) return;
		const on = (event: Event) => {
			const next = (event as CustomEvent<{ pinned: boolean }>).detail.pinned;
			if (pinned && !next) seen = new Set(timeline.map((entry) => entry.key));
			pinned = next;
		};
		node.addEventListener('wattroom-follow', on);
		return () => node.removeEventListener('wattroom-follow', on);
	});

	// Earlier lines go in above the reader, whose place stickToBottom keeps.
	// They are not "new" either, so they join what the reader has seen.
	let askedFrom = $state<string | null>(null);
	function showEarlier() {
		askedFrom = timeline[0]?.key ?? null;
		source.earlier?.();
	}
	$effect(() => {
		if (!askedFrom) return;
		const added = timeline.findIndex((entry) => entry.key === askedFrom);
		if (added === 0 && source.earlier) return;
		const older = timeline.slice(0, Math.max(added, 0));
		seen = new Set([...untrack(() => seen), ...older.map((e) => e.key)]);
		askedFrom = null;
	});

	// A picture dropped anywhere on the thread goes into the box.
	let dropping = $state(false);
	const holdsFile = (e: DragEvent) =>
		!composerLock && !!e.dataTransfer?.types.includes('Files');

	function messageMenu(message: ThreadMessage): MenuEntry[] {
		const { id, fromId } = message;
		const you = fromId === me;
		// Nothing is left to do to a deleted line (#2418) — no edit, no copy,
		// no react, and no second delete. The person behind it still has a
		// menu, which is the one thing the row still is.
		if (message.deletedAt)
			return fromId ? personMenu(fromId, goto, { you }) : [];
		const items: MenuEntry[] = [];
		if (id && source.react)
			items.push({
				label: 'React',
				icon: SmilePlus,
				// From a menu there is no button to sit beside: the line itself.
				onSelect: () =>
					openPicker(
						id,
						log?.querySelector<HTMLElement>(`[data-line="${id}"]`),
					),
			});
		if (id && canEdit(message))
			items.push({
				label: 'Edit',
				icon: Pencil,
				onSelect: () => (editingId = id),
			});
		if (message.text)
			items.push({
				label: 'Copy',
				icon: Copy,
				onSelect: () => void copyText(message.text, 'Message copied.'),
			});
		// The coach's mark (#2408). Here rather than in a composer of its own:
		// the sentence is already written, and a second box to type it into
		// would duplicate the log, the read tracking and the retention.
		if (source.announce && id && message.text)
			items.push({
				label: 'Announce this',
				icon: Megaphone,
				onSelect: () => source.announce?.(id),
			});
		// Then the person (#1765, #666): profile, message, friend — and the
		// crew's ban, on the surface where you actually meet the griefer.
		if (fromId) {
			const person = personMenu(fromId, goto, {
				you,
				ban: source.banOf?.(fromId, message.from),
			});
			if (person.length) items.push('separator', ...person);
		}
		// Destructive, so last and after a separator (ux.md). It asks before
		// it acts: a hard delete cannot be undone, which is errors.md's own
		// test for when a confirm beats an undo toast (#1493).
		if (id && canDelete(message))
			items.push('separator', {
				label: 'Delete',
				icon: Trash2,
				danger: true,
				onSelect: () => void removeLine(id, you, message.from),
			});
		return items[0] === 'separator' ? items.slice(1) : items;
	}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	class="@container relative flex min-h-0 flex-1 flex-col"
	ondragover={(e) => {
		if (!holdsFile(e)) return;
		e.preventDefault();
		dropping = true;
	}}
	ondragleave={(e) => {
		if (!e.currentTarget.contains(e.relatedTarget as Node | null))
			dropping = false;
	}}
	ondrop={(e) => {
		dropping = false;
		if (holdsFile(e)) desk.picture.drop(e);
	}}
>
	<div class="relative flex min-h-0 flex-1 flex-col">
		<!-- `mt-auto` on the list, not `justify-end` on the box (#291): spare
		     space goes above the oldest line, so overflow spills off the END
		     edge. The column is `min-h-full`, not `h-full` (#2686): a
		     fixed-height column let a long log overflow it, and the box's bottom
		     padding stayed under the column instead of under the last line. -->
		<div
			bind:this={log}
			{@attach stickToBottom}
			data-testid="thread-log"
			role="log"
			aria-label="messages"
			class="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-4 pt-4 pb-2 sm:px-5"
		>
			<div class="flex min-h-full flex-col">
				<div class="mt-auto">
					{#if source.loading && timeline.length === 0}
						<Skeleton rows={4} class="mb-4 h-10" />
					{:else if source.error && timeline.length === 0}
						<Banner tone="error">
							{source.error}
							{#snippet action()}
								<button
									onclick={() => source.retry()}
									class="btn btn-secondary btn-xs"
								>
									<RotateCw size={12} /> Retry
								</button>
							{/snippet}
						</Banner>
					{:else if rows.length === 0}
						{@render emptyState()}
					{/if}
					{#if source.earlier}
						{@const waiting = askedFrom !== null && !source.error}
						<div class="flex justify-center pb-2">
							<button
								onclick={showEarlier}
								disabled={waiting}
								class="btn btn-ghost btn-xs"
							>
								<ArrowUp size={12} />
								{waiting ? 'Loading…' : 'Earlier messages'}
							</button>
						</div>
					{/if}
					{#each rows as { key, message, outgoing }, i (key)}
						{@const prev = rows[i - 1]?.message}
						{@const id = message.id}
						{@const startsNew = key === fresh[0]?.key}
						{@const startsDay = !prev || !sameDay(prev.at, message.at)}
						{#if startsDay}
							<!-- Which day a line is from (#2642): the stamp says only the
							     clock, and a log reaches back days. -->
							<p
								class="text-muted pt-5 pb-1 text-center text-xs"
								role="separator"
							>
								{formatDay(message.at)}
							</p>
						{/if}
						{#if startsNew}
							<div class="flex items-center gap-3 pt-3" role="separator">
								<span class="bg-neon/50 h-px flex-1"></span>
								<span class="text-xs font-medium">
									{fresh.length}{source.earlier && i === 0 ? '+' : ''} new
								</span>
							</div>
						{/if}
						<MessageLine
							{key}
							{message}
							grouped={!startsNew &&
								!startsDay &&
								!!prev &&
								sameTurn(prev, message)}
							mention={mentionsMe(message.text, account.me?.displayName)}
							{now}
							{imageSrc}
							linkCard={!repeats.has(key)}
							menu={() => (outgoing ? [] : messageMenu(message))}
							counts={id ? source.reactions?.[id] : undefined}
							mine={source.myReacts}
							{outgoing}
							picking={!!id && reactingTo?.id === id}
							editing={!!id && editingId === id}
							{editHint}
							onReact={id && source.react
								? (cheer) => void react(id, cheer)
								: undefined}
							onPick={id && source.react
								? (at) => openPicker(id, at)
								: undefined}
							onEdit={id && canEdit(message)
								? () => (editingId = id)
								: undefined}
							onSave={async (text) =>
								(id && (await source.edit?.(id, text))) || null}
							onEdited={() => (editingId = null)}
							onAgain={() => desk.again(key)}
							onDrop={() => desk.drop(key)}
						/>
					{/each}
				</div>
			</div>
		</div>
		{#if !pinned}
			<!-- Over the log, not under it: coming and going, it moves no line. -->
			<button
				onclick={() => log?.dispatchEvent(new Event('wattroom-pin'))}
				class="bg-surface-raised border-frame hover:text-ink absolute bottom-2 left-1/2 inline-flex min-h-8 -translate-x-1/2 items-center gap-1.5 rounded-full border px-3 text-xs font-medium shadow-lg shadow-black/20 pointer-coarse:min-h-11 pointer-coarse:px-4 {missed
					? ''
					: 'text-muted'}"
			>
				<ArrowDown size={14} />
				{missed
					? `${missed} new ${missed === 1 ? 'message' : 'messages'}`
					: 'Newest'}
			</button>
		{/if}
	</div>
	<Composer
		{desk}
		crewId={source.crewId}
		{names}
		placeholder={composerPlaceholder}
		lock={composerLock}
		poke={composerPoke}
		note={source.error && timeline.length > 0
			? `${source.error}${source.trying ? ' Trying again…' : ''}`
			: null}
	/>
	{#if dropping}
		<div
			class="bg-surface/90 border-neon/60 pointer-events-none absolute inset-2 z-20 grid place-items-center rounded-lg border text-sm font-medium"
		>
			Drop the picture here
		</div>
	{/if}
</div>

{#if reactingTo}
	{@const id = reactingTo.id}
	<EmojiPicker
		anchor={reactingTo.at}
		quick={account.cheers}
		crewId={source.crewId}
		onPick={(key) => void react(id, key)}
		onClose={() => (reactingTo = null)}
	/>
{/if}
