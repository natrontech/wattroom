<script lang="ts">
	import { page } from '$app/state';
	import { withBack } from '#lib/back-link.ts';
	import { goto } from '$app/navigation';
	import type { Snippet } from 'svelte';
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
	import MoreButton from '#lib/components/MoreButton.svelte';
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

{#if list === null}
	<div class="mt-8">
		{#if error}
			<!-- The list never arrived: the way back, not a red line over
			     "Loading…" for good (errors.md; audit 2026-09-09). -->
			<Banner tone="error">
				{error}
				{#snippet action()}
					<button
						onclick={() => void friends.reload()}
						class="btn-link link-standalone text-sm pointer-coarse:min-h-11"
					>
						Retry
					</button>
				{/snippet}
			</Banner>
		{:else}
			<!-- errors.md: never blank while a fetch is in flight. -->
			<p class="text-muted text-sm" aria-busy="true">Loading friends…</p>
		{/if}
	</div>
{:else}
	{#if error}
		<p class="text-danger mt-4 text-sm">{error}</p>
	{/if}
	<!-- Formation is code-only (ADR-0012 amendment): no user listing exists —
	     so this IS the way a friend is added, and it stands above the list
	     (#1017). Two halves of one trade: your code, and theirs. -->
	<div class="mt-7 grid max-w-2xl gap-x-8 gap-y-5 sm:grid-cols-2">
		{#if friends.code}
			<div>
				<p class="eyebrow">Your code</p>
				<button
					onclick={() => void copyText(friends.code, 'Friend code copied.')}
					class="bg-ink/6 hover:bg-ink/10 mt-1.5 flex h-11 w-full items-center justify-between gap-3 rounded px-3.5 transition-colors"
					title="Copy your friend code"
				>
					<span class="cap-box font-mono text-lg font-semibold tracking-wider">
						{friends.code}
					</span>
					<Copy size={16} class="text-muted shrink-0" />
				</button>
			</div>
		{/if}
		<div>
			<label for="friend-code" class="eyebrow block">Add a friend</label>
			<form onsubmit={addByCode} class="mt-1.5 flex gap-2">
				<input
					id="friend-code"
					bind:value={codeInput}
					oninput={() => (codeError = null)}
					class="input h-11 min-w-0 flex-1 uppercase placeholder:normal-case"
					placeholder="Friend code"
					maxlength={FriendCodeLen}
					autocomplete="off"
					aria-label="add a friend by code"
					aria-invalid={codeError ? 'true' : undefined}
					aria-describedby={codeError ? 'friend-code-error' : undefined}
				/>
				<button class="btn btn-secondary" disabled={!codeInput.trim()}>
					Add
				</button>
			</form>
			{#if codeError}
				<p
					id="friend-code-error"
					role="alert"
					class="text-danger mt-1.5 text-sm"
				>
					{codeError}
				</p>
			{/if}
		</div>
	</div>

	{#if list.length === 0}
		<!-- Nobody yet: teach the formation rule (ADR-0012 amendment). -->
		<div class="mt-8">
			<EmptyState>
				No friends yet. Send your code to someone you ride with.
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
			<!-- Above the lists, because it is the only part of this page that is
			     waiting on you. -->
			<section class="mt-10">
				<h2 class="section-title">Wants to be friends</h2>
				<ul class="mt-2 gap-x-12 xl:grid xl:grid-cols-2">
					{#each incoming as friend (friend.id)}
						{@render friendRow(friend, incomingActions)}
					{/each}
				</ul>
			</section>
		{/if}
		{#if accepted.length + outgoing.length > 0}
			<section class="mt-10">
				<h2 class="section-title">Your friends</h2>
				<ul class="mt-2 gap-x-12 xl:grid xl:grid-cols-2">
					{#each accepted as friend (friend.id)}
						{@render friendRow(friend, friendActions)}
					{/each}
					{#each outgoing as friend (friend.id)}
						{@render friendRow(friend, outgoingActions)}
					{/each}
				</ul>
			</section>
		{/if}
	{/if}
{/if}

<!-- One row, whatever the standing (#2172): a face, the way to their page and
     the menu every person carries, then the answers this standing allows.
     A request used to be a bare name with two buttons and no menu, and an ask
     of yours plain text with no link at all — three shapes for one person,
     and the panel sent you to a page that could only say yes. -->
{#snippet friendRow(friend: Friend, actions: Snippet<[Friend]>)}
	{@const where =
		friend.status === 'pending_out'
			? 'Waiting for their answer'
			: friendPlace(friend)}
	<li
		class="border-frame flex min-h-16 items-center gap-3 border-b py-2.5"
		title={MENU_HINT}
		{@attach contextMenu(() => friendMenu(friend))}
	>
		<!-- Slack's green dot (#251), now the avatar's own (#807): online =
		     app open (the lobby socket), with the voice channel named only to
		     a viewer who may enter it. statusOf answers `null` for anyone it
		     cannot vouch for, so a request carries a face and no claim about
		     where they are. The level is the avatar's too: friend-visible
		     identity (#253), where watts are not (ADR-0012). -->
		<Avatar
			name={friend.name}
			avatarUrl={friend.avatarUrl}
			xp={friend.totalXp}
			status={statusOf(crewLive.crews, friend.id, friends.list)}
			size={40}
		/>
		<span class="min-w-0 flex-1">
			<span class="flex min-w-0 items-center gap-1.5">
				<!-- Their page (ADR-0024): shared rides, medals, the month —
				     and, for a request, who is asking before you answer.
				     docs/SPEC.md allows 60 characters, and the controls hold the
				     other end of the row: the name gives way (#2182). -->
				<a
					href={withBack(`/u/${friend.id}`, backTo)}
					class="truncate font-medium hover:underline"
					{@attach hoverCard(() => friend.id)}
				>
					{friend.name}
				</a>
				<StatusMark line={friend.statusLine} size={14} />
			</span>
			<!-- One sentence, one place (ADR-0012, #1743, #2516): the crew and
			     voice channel for a viewer who may enter it, "riding elsewhere"
			     for everyone else. -->
			{#if where}
				<span
					class="text-muted block truncate text-[13px] first-letter:uppercase"
					title={where}
				>
					{where}
				</span>
			{/if}
		</span>
		<span class="flex shrink-0 items-center gap-1">
			{@render actions(friend)}
		</span>
	</li>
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
	{#if friend.channel}
		<!-- btn-accent is what walking in wears everywhere else. -->
		<a href={placePath(friend.channel)} class="btn btn-accent btn-xs">
			Walk in
		</a>
	{/if}
	<a
		href="/messages/dm/{friend.id}"
		onclick={() => dm.show(friend.id, friend.name)}
		class="icon-btn text-muted hover:text-ink hover:bg-ink/6 relative pointer-coarse:h-11 pointer-coarse:w-11"
		title="message {friend.name}"
		aria-label="message {friend.name}"
	>
		<MessageCircle size={18} />
		{#if dmHeads.unread(friend.id)}
			<span class="{UNREAD_DOT} absolute top-2 right-2"></span>
		{/if}
	</a>
	<!-- Remove friend is in here, with its undo: never the loudest thing in a
	     row of friends. -->
	<MoreButton
		label="More for {friend.name}"
		items={() => friendMenu(friend)}
		class="hover:bg-ink/6 pointer-coarse:h-11 pointer-coarse:w-11"
	/>
{/snippet}
