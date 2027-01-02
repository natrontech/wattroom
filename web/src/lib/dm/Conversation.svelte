<script lang="ts">
	// A conversation with one friend: who they are, whether you can write to
	// them, and their thread. The page keys it on the peer, so everything in
	// here is about one person from the first line to the last.
	//
	// The body (timeline, states, composer, reactions, the "N new" divider)
	// is MessageThread.svelte, shared with a text channel's (#672).
	import { withBack } from '#lib/back-link.ts';
	import { onDestroy, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import Avatar from '#lib/components/Avatar.svelte';
	import { createDmThread } from '#lib/dm/thread.svelte.ts';
	import { dm } from '#lib/dm/dm.svelte.ts';
	import { dmHeads } from '#lib/dm/heads.svelte.ts';
	import MessageThread from '#lib/messages/MessageThread.svelte';
	import type { ThreadSource } from '#lib/messages/thread-types.ts';
	import { people } from '#lib/people.svelte.ts';
	import StatusMark from '#lib/status-line/StatusMark.svelte';
	import { friendPlace, friends } from '#lib/friends/friends.svelte.ts';
	import { presence } from '#lib/presence.svelte.ts';
	import { fetchRider, type Rider } from '#lib/rider.ts';
	import { pingFollower } from '#lib/stale.ts';
	import { statusOf } from '#lib/status.ts';
	import { placePath } from '#lib/whereabouts.ts';
	import { crewLive } from '#lib/nav/crew-live.svelte.ts';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import BellRing from '@lucide/svelte/icons/bell-ring';
	import Radio from '@lucide/svelte/icons/radio';
	import { toasts } from '#lib/toast.svelte.ts';

	let { peerId }: { peerId: string } = $props();

	// The page a rider link is opened from, as its way back.
	const backTo = $derived(page.url.pathname + page.url.search);

	const head = $derived(dmHeads.heads.find((h) => h.peerId === peerId));
	// A conversation reached by its link — a notification, a pasted URL, a
	// reload — has no head yet and nobody told dm.show the name, so the page
	// read "them" until the first line. Their page knows who they are.
	let fetchedName = $state<string | null>(null);
	// Messages are for accepted friends (dms.go). The friends list every
	// page holds is the first word on where it stands (#1814: the head used
	// to short-circuit the lookup, so an ex-friend's box stayed open and Send
	// answered 403); the rider's page is the cold-load fallback, and a page
	// that will not open (nothing shared) is a stranger. Null while unknown —
	// the box stays open rather than flickering shut.
	let fetched = $state<Rider['friend'] | 'stranger' | null>(null);
	const listed = $derived(
		friends.list?.find((f) => f.id === peerId)?.status ?? null,
	);
	// The list's word, else the page's; null while neither has answered, so
	// the box opens once and never flickers shut — a list that has not seen
	// a friendship made a minute ago is not a reason to disable the input
	// under the focus the composer just took.
	const friendship = $derived<Rider['friend'] | 'stranger' | null>(
		listed ?? fetched,
	);
	// The reason the box is shut, in the words of where the ask stands: a
	// request already sent is not "add them", it is "wait for them".
	const lock = $derived.by(() => {
		// A thread with lines and no friendship is a friendship that ended
		// (ADR-0012: the channel closes with it): what was said stays, the
		// box is shut, and the copy must not read as "you share nothing".
		if (history && (friendship === 'none' || friendship === 'stranger'))
			return `You and ${peerName} are no longer friends. What was said stays.`;
		switch (friendship) {
			case 'pending_out':
				return `You can write once ${peerName} accepts your friend request.`;
			case 'pending_in':
				return `${peerName} asked to be friends. Accept on Friends to write.`;
			case 'none':
				return `Add ${peerName} as a friend from their page to write.`;
			case 'stranger':
				return 'Messages are between friends, and you share no crew with them yet.';
			default:
				return null;
		}
	});
	// dm.show below is called with whatever this page knows, which on a cold
	// load is "them" — so that placeholder is never a known name.
	const knownName = $derived(
		head?.peerName ??
			(dm.open?.id === peerId && dm.open.name !== 'them'
				? dm.open.name
				: undefined),
	);
	const peerName = $derived(knownName ?? fetchedName ?? 'them');
	// What every feed knows of them: a friend you have not written to yet has no
	// head, and still has a picture and a level.
	const face = $derived(people.face(peerId));
	let asked = false;
	$effect(() => {
		// Nothing left to learn: the list says friend and the head says name.
		if (asked || (knownName && listed === 'accepted')) return;
		asked = true;
		const id = peerId;
		void fetchRider(id).then((res) => {
			if (!res.ok) {
				if (res.error.error === 'not_found') fetched = 'stranger';
				return;
			}
			fetched = res.data.friend;
			fetchedName = res.data.displayName;
			people.learn([
				{
					id,
					name: res.data.displayName,
					avatarUrl: res.data.avatarUrl,
					totalXp: res.data.totalXp,
					statusLine: res.data.statusLine,
				},
			]);
		});
	});
	// Where they are, if anywhere — the one thing the old drawer could never
	// say. Messages are between friends (dms.go), so the friends list is what
	// answers it, within the gate: the voice channel only when you may enter
	// it (#2516).
	const peer = $derived(friends.list?.find((f) => f.id === peerId));
	const where = $derived(peer ? friendPlace(peer) : '');
	const status = $derived(statusOf(crewLive.crews, peerId, friends.list));

	// The name is read live through the getter: it arrives with the heads poll,
	// and the thread must not start over for it (#824).
	const thread = createDmThread(
		untrack(() => peerId),
		() => peerName,
	);
	thread.start();
	onDestroy(() => thread.close());
	// Every write in here raises both riders' lobby ping (#2937).
	const pinged = pingFollower(untrack(() => presence.version));
	$effect(() => {
		if (!pinged(presence.version)) return;
		untrack(() => thread.reload());
	});
	// Lines on screen: what tells an ended friendship from a stranger's.
	const history = $derived(thread.timeline.length > 0);
	// The open thread, so a new line in it blips nowhere (heads.svelte).
	$effect(() => {
		dm.show(
			peerId,
			untrack(() => peerName),
		);
		return () => dm.close();
	});

	// A poke (#2721): the header's one tap, or the box's next line with the
	// bell pressed — which "Poke with a message…" arrives here with, as
	// `?poke` so the menu can link straight to it.
	const poking = $derived(page.url.searchParams.has('poke'));
	function setPoking(on: boolean) {
		const url = new URL(page.url.href);
		if (on) url.searchParams.set('poke', '');
		else url.searchParams.delete('poke');
		void goto(url, { replace: true, reset: false });
	}
	async function poke() {
		const refusal = await thread.send({ text: '', poke: true });
		if (refusal) toasts.push(refusal, { tone: 'error' });
	}

	const source: ThreadSource = $derived({
		key: `dm:${peerId}`,
		myName: 'You',
		timeline: thread.timeline,
		loading: thread.loading,
		error: thread.error,
		trying: thread.trying,
		readAt: thread.readAt,
		reactions: thread.reactions,
		myReacts: thread.myReacts,
		retry: thread.retry,
		earlier: thread.hasEarlier ? thread.earlier : undefined,
		send: thread.send,
		react: thread.react,
		edit: thread.edit,
		// Taking a line back (#2418): the sender's own only — a conversation
		// has no owner, and deleting the other person's words out of their
		// own thread is not a power a DM has.
		remove: thread.remove,
		canRemove: thread.canRemove,
	});
</script>

<svelte:head><title>{peerName} · WattRoom</title></svelte:head>

<!-- The header: who they are, whether they are around, and the one thing
     you want from a friend who is riding — the way in. -->
<header
	class="border-frame flex h-14 shrink-0 items-center gap-3 border-b px-4 sm:px-5"
>
	<a
		href="/messages"
		class="text-muted hover:text-ink -mr-2 -ml-3 grid h-11 w-11 shrink-0 place-items-center rounded md:hidden"
		aria-label="all messages"
	>
		<ChevronLeft size={18} />
	</a>
	<Avatar
		name={peerName}
		avatarUrl={face?.avatarUrl ?? head?.peerAvatarUrl}
		xp={face?.totalXp ?? head?.peerTotalXp}
		{status}
		size={36}
	/>
	<!-- Bounded, so the status truncates (#2846): an unbounded column sized
	     to a 100-character status and pushed the thread sideways on a phone. -->
	<span class="min-w-0 flex-1 overflow-hidden">
		<!-- Their status in words (ADR-0060), from the faces the friends list
		     and the heads poll teach: a friend you have not written to yet
		     has no head, and still has a status. -->
		<span class="flex min-w-0 items-center gap-2 text-sm">
			<a
				href={withBack(`/u/${peerId}`, backTo)}
				class="max-w-full min-w-0 shrink-0 truncate font-semibold hover:underline"
				title="{peerName}'s page"
			>
				{peerName}
			</a>
			<span class="text-muted flex min-w-0 overflow-hidden text-xs">
				<StatusMark line={face?.statusLine} size={13} text />
			</span>
		</span>
		{#if where || status === 'offline'}
			<span class="text-muted block truncate text-xs first-letter:uppercase">
				{where || 'Offline'}
			</span>
		{/if}
	</span>
	<span class="ml-auto flex shrink-0 items-center gap-2">
		{#if !lock}
			<button
				type="button"
				class="btn btn-secondary btn-xs"
				title="Poke {peerName} — they hear it wherever they are"
				onclick={() => void poke()}
			>
				<BellRing size={14} /> <span class="max-sm:sr-only">Poke</span>
			</button>
		{/if}
		{#if peer?.channel}
			<a href={placePath(peer.channel)} class="btn btn-accent btn-xs">
				<Radio size={14} /> Walk in
			</a>
		{/if}
	</span>
</header>

<MessageThread
	{source}
	imageSrc={(imageId) => `/api/dms/images/${imageId}`}
	composerPlaceholder={poking ? 'Add a few words…' : `Message ${peerName}…`}
	composerLock={lock}
	composerPoke={{ on: poking, toggle: () => setPoking(!poking) }}
	editHint="They see the change"
>
	{#snippet emptyState()}
		<div class="mb-4 text-center">
			<Avatar
				name={peerName}
				avatarUrl={face?.avatarUrl ?? head?.peerAvatarUrl}
				xp={face?.totalXp ?? head?.peerTotalXp}
				size={48}
			/>
			<p class="mt-2 font-semibold break-words">{peerName}</p>
			<p class="text-muted mt-1 text-sm">
				Just you two. The last 500 messages are kept.
			</p>
		</div>
	{/snippet}
</MessageThread>
