<script lang="ts">
	import { page } from '$app/state';
	import { withBack } from '#lib/back-link.ts';
	import { goto } from '$app/navigation';
	import type { Snippet } from 'svelte';
	import { levelFromXp } from '#lib/level.ts';
	import Copy from '@lucide/svelte/icons/copy';
	import MessageCircle from '@lucide/svelte/icons/message-circle';
	import Radio from '@lucide/svelte/icons/radio';
	import UserX from '@lucide/svelte/icons/user-x';
	import { api } from '#lib/api.ts';
	import { statusOf } from '#lib/status.ts';
	import { crewLive } from '#lib/nav/crew-live.svelte.ts';
	import Avatar from '#lib/components/Avatar.svelte';
	import { hoverCard } from '#lib/rider-card/rider-card.svelte.ts';
	import StatusMark from '#lib/status-line/StatusMark.svelte';
	import Banner from '#lib/components/Banner.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import {
		contextMenu,
		MENU_HINT,
		type MenuEntry,
	} from '#lib/context-menu.svelte.ts';
	import { dm } from '#lib/dm/dm.svelte.ts';
	import { dmHeads } from '#lib/dm/heads.svelte.ts';
	import {
		acceptRequest,
		dismissRequest,
		removeFriend,
		withdrawRequest,
	} from '#lib/friends/actions.ts';
	import {
		friendPlace,
		friends,
		type Friend,
	} from '#lib/friends/friends.svelte.ts';
	import { copyText } from '#lib/copy.ts';
	import { FriendCodeLen } from '#lib/protocol.ts';
	import { UNREAD_DOT } from '#lib/messages/unread-marks.ts';
	import { personMenu } from '#lib/person-menu.ts';
	import { toasts } from '#lib/toast.svelte.ts';
	import { placePath } from '#lib/whereabouts.ts';

	// The page a rider link is opened from, as its way back.
	const backTo = $derived(page.url.pathname + page.url.search);

	// The list, my code and its load error live in the store (#876): the app
	// refreshes it off the presence ping and announces what arrives in it,
	// whether or not this panel is on screen.
	const list = $derived(friends.list);
	const error = $derived(friends.error);
	let codeInput = $state('');
	let codeError = $state<string | null>(null);

	async function addByCode(event: SubmitEvent) {
		event.preventDefault();
		const res = await api('/api/friends', {
			method: 'POST',
			json: { code: codeInput },
		});
		if (!res.ok) {
			codeError = res.error.message;
			return;
		}
		codeError = null;
		codeInput = '';
		await friends.reload();
	}

	// The acts themselves live beside the store (#2172): the rider page
	// offers the same person the same answers, and a refusal reads the same
	// wherever it was started from — a toast, which is what the result of a
	// background action is (errors.md). It used to be a red line above the
	// code box at the top of the page, nowhere near the row that refused,
	// and it stayed there until the next act succeeded (#2182).
	async function run(act: Promise<string | null>) {
		const message = await act;
		if (message) toasts.push(message, { tone: 'error' });
	}

	// Same person, same menu (person-menu.ts), plus the two actions this row
	// alone offers: walking into their voice channel and the way out of
	// whatever standing they are in (#663, #2172) — which is not always
	// "Remove friend": a row that offered that for a request nobody had
	// accepted named an act that does not exist. "Add friend" is left out by
	// the menu itself now that it is told the standing — this row used to
	// filter it out by label, and the sidebar's row, one column away, did not
	// (#2169).
	function friendMenu(friend: Friend): MenuEntry[] {
		const entries: MenuEntry[] = personMenu(friend.id, goto, {
			friendship: friend.status,
		});
		entries.push('separator');
		const channel = friend.channel;
		if (channel)
			entries.push({
				label: 'Walk in',
				icon: Radio,
				onSelect: () => goto(placePath(channel)),
			});
		entries.push({ ...exit(friend), icon: UserX, danger: true });
		return entries;
	}

	/** The way out of a standing, and what it is called there. */
	function exit(friend: Friend): { label: string; onSelect: () => void } {
		if (friend.status === 'pending_in')
			return {
				label: 'Dismiss the request',
				onSelect: () => void run(dismissRequest(friend)),
			};
		if (friend.status === 'pending_out')
			return {
				label: 'Withdraw the request',
				onSelect: () => void run(withdrawRequest(friend)),
			};
		return {
			label: 'Remove friend',
			onSelect: () => void run(removeFriend(friend)),
		};
	}

	const accepted = $derived(
		(list ?? []).filter((f) => f.status === 'accepted'),
	);
	// The two halves of "pending" mean opposite things and only one is
	// actionable (#1010): someone waiting on YOU goes first and loud, you
	// waiting on THEM goes last and quiet.
	const incoming = $derived(
		(list ?? []).filter((f) => f.status === 'pending_in'),
	);
	const outgoing = $derived(
		(list ?? []).filter((f) => f.status === 'pending_out'),
	);
