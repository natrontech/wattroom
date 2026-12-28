<script lang="ts">
	import { withBack } from '#lib/back-link.ts';
	import { untrack } from 'svelte';
	// A conversation, as a place (ADR-0020, #468). The voice channel's
	// connection survives navigation (#191), so reading a DM keeps you in the
	// channel and in voice.
	//
	// The body (timeline, states, composer, reactions, the "N new" divider)
	// is MessageThread.svelte, shared with a text channel's (#672); this page
	// only supplies what is DM-specific: the peer's header and the poll
	// loop in createDmThread.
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
	import { fetchRider, type Rider } from '#lib/rider.ts';
	import { statusOf } from '#lib/status.ts';
	import { placePath } from '#lib/whereabouts.ts';
	import { crewLive } from '#lib/nav/crew-live.svelte.ts';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import BellRing from '@lucide/svelte/icons/bell-ring';
	import Radio from '@lucide/svelte/icons/radio';
	import { toasts } from '#lib/toast.svelte.ts';

	// The page a rider link is opened from, as its way back.
	const backTo = $derived(page.url.pathname + page.url.search);

	const peerId = $derived(page.params.peer ?? '');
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
			return `You and ${peerName} are no longer friends — what was said stays, the box is shut.`;
		switch (friendship) {
			case 'pending_out':
				return `You asked ${peerName} to be friends — messages open once they accept.`;
			case 'pending_in':
				return `${peerName} asked to be friends — accept on Friends and the box opens.`;
			case 'none':
				return `Messages are between friends. Add ${peerName} from their page first.`;
			case 'stranger':
				return 'Messages are between friends, and you share nothing with them yet.';
			default:
				return null;
		}
	});
	// dm.show below is called with whatever this page knows, which on a cold
	// load is "them" — so that placeholder is never a known name.
	const knownName = $derived(
		head?.peerName ??
			(dm.open?.name && dm.open.name !== 'them' ? dm.open.name : undefined),
	);
	const peerName = $derived(knownName ?? fetchedName ?? 'them');
	let asked = '';
	$effect(() => {
		const id = peerId;
		if (asked !== id) {
			fetchedName = null;
			fetched = null;
		}
		// Nothing left to learn: the list says friend and the head says name.
		if (!id || (knownName && listed === 'accepted')) return;
		if (asked === id) return;
		asked = id;
		void fetchRider(id).then((res) => {
			if (!res.ok) {
				if (res.error.error === 'not_found') fetched = 'stranger';
				return;
			}
			if (res.data.id !== id) return;
			fetched = res.data.friend;
			fetchedName = res.data.displayName;
			people.learn([
				{
					id,
					name: res.data.displayName,
					avatarUrl: res.data.avatarUrl,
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

	let thread = $state<ReturnType<typeof createDmThread> | null>(null);
	// Lines on screen: what tells an ended friendship from a stranger's.
	const history = $derived((thread?.timeline.length ?? 0) > 0);
	$effect(() => {
		const id = peerId;
		if (!id) {
			thread = null;
			return;
		}
		const t = createDmThread(id, () => peerName);
		t.start();
		thread = t;
		// The open thread, so a new line in it blips nowhere (heads.svelte).
		// The name is read untracked: it arrives with the heads poll, and
		// tracking it tore the thread down and rebuilt it — readAt and the
		// divider with it (#824). The thread reads it live through the getter
		// above.
		dm.show(
			id,
			untrack(() => peerName),
		);
		return () => {
			t.close();
			dm.close();
			thread = null;
		};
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
		const refusal = await thread?.poke();
		if (refusal) toasts.push(refusal, { tone: 'error' });
	}

	const source: ThreadSource = $derived({
		timeline: thread?.timeline ?? [],
		loading: thread?.loading ?? true,
		error: thread?.error ?? null,
		readAt: thread?.readAt ?? null,
		reactions: thread?.reactions ?? {},
		myReacts: thread?.myReacts ?? {},
		retry: () => thread?.retry(),
		earlier: thread?.hasEarlier ? () => thread?.earlier() : undefined,
		// With the bell pressed, words alone go as a poke; a picture or a
		// timer is a message, and the bell does not change that.
		send: async (text, image, expiresIn) => {
			if (!poking || image || expiresIn)
				return (await thread?.send(text, image, expiresIn)) ?? null;
			const refusal = (await thread?.poke(text)) ?? null;
			if (!refusal) setPoking(false);
			return refusal;
		},
		react: async (id, cheer) => (await thread?.react(id, cheer)) ?? null,
		edit: async (id, text) => (await thread?.edit(id, text)) ?? null,
		// Taking a line back (#2418): the sender's own only — a conversation
		// has no owner, and deleting the other person's words out of their
		// own thread is not a power a DM has.
		remove: async (id) => (await thread?.remove(id)) ?? null,
		canRemove: (message) => thread?.canRemove(message) ?? false,
	});
</script>

<svelte:head><title>{peerName} · WattRoom</title></svelte:head>

<!-- The header: who they are, whether they are around, and the one thing
     you want from a friend who is riding — the way in. -->
<header
	class="border-ink/5 flex h-[3.25rem] shrink-0 items-center gap-3 border-b px-5"
>
	<a
		href="/messages"
		class="text-muted hover:text-ink -mr-1 -ml-4 grid h-11 w-11 shrink-0 place-items-center rounded md:hidden"
		aria-label="all messages"
	>
		<ChevronLeft size={18} />
	</a>
	<Avatar
		name={peerName}
		avatarUrl={head?.peerAvatarUrl}
		xp={head?.peerTotalXp}
		{status}
		size={28}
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
				class="shrink-0 truncate font-medium hover:underline"
				title="{peerName}'s page"
			>
				{peerName}
			</a>
			<span class="text-muted flex min-w-0 overflow-hidden text-xs">
				<StatusMark line={people.face(peerId)?.statusLine} size={13} text />
			</span>
		</span>
		<span class="text-muted block truncate text-[11px]">
			{where || 'not in a voice channel'}
		</span>
	</span>
	<span class="ml-auto flex shrink-0 items-center gap-2">
		{#if !lock}
			<button
				type="button"
				class="btn btn-secondary btn-xs"
				title="Poke {peerName} — they hear it wherever they are"
				onclick={() => void poke()}
			>
				<BellRing size={13} /> Poke
			</button>
		{/if}
		{#if peer?.channel}
			<a href={placePath(peer.channel)} class="btn btn-accent btn-xs">
				<Radio size={13} /> Walk in
			</a>
		{/if}
	</span>
</header>

<!-- Keyed, as a chat channel is: another friend is a new thread, never this
     one's half-written line, picture or timer with their name above it. -->
{#key peerId}
	<MessageThread
		{source}
		imageSrc={(imageId) => `/api/dms/images/${imageId}`}
		composerPlaceholder={poking
			? `Poke ${peerName} — add a message…`
			: `Message ${peerName}…`}
		composerLock={lock}
		composerPoke={{ on: poking, toggle: () => setPoking(!poking) }}
		editHint="Escape cancels · they see the change"
		lineGapMs={0}
	>
		{#snippet emptyState()}
			<div class="mb-4 text-center">
				<Avatar
					name={peerName}
					avatarUrl={head?.peerAvatarUrl}
					xp={head?.peerTotalXp}
					size={48}
				/>
				<p class="font-display mt-2 text-base font-bold">{peerName}</p>
				<p class="text-muted mt-0.5 text-xs">
					Just you two — messages stay between friends, last 500 kept.
				</p>
			</div>
		{/snippet}
	</MessageThread>
{/key}
