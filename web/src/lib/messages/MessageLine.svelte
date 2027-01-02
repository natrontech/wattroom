<script lang="ts">
	// One line of a thread: whose it is, what it says, what people made of it
	// and what can be done with it. MessageThread owns the log around it.
	import { page } from '$app/state';
	import { withBack } from '#lib/back-link.ts';
	import Reactions from '#lib/chat/Reactions.svelte';
	import Avatar from '#lib/components/Avatar.svelte';
	import { contextMenu, type MenuEntry } from '#lib/context-menu.svelte.ts';
	import { formatStamp, formatTime } from '#lib/format.ts';
	import { friends } from '#lib/friends/friends.svelte.ts';
	import type { Outgoing } from '#lib/messages/desk.svelte.ts';
	import LineActions from '#lib/messages/LineActions.svelte';
	import LineBody from '#lib/messages/LineBody.svelte';
	import LineEditor from '#lib/messages/LineEditor.svelte';
	import type { ThreadMessage } from '#lib/messages/thread-types.ts';
	import { crewLive } from '#lib/nav/crew-live.svelte.ts';
	import { people } from '#lib/people.svelte.ts';
	import { hoverCard } from '#lib/rider-card/rider-card.svelte.ts';
	import StatusMark from '#lib/status-line/StatusMark.svelte';
	import { statusOf } from '#lib/status.ts';

	let {
		key,
		message,
		grouped,
		mention,
		now,
		imageSrc,
		linkCard,
		menu,
		counts,
		mine,
		outgoing,
		picking = false,
		editing = false,
		editHint,
		onReact,
		onPick,
		onEdit,
		onSave,
		onEdited,
		onAgain,
		onDrop,
	}: {
		key: string;
		message: ThreadMessage;
		/** The line before is the same rider's, moments ago: no face, no name. */
		grouped: boolean;
		/** The line names the reader. */
		mention: boolean;
		/** The thread's clock, for what a temporary line has left. */
		now: number;
		imageSrc: (imageId: string) => string;
		/** False when another line already carded this link (#3734). */
		linkCard: boolean;
		menu: () => MenuEntry[];
		/** reaction key → count, for this message. */
		counts?: Record<string, number>;
		/** "id:key" → I pressed it. */
		mine?: Record<string, boolean>;
		/** Set while the line is on its way, or did not get there. */
		outgoing?: Outgoing;
		/** The reaction picker is open for this line. */
		picking?: boolean;
		editing?: boolean;
		/** Who sees an edit land. */
		editHint: string;
		/** Each is offered only when the thread allows it for this line. */
		onReact?: (cheer: string) => void;
		onPick?: (at: HTMLElement) => void;
		onEdit?: () => void;
		onSave: (text: string) => Promise<string | null>;
		onEdited: () => void;
		/** Send a refused line again. */
		onAgain: () => void;
		/** Give a refused line up. */
		onDrop: () => void;
	} = $props();

	const face = $derived(people.face(message.fromId));
	// The page a rider link is opened from, as its way back.
	const backTo = $derived(page.url.pathname + page.url.search);

	let hovered = $state(false);
	let focused = $state(false);
	const done = $derived(!!message.deletedAt || !!outgoing);
</script>

<!-- Under a finger the words are not selectable: the press opens the line's
     menu, and Copy is in it. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	data-testid="thread-message"
	data-line={key}
	onpointerenter={(e) => (hovered = e.pointerType === 'mouse')}
	onpointerleave={() => (hovered = false)}
	onfocusin={() => (focused = true)}
	onfocusout={() => (focused = false)}
	class="group pointer-fine:hover:bg-ink/3 -mx-2 flex gap-3 rounded-lg px-2 py-0.5 pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none] {grouped
		? ''
		: 'mt-3'} {outgoing && !outgoing.refused ? 'opacity-60' : ''}"
	{@attach contextMenu(menu)}
>
	<span class="w-9 shrink-0">
		{#if grouped}
			<time
				datetime={new Date(message.at).toISOString()}
				title={formatStamp(message.at)}
				class="text-muted block text-center text-xs leading-6 tabular-nums opacity-0 pointer-fine:group-hover:opacity-100"
			>
				{formatTime(message.at)}
			</time>
		{:else}
			<!-- The person, not their initial (#807): the face a voice channel's
			     column shows, the level ring the profile shows, and where they are
			     right now. And the way to them (#1765). -->
			<svelte:element
				this={message.fromId ? 'a' : 'span'}
				href={message.fromId
					? withBack(`/u/${message.fromId}`, backTo)
					: undefined}
				class="mt-0.5 block rounded-full"
				{@attach hoverCard(() => message.fromId)}
			>
				<Avatar
					name={face?.name ?? message.from}
					avatarUrl={face?.avatarUrl}
					xp={face?.totalXp}
					status={statusOf(crewLive.crews, message.fromId ?? '', friends.list)}
					size={36}
				/>
			</svelte:element>
		{/if}
	</span>
	<!-- A line of words never runs the whole width of a wide screen. -->
	<div class="max-w-3xl min-w-0 flex-1">
		{#if !grouped}
			<div class="flex items-baseline gap-2">
				<span
					class="min-w-0 truncate text-sm font-semibold"
					title={message.from}
					{@attach hoverCard(() => message.fromId)}
				>
					{message.from}
				</span>
				<StatusMark line={face?.statusLine} size={13} />
				<time
					datetime={new Date(message.at).toISOString()}
					title={formatStamp(message.at)}
					class="text-muted shrink-0 text-xs tabular-nums"
				>
					{formatTime(message.at)}
				</time>
			</div>
		{/if}
		{#if editing}
			<LineEditor
				original={message.text}
				hint={editHint}
				save={onSave}
				onDone={onEdited}
			/>
		{:else}
			<LineBody
				{message}
				{mention}
				{now}
				{imageSrc}
				{menu}
				{linkCard}
				held={outgoing?.preview}
			/>
		{/if}
		{#if outgoing?.refused}
			<p class="text-muted text-xs leading-5" role="alert">
				<span class="text-danger">Not sent.</span>
				{outgoing.refused}
			</p>
			<p class="flex gap-2 py-1">
				<button
					type="button"
					onclick={onAgain}
					class="btn btn-secondary btn-xs"
				>
					Try again
				</button>
				<button type="button" onclick={onDrop} class="btn btn-ghost btn-xs">
					Delete
				</button>
			</p>
		{:else if message.id && onReact}
			<Reactions id={message.id} {counts} myReacts={mine} {onReact} />
		{/if}
	</div>
	<!-- Kept free on every line, so the words wrap alike before a line is sent
	     and after. A narrow thread has room for "…" alone. -->
	<span
		class="ml-auto flex w-7 shrink-0 items-start justify-end self-start @lg:w-21 pointer-coarse:w-9"
	>
		{#if !done}
			<LineActions
				near={hovered || focused || picking}
				onEdit={editing ? undefined : onEdit}
				onReact={onPick}
				{menu}
			/>
		{/if}
	</span>
</div>
