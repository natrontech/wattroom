<script lang="ts">
	// The thread body shared by every chat surface (#672): the timeline, the four
	// states (errors.md), the composer. A text channel's own header (its name,
	// the way back to the crew) and a DM's (where they are) stay with the caller
	// — what differs surface to surface is what a line IS and what you can do to
	// it, not how the log scrolls or the box sends.
	import { page } from '$app/state';
	import { withBack } from '#lib/back-link.ts';
	import Copy from '@lucide/svelte/icons/copy';
	import Megaphone from '@lucide/svelte/icons/megaphone';
	import Pencil from '@lucide/svelte/icons/pencil';
	import RotateCw from '@lucide/svelte/icons/rotate-cw';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import SmilePlus from '@lucide/svelte/icons/smile-plus';
	import { untrack, type Snippet } from 'svelte';
	import Avatar from '#lib/components/Avatar.svelte';
	import { people } from '#lib/people.svelte.ts';
	import { hoverCard } from '#lib/rider-card/rider-card.svelte.ts';
	import StatusMark from '#lib/status-line/StatusMark.svelte';
	import { friends } from '#lib/friends/friends.svelte.ts';
	import { statusOf } from '#lib/status.ts';
	import { crewLive } from '#lib/nav/crew-live.svelte.ts';
	import Banner from '#lib/components/Banner.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import Composer from '#lib/messages/Composer.svelte';
	import LineActions from '#lib/messages/LineActions.svelte';
	import LineBody from '#lib/messages/LineBody.svelte';
	import LineEditor from '#lib/messages/LineEditor.svelte';
	import Reactions from '#lib/chat/Reactions.svelte';
	import EmojiPicker from '#lib/emoji/EmojiPicker.svelte';
	import { stickToBottom } from '#lib/chat/stick-to-bottom.ts';
	import { repeatedLinks } from '#lib/chat/unfurl.ts';
	import { account } from '#lib/account.svelte.ts';
	import { goto } from '$app/navigation';
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import { personMenu } from '#lib/person-menu.ts';
	import {
		contextMenu,
		MENU_HINT,
		type MenuEntry,
	} from '#lib/context-menu.svelte.ts';
	import { formatDay, formatStamp, formatTime, sameDay } from '#lib/format.ts';
	import { mentionsMe } from '#lib/messages/mention.ts';
	import type {
		ThreadMessage,
		ThreadSource,
	} from '#lib/messages/thread-types.ts';
	import { arrivedSince } from '#lib/messages/timeline.ts';
	import { confirm } from '#lib/confirm.svelte.ts';
	import { copyText } from '#lib/copy.ts';
	import { toasts } from '#lib/toast.svelte.ts';

	// The page a rider link is opened from, as its way back.
	const backTo = $derived(page.url.pathname + page.url.search);

	let {
		source,
		imageSrc,
		composerPlaceholder,
		composerHint,
		composerLock = null,
		composerPoke,
		editHint = 'Escape cancels · the channel sees the change',
		lineGapMs = 1000,
		mentionNames = [],
		emptyState,
	}: {
		source: ThreadSource;
		/** Builds a message's image URL — the channel and DM endpoints differ. */
		imageSrc: (imageId: string) => string;
		composerPlaceholder: string;
		composerHint?: string;
		/** Why nothing can be sent here, when nothing can — the box says so. */
		composerLock?: string | null;
		/** A DM's send-as-a-poke toggle (#2721); a text channel has none. */
		composerPoke?: { on: boolean; toggle: () => void };
		/**
		 * Who sees an edit land — a channel, or the one person a DM has
		 * (#1819).
		 */
		editHint?: string;
		/** The composer's own gap between lines: the hub's second, or none. */
		lineGapMs?: number;
		/** People `@` can complete to beyond whoever has spoken (#1766). */
		mentionNames?: string[];
		emptyState: Snippet;
	} = $props();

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
	// Who `@` completes to: the caller's people first (the crew's people),
	// then whoever has spoken here; never yourself.
	const names = $derived.by(() => {
		const seen = new Set<string>([account.me?.displayName ?? '']);
		const out: string[] = [];
		const spoke = timeline.map(
			(e) => people.face(e.message.fromId)?.name ?? e.message.from,
		);
		for (const name of [...mentionNames, ...spoke]) {
			if (!name || seen.has(name)) continue;
			seen.add(name);
			out.push(name);
		}
		return out;
	});
	const me = $derived(account.me?.id);

	// The "N new" line: above the first message from someone else since the
	// thread's readAt. A source with no readAt (never opened before, or the
	// notion doesn't apply) simply never draws one.
	const isNew = (m: { fromId?: string; at: number }) =>
		source.readAt !== null && m.fromId !== me && m.at > source.readAt;
	const messages = $derived(timeline.map((e) => e.message));
	// A link said again draws no second card (#3734).
	const repeats = $derived(
		repeatedLinks(
			timeline.map((e) => ({ key: e.key, text: e.message.text })),
			location.origin,
		),
	);
	const newCount = $derived(messages.filter(isNew).length);
	const firstNewId = $derived(messages.find(isNew)?.id);

	// Consecutive lines from one rider read as one turn — the header repeats
	// only after a gap, like every messenger.
	const GROUP_GAP_MS = 5 * 60_000;

	// The line whose reaction is being picked, and what the picker sits beside.
	let reactingTo = $state<{ id: string; at: HTMLElement } | null>(null);
	const openPicker = (id: string, at: HTMLElement | null | undefined) => {
		reactingTo = at && reactingTo?.id !== id ? { id, at } : null;
	};

	// Editing a sent line (#865): the sender's own, text only, one at a time —
	// LineEditor keeps the draft and goes when this moves on.
	let editingId = $state<string | null>(null);

	const canEdit = (message: ThreadMessage) =>
		!!source.edit && !!message.id && message.fromId === me && !!message.text;

	const startEdit = (message: ThreadMessage) =>
		(editingId = message.id ?? null);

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
	// log held when they left (#2703).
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

	// Earlier lines go in above the reader, who stays on the line they were
	// reading: the browser does not hold a log that sits at its very top. They
	// are not "new" either, so they join what the reader has seen.
	let askedFrom = $state<string | null>(null);
	let fromEnd = 0;
	function showEarlier() {
		askedFrom = timeline[0]?.key ?? null;
		source.earlier?.();
	}
	$effect.pre(() => {
		void timeline;
		if (askedFrom && log) fromEnd = log.scrollHeight - log.scrollTop;
	});
	$effect(() => {
		const from = askedFrom;
		if (!from || !log) return;
		const added = timeline.findIndex((entry) => entry.key === from);
		if (added === 0 && source.earlier) return;
		if (added > 0) {
			log.scrollTop = log.scrollHeight - fromEnd;
			const older = timeline.slice(0, added).map((entry) => entry.key);
			seen = new Set([...untrack(() => seen), ...older]);
		}
		askedFrom = null;
	});

	function messageMenu(message: ThreadMessage): MenuEntry[] {
		const items: MenuEntry[] = [];
		// Nothing is left to do to a deleted line (#2418) — no edit, no copy,
		// no react, and no second delete. The person behind it still has a
		// menu, which is the one thing the row still is.
		if (message.deletedAt)
			return message.fromId
				? personMenu(message.fromId, goto, {
						you: message.fromId === account.me?.id,
					})
				: [];
		// The person first (#1765, #666): profile, message, friend — and the
		// crew's ban, on the surface where you actually meet the griefer.
		const fromId = message.fromId;
		if (fromId) {
			const you = fromId === account.me?.id;
			items.push(
				...personMenu(fromId, goto, {
					you,
					ban: source.banOf?.(fromId, message.from),
				}),
				'separator',
			);
		}
		if (canEdit(message))
			items.push({
				label: 'Edit',
				icon: Pencil,
				onSelect: () => startEdit(message),
			});
		if (message.text)
			items.push({
				label: 'Copy',
				icon: Copy,
				onSelect: () => void copyText(message.text, 'Message copied.'),
			});
		if (message.id && source.react) {
			const id = message.id;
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
		}
		// The coach's mark (#2408). Here rather than in a composer of its own:
		// the sentence is already written, and a second box to type it into
		// would duplicate the log, the read tracking and the retention.
		if (source.announce && message.id && message.text) {
			const id = message.id;
			items.push({
				label: 'Announce this',
				icon: Megaphone,
				onSelect: () => source.announce?.(id),
			});
		}
		// Destructive, so last and after a separator (ux.md). It asks before
		// it acts: a hard delete cannot be undone, which is errors.md's own
		// test for when a confirm beats an undo toast (#1493).
		if (canDelete(message) && message.id) {
			const id = message.id;
			const mine = message.fromId === account.me?.id;
			items.push('separator', {
				label: 'Delete',
				icon: Trash2,
				danger: true,
				onSelect: () => void removeLine(id, mine, message.from),
			});
		}
		return items;
	}
