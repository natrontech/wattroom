<script lang="ts">
	// The crew's door (ADR-0038 amended, #1236): what a share link opens onto.
	// One decision, one button — the shape the room's door had when it was
	// the golden path. Signed-out visitors meet the login gate first and come
	// back here with the code intact.
	import { goto, refreshAll } from '$app/navigation';
	import { page } from '$app/state';
	import BackLink from '#lib/components/BackLink.svelte';
	import Banner from '#lib/components/Banner.svelte';
	import CrewMark from '#lib/components/CrewMark.svelte';
	import { crewDoorDisclosure, joinCrew, rememberCrewDoor } from '#lib/crew.ts';
	import { presence } from '#lib/presence.svelte.ts';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
	let busy = $state(false);
	let error = $state<string | null>(null);

	// The door's read no longer records the invite — a GET that wrote let any
	// page set a rider's pending invite by linking them at it (#2248). The
	// page keeps it instead, once per code, for the rider the door says is
	// invited. Nothing on screen depends on it: what it buys is a sign-up
	// finished in another tab landing on this crew (#2144).
	let remembered: string | null = null;
	$effect(() => {
		const code = data.code;
		if (!data.crew?.invited || remembered === code) return;
		remembered = code;
		void rememberCrewDoor(code);
	});

	async function join() {
		error = null;
		busy = true;
		const res = await joinCrew(data.code);
		busy = false;
		if (!res.ok) {
			error = res.error.message;
			return;
		}
		presence.reload();
		// The crew is what you joined, so its Home is where you land (#2456,
		// ADR-0058): its channels are one click from there, and a crew no
		// longer has a single room to shortcut to (#1931 is superseded).
		await goto(`/crew/${res.data.id}`);
	}

	// Opened from the directory, not from an invite: nobody invited anybody.
	const browsing = $derived(
		page.url.searchParams.get('back') === '/crews/directory',
	);
	const disclosure = $derived(crewDoorDisclosure(data.crew ?? {}));
</script>

<svelte:head>
	<title
		>{data.crew
			? data.crew.inCrew || data.crew.banned
				? data.crew.name
				: `Join ${data.crew.name}`
			: 'Join a crew'} · WattRoom</title
	>
</svelte:head>

<main class="grid min-h-full place-items-center px-6 py-10">
	<div class="w-full max-w-md">
		{#if browsing}
			<BackLink
				back={{ href: '/crews/directory', label: 'Find a crew' }}
				class="mb-6"
			/>
		{/if}
		{#if data.crew}
			<div class="flex flex-col items-center text-center">
				<CrewMark
					name={data.crew.name}
					icon={data.crew.icon}
					imageUrl={data.crew.imageUrl}
					size={80}
					class="rounded-2xl"
				/>
				<h1
					class="page-title-sm mt-5 line-clamp-3 max-w-full break-words sm:text-3xl"
					title={data.crew.name}
				>
					{data.crew.name}
				</h1>
				{#if data.crew.inCrew && data.crew.id}
					<!-- Your own crew's link, followed again: the door is already
					     open, so the button is the page, not a Join that does nothing. -->
					<p class="text-muted mt-2">
						You are in this crew{data.crew.members && data.crew.members > 1
							? ` with ${data.crew.members - 1} ${data.crew.members === 2 ? 'other' : 'others'}`
							: ''}.
					</p>
					<a
						href="/crew/{data.crew.id}"
						class="btn btn-primary btn-lg mt-8 w-full sm:w-64"
					>
						Open the crew
					</a>
				{:else if data.crew.banned}
					<!-- Said at the door, not on the click (audit 2026-09-09): the
					     Join this used to offer was refused every time. -->
					<p class="text-muted mt-2">
						This crew removed you. Its code will not let you back in.
					</p>
					<!-- Home, not "your rooms" (#2183): a rider who arrived here by
					     invitation may have none, which is the whole point of the
					     door. The crew page's own banner says Home too. -->
					<a href="/home" class="btn btn-secondary btn-lg mt-8 w-full sm:w-64">
						Back to Home
					</a>
				{:else}
					<!-- No headcount here (#1399): whoever holds the code is still a
					     stranger to the crew, and how many are in it is not the
					     invitation's to tell (ADR-0038 amended, ADR-0039). -->
					<p class="text-muted mt-2">
						{browsing ? 'Open to anyone.' : 'You are invited to this crew.'}
					</p>
					{#if disclosure.board}
						<!-- Above the button, not under it: the board is what joining
						     publishes, and ADR-0036 wants it read before (#2456). -->
						<p class="text-muted mt-4 text-sm">{disclosure.board}</p>
					{/if}
					{#if error}
						<!-- The same shape the join sheet uses for the same refusal
						     (#2183, errors.md: a submit failure is a banner). -->
						<div class="mt-6 w-full text-left">
							<Banner tone="error">{error}</Banner>
						</div>
					{/if}
					<button
						onclick={join}
						disabled={busy}
						class="btn btn-primary btn-lg mt-8 w-full sm:w-64"
					>
						Join the crew
					</button>
					<!-- Privacy is architecture (WATTROOM.md): say what joining shows
					     beside the button. -->
					<p class="text-muted mt-6 text-[13px]">{disclosure.privacy}</p>
				{/if}
			</div>
		{:else if data.errorCode && data.errorCode !== 'not_found'}
			<Banner tone="error">
				{data.error}
				{#snippet action()}
					<button onclick={() => void refreshAll()} class="btn-link text-xs">
						Retry
					</button>
				{/snippet}
			</Banner>
		{:else}
			<div class="text-center">
				<h1 class="section-title">{data.error}</h1>
				<a href="/home" class="btn btn-secondary btn-lg mt-8 w-full sm:w-64">
					Back to Home
				</a>
			</div>
		{/if}
	</div>
</main>