</script>

<section class="mt-6">
	{#if list === null}
		{#if error}
			<!-- The list never arrived: the way back, not a red line over
			     "Loading…" for good (errors.md; audit 2026-09-09). -->
			<div class="mt-3">
				<Banner tone="error">
					{error}
					{#snippet action()}
						<button
							onclick={() => void friends.reload()}
							class="btn-link link-standalone text-xs pointer-coarse:min-h-11"
						>
							Retry
						</button>
					{/snippet}
				</Banner>
			</div>
		{:else}
			<!-- errors.md: never blank while a fetch is in flight. -->
			<p class="text-muted mt-3 text-xs" aria-busy="true">Loading friends…</p>
		{/if}
	{:else}
		{#if error}
			<p class="text-danger mt-3 text-xs">{error}</p>
		{/if}
		<!-- Formation is code-only (ADR-0012 amendment): no user listing
		     exists — so this IS the way a friend is added, and it sat under the
		     whole list (#1017). A rider who came here to add someone scrolled
		     past everyone they already know to reach it, and on an empty list
		     it was the only control on the page and still last. -->
		<div class="mt-3 flex flex-wrap items-center gap-x-6 gap-y-3">
			{#if friends.code}
				<!-- Padded to clear the 24 px floor without moving the row: a
				     label and a code beside the icon, so it is a text button,
				     not the kit's square one (#2170). -->
				<button
					onclick={() => void copyText(friends.code, 'Friend code copied.')}
					class="text-muted hover:text-ink -my-1 flex items-center gap-2 py-1 text-xs pointer-coarse:min-h-11"
					title="copy your friend code"
				>
					Your code
					<span class="font-display text-ink text-sm font-bold tracking-widest">
						{friends.code}
					</span>
					<Copy size={13} />
				</button>
			{/if}
			<form onsubmit={addByCode} class="flex items-center gap-2">
				<input
					bind:value={codeInput}
					oninput={() => (codeError = null)}
					class="input w-36 uppercase placeholder:normal-case"
					placeholder="Friend code"
					maxlength={FriendCodeLen}
					aria-label="add a friend by code"
					aria-invalid={codeError ? 'true' : undefined}
					aria-describedby={codeError ? 'friend-code-error' : undefined}
				/>
				<button class="btn btn-secondary" disabled={!codeInput.trim()}>
					Add
				</button>
			</form>
		</div>
		{#if codeError}
			<p id="friend-code-error" role="alert" class="text-danger mt-2 text-xs">
				{codeError}
			</p>
		{/if}

		{#if list.length === 0}
			<!-- Nobody yet: teach the formation rule (ADR-0012 amendment). -->
			<div class="mt-6">
				<EmptyState>
					No friends yet. Send your code to someone you ride with, or enter
					theirs above.
					{#snippet cta()}
						<button
							onclick={() => void copyText(friends.code, 'Friend code copied.')}
							disabled={!friends.code}
							class="btn btn-primary"
						>
							<Copy size={14} /> Copy your code
						</button>
					{/snippet}
				</EmptyState>
			</div>
		{:else}
			{#if incoming.length > 0}
				<!-- Above the lists, because it is the only part of this page
				     that is waiting on you. Only the add-by-code row is higher
				     (#1017), and that is the thing a rider arrives here to
				     use — it is not a list of people to read past. -->
				<div class="eyebrow mt-6 px-1 pb-2">wants to be friends</div>
				<div class="panel panel-flush">
					{#each incoming as friend (friend.id)}
						{@render friendRow(friend, incomingActions)}
					{/each}
				</div>
			{/if}
			{#if accepted.length + outgoing.length > 0}
				{#if incoming.length > 0}
					<div class="eyebrow mt-6 px-1 pb-2">your friends</div>
				{/if}
				<div class="panel panel-flush" class:mt-6={incoming.length === 0}>
					{#each accepted as friend (friend.id)}
						{@render friendRow(friend, friendActions)}
					{/each}
					{#each outgoing as friend (friend.id)}
						{@render friendRow(friend, outgoingActions)}
					{/each}
				</div>
			{/if}
		{/if}
	{/if}
</section>

<!-- One row, whatever the standing (#2172): a face, the way to their page and
     the menu every person carries, then the answers this standing allows.
     A request used to be a bare name with two buttons and no menu, and an ask
     of yours plain text with no link at all — three shapes for one person,
     and the panel sent you to a page that could only say yes. -->
{#snippet friendRow(friend: Friend, actions: Snippet<[Friend]>)}
	<div
		class="border-muted/10 flex items-center gap-3 border-b px-4 py-3 last:border-b-0"
		title={MENU_HINT}
		{@attach contextMenu(() => friendMenu(friend))}
	>
		<!-- Slack's green dot (#251), now the avatar's own (#807): online =
		     app open (the lobby socket), with the voice channel named only to
		     a viewer who may enter it. statusOf answers `null` for anyone it
		     cannot vouch for, so a request carries a face and no claim about
		     where they are. -->
		<Avatar
			name={friend.name}
			avatarUrl={friend.avatarUrl}
			xp={friend.totalXp}
			status={statusOf(crewLive.crews, friend.id, friends.list)}
			ring="var(--color-surface-raised)"
			size={30}
		/>
		<!-- Phone and tablet: the place goes under the name. Beside it, the
		     two shared what the buttons left, and the name was two letters. -->
		<span
			class="flex min-w-0 flex-1 flex-col lg:flex-row lg:items-center lg:gap-3"
		>
			<span
				class="flex min-w-0 items-center gap-1.5 text-sm font-medium lg:flex-1"
			>
				<!-- Their page (ADR-0024): shared rides, medals, the month —
				     and, for a request, who is asking before you answer. -->
				<!-- docs/SPEC.md allows 60 characters, and three controls hold
				     the other end of the row: the name gives way (#2182). -->
				<a
					href={withBack(`/u/${friend.id}`, backTo)}
					class="truncate hover:underline"
					{@attach hoverCard(() => friend.id)}
				>
					{friend.name}
				</a>
				<StatusMark line={friend.statusLine} size={13} />
				<!-- Lifetime level is friend-visible identity (#253); watts are
				     not (ADR-0012). The avatar's badge says it where room is short. -->
				<span
					class="text-muted-dim hidden shrink-0 text-[10px] font-normal lg:inline"
				>
					lv {levelFromXp(friend.totalXp ?? 0)}
				</span>
			</span>
			<span class="text-muted min-w-0 truncate text-xs">
				{#if friend.status === 'pending_out'}
					asked — waiting on them
				{:else}
					<!-- One sentence, one place (ADR-0012, #1743, #2516): the crew
					     and voice channel for a viewer who may enter it, "riding
					     elsewhere" for everyone else. -->
					{friendPlace(friend)}
				{/if}
			</span>
		</span>
		<span class="flex shrink-0 items-center gap-1 lg:gap-3">
			{@render actions(friend)}
		</span>
	</div>
{/snippet}

{#snippet incomingActions(friend: Friend)}
	<button
		onclick={() => void run(acceptRequest(friend))}
		class="btn btn-primary btn-xs"
	>
		Accept
	</button>
	<button
		onclick={() => void run(dismissRequest(friend))}
		class="btn btn-ghost btn-xs"
	>
		Dismiss
	</button>
{/snippet}

{#snippet outgoingActions(friend: Friend)}
	<button
		onclick={() => void run(withdrawRequest(friend))}
		class="btn btn-ghost btn-xs"
	>
		Withdraw
	</button>
{/snippet}

{#snippet friendActions(friend: Friend)}
	<!-- The kit's icon button (#2170): the one control that starts a DM from
	     this page was a 15 px link, under ux.md's 24 px floor. -->
	<a
		href="/messages/dm/{friend.id}"
		onclick={() => dm.show(friend.id, friend.name)}
		class="icon-btn icon-btn-sm text-muted hover:text-ink relative pointer-coarse:h-11 pointer-coarse:w-11"
		title="message {friend.name}"
		aria-label="message {friend.name}"
	>
		<MessageCircle size={15} />
		{#if dmHeads.unread(friend.id)}
			<span
				class="{UNREAD_DOT} absolute -top-0.5 -right-0.5 pointer-coarse:top-1.5 pointer-coarse:right-1.5"
			></span>
		{/if}
	</a>
	{#if friend.channel}
		<!-- btn-accent is what walking in wears everywhere else. -->
		<a href={placePath(friend.channel)} class="btn btn-accent btn-xs">
			Walk in
		</a>
	{/if}
	<button
		onclick={() => void run(removeFriend(friend))}
		class="btn btn-ghost btn-xs text-danger"
	>
		Remove
	</button>
{/snippet}