</script>

<!-- `mt-auto` on the list, not `justify-end` on the box (#291): spare space
     goes above the oldest line, so overflow spills off the END edge. The
     column is `min-h-full`, not `h-full` (#2686): a fixed-height column let a
     long log overflow it, and the box's bottom padding stayed under the
     column instead of under the last line. -->
<div
	bind:this={log}
	{@attach stickToBottom}
	data-testid="thread-log"
	role="log"
	aria-label="messages"
	class="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-5 py-4"
>
	<div class="flex min-h-full flex-col">
		<div class="mt-auto space-y-2">
			{#if source.loading}
				<Skeleton rows={4} class="mb-3 h-9" />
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
			{:else if timeline.length === 0}
				{@render emptyState()}
			{:else}
				{#if source.earlier}
					{@const waiting = askedFrom !== null && !source.error}
					<div class="flex justify-center pb-2">
						<button
							onclick={showEarlier}
							disabled={waiting}
							class="btn btn-secondary btn-xs"
						>
							<ArrowUp size={12} />
							{waiting ? 'Loading…' : 'Earlier messages'}
						</button>
					</div>
				{/if}
				{#each timeline as entry, i (entry.key)}
					{@const message = entry.message}
					{@const prev = timeline[i - 1]}
					{@const startsNew = !!message.id && message.id === firstNewId}
					{@const startsDay = !prev || !sameDay(prev.at, message.at)}
					{@const grouped =
						!startsNew &&
						!startsDay &&
						prev?.message.from === message.from &&
						message.at - prev.at < GROUP_GAP_MS}
					{@const mention = mentionsMe(message.text, account.me?.displayName)}
					{#if startsDay}
						<!-- Which day a line is from (#2642): the stamp says only the
						     clock, and a log reaches back days. -->
						<div class="flex items-center gap-3 py-1" role="separator">
							<span class="bg-ink/10 h-px flex-1"></span>
							<span class="text-muted-dim text-[11px] font-medium">
								{formatDay(message.at)}
							</span>
							<span class="bg-ink/10 h-px flex-1"></span>
						</div>
					{/if}
					{#if startsNew}
						<div class="flex items-center gap-3 py-1" role="separator">
							<span class="bg-neon/60 h-px flex-1"></span>
							<span class="eyebrow">
								{newCount}{source.earlier && i === 0 ? '+' : ''} new
							</span>
							<span class="bg-neon/60 h-px flex-1"></span>
						</div>
					{/if}
					<div
						data-testid="thread-message"
						data-line={message.id}
						class="group flex gap-2.5 {grouped ? '-mt-1' : ''}"
						title={MENU_HINT}
						{@attach contextMenu(() => messageMenu(message))}
					>
						<span class="w-7 shrink-0">
							{#if !grouped}
								<!-- The person, not their initial (#807): the face a voice
								     channel's column shows, the level ring the profile shows,
								     and where they are right now. -->
								{@const face = people.face(message.fromId)}
								<!-- The face is the way to the person (#1765). -->
								<svelte:element
									this={message.fromId ? 'a' : 'span'}
									href={message.fromId
										? withBack(`/u/${message.fromId}`, backTo)
										: undefined}
									class="block rounded-full"
									{@attach hoverCard(() => message.fromId)}
								>
									<Avatar
										name={face?.name ?? message.from}
										avatarUrl={face?.avatarUrl}
										xp={face?.totalXp}
										status={statusOf(
											crewLive.crews,
											message.fromId ?? '',
											friends.list,
										)}
										size={28}
									/>
								</svelte:element>
							{/if}
						</span>
						<span class="min-w-0 flex-1">
							{#if !grouped}
								<span class="flex items-baseline gap-2">
									<span
										class="min-w-0 truncate text-sm font-medium"
										{@attach hoverCard(() => message.fromId)}
									>
										{message.from}
									</span>
									<StatusMark
										line={people.face(message.fromId)?.statusLine}
										size={13}
									/>
									<time
										datetime={new Date(message.at).toISOString()}
										title={formatStamp(message.at)}
										class="text-muted-dim num shrink-0 text-[10px]"
									>
										{formatTime(message.at)}
									</time>
								</span>
							{/if}
							{#if message.id && editingId === message.id}
								{@const id = message.id}
								<LineEditor
									original={message.text}
									hint={editHint}
									save={async (text) => (await source.edit?.(id, text)) ?? null}
									onDone={() => (editingId = null)}
								/>
							{:else}
								<LineBody
									{message}
									{mention}
									{now}
									{imageSrc}
									menu={() => messageMenu(message)}
									linkCard={!repeats.has(entry.key)}
								/>
							{/if}
							{#if message.id && source.reactions}
								{@const id = message.id}
								<Reactions
									{id}
									counts={source.reactions[id]}
									myReacts={source.myReacts}
									onReact={(cheer) => void react(id, cheer)}
								/>
							{/if}
						</span>
						{#if !message.deletedAt}
							{@const id = message.id}
							<LineActions
								text={message.text}
								onEdit={canEdit(message) && editingId !== id
									? () => startEdit(message)
									: undefined}
								onReact={id && source.react
									? (at) => openPicker(id, at)
									: undefined}
								onDelete={canDelete(message) && id
									? () =>
											void removeLine(id, message.fromId === me, message.from)
									: undefined}
								menu={() => messageMenu(message)}
							/>
						{/if}
					</div>
				{/each}
			{/if}
		</div>
	</div>
</div>

{#if !pinned && missed > 0}
	<!-- Lines landed behind a reader who scrolled back (#1765): the way down. -->
	<div class="px-5 pb-1">
		<button
			onclick={() => log?.dispatchEvent(new Event('wattroom-pin'))}
			class="btn btn-secondary btn-xs"
		>
			<ArrowDown size={12} />
			{missed} new {missed === 1 ? 'message' : 'messages'}
		</button>
	</div>
{/if}
<!-- Your own send does NOT pin the log: #291's rule (a reader scrolled back
     is never yanked, e2e/chat.spec.ts asserts it on the sender's own line)
     stands until the own-send case is decided (#1767). The "new messages"
     button above is the way down. -->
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
<Composer
	send={source.send}
	crewId={source.crewId}
	{lineGapMs}
	{names}
	placeholder={composerPlaceholder}
	hint={composerHint}
	lock={composerLock}
	poke={composerPoke}
	error={timeline.length > 0 ? source.error : null}
/>
