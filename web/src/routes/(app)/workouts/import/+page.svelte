<script lang="ts">
	import FileUp from '@lucide/svelte/icons/file-up';
	import Info from '@lucide/svelte/icons/info';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { account } from '#lib/account.svelte.ts';
	import { backOr } from '#lib/back-link.ts';
	import BackLink from '#lib/components/BackLink.svelte';
	import Banner from '#lib/components/Banner.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import WorkoutPreview from '#lib/components/WorkoutPreview.svelte';
	import { fileDrop, takeHandedFiles } from '#lib/file-drop.svelte.ts';
	import { formatClock } from '#lib/format.ts';
	import { toasts } from '#lib/toast.svelte.ts';
	import { customWorkouts } from '#lib/workout/custom.svelte.ts';
	import { durationSeconds, flatten } from '#lib/workout/engine.ts';
	import {
		IMPORT_EXTENSIONS,
		importWorkoutFile,
		isRouteFile,
		readRouteFile,
		ROUTE_EXTENSIONS,
		type Imported,
	} from '#lib/workout/import/index.ts';
	import {
		importPlanned,
		intervalsAvailable,
		openPull,
		type PlannedWorkout,
	} from '#lib/workout/import/intervals.ts';
	import RouteImport from './RouteImport.svelte';

	/**
	 * Bringing a plan in from somewhere else (#2327). The rider already has
	 * the file; the conversion runs here in their browser and the result is
	 * an ordinary WattRoom workout, saved through the same endpoint the
	 * editor's Save uses.
	 *
	 * The preview is the point: a converted file has lost whatever our steps
	 * cannot say, and this is where that gets read before anything is stored.
	 *
	 * A .gpx, .tcx or .fit is a route instead (#3057, #3058): RouteImport takes the file's
	 * text from here and does the rest.
	 */

	const custom = customWorkouts();

	// The preview scales to the rider's own FTP, like the shelf and the editor
	// (#1003); 265 only covers the flicker before `me` lands. The CONVERSION
	// gets the real number or nothing — an .erg ramping in watts is written
	// into the saved workout at whatever FTP it is converted at, and a
	// stand-in there would be a number nobody chose.
	const previewFtp = $derived(account.me?.ftpWatts || 265);
	const riderFtp = $derived(account.me?.ftpWatts || null);

	let reading = $state(false);
	let error = $state<string | null>(null);
	let imported = $state<Imported | null>(null);
	// A route file's text, once read; RouteImport converts it.
	let routeSource = $state<string | Uint8Array | null>(null);
	let fileName = $state('');
	let saving = $state(false);
	// A save the server refused (#2627) is not a file that cannot be read: it
	// keeps the preview and its Save row, and offers the same save again.
	let saveError = $state<string | null>(null);
	let savedAndEdit = false;

	const segments = $derived(imported ? flatten(imported.workout) : []);
	const total = $derived(imported ? durationSeconds(imported.workout) : 0);
	// Nothing picked yet: the drop surface is a filled box; with a file read it
	// steps back until a drag lights it up.
	const idle = $derived(
		!reading && !imported && !error && routeSource === null,
	);
	// Every "Import a route" door asks for a route file (#3684).
	const asRoute = page.url.searchParams.get('as') === 'route';
	// The page that sent the rider here (a ride's road picker, a session's),
	// else the shelf the file lands on. Read once, as above: the intervals
	// landing below clears the query.
	const back = backOr(
		page.url.searchParams.get('back'),
		asRoute
			? { href: '/workouts/routes', label: 'Routes' }
			: { href: '/workouts', label: 'Workouts' },
	);

	// Never render a button that will fail (errors.md): a new workout on a
	// full shelf is a 429, and a shelf that could not be read at all must not
	// be saved onto blind.
	const blocked = $derived(
		custom.error
			? 'Your shelf could not be read, so nothing can be saved onto it yet.'
			: custom.full
				? `${custom.max} workouts — your shelf is full. Delete one to make room.`
				: null,
	);

	// The planned week from intervals.icu (#2327): offered only where the
	// server has a client (errors.md: never a button that fails), and opened
	// once, when the pull lands here.
	let offerPull = $state(false);
	type Pull =
		| { state: 'opening' }
		| { state: 'error'; error: string }
		| { state: 'open'; workouts: PlannedWorkout[]; skipped: number };
	let pull = $state<Pull | null>(null);
	let previewing = $state<number | null>(null);
	let saved = $state<number[]>([]);

	onMount(() => {
		void intervalsAvailable().then((yes) => (offerPull = yes));
		// A route dropped on the Routes rail's card (#3692).
		const handed = takeHandedFiles();
		if (handed) void take(handed);
		const landing = page.url.searchParams.get('intervals');
		if (!landing) return;
		// A reload must not ask again for a pull that is already spent.
		goto(page.url.pathname, { shallow: true, replace: true });
		pull = { state: 'opening' };
		void openPull(landing).then((result) => {
			pull = result.ok
				? { state: 'open', workouts: result.workouts, skipped: result.skipped }
				: { state: 'error', error: result.error };
		});
	});

	function preview(index: number) {
		if (pull?.state !== 'open') return;
		const planned = pull.workouts[index];
		error = null;
		saveError = null;
		routeSource = null;
		fileName = `${planned.name || 'Planned workout'} · ${planned.date} · intervals.icu`;
		previewing = index;
		const outcome = importPlanned(planned, riderFtp);
		imported = outcome.ok ? outcome.imported : null;
		if (!outcome.ok) error = outcome.error;
	}

	const leftOut = (n: number) =>
		`${n} planned ${n === 1 ? 'item' : 'items'} had no workout file WattRoom can read, and ${n === 1 ? 'was' : 'were'} left out.`;

	async function take(files: FileList) {
		const file = files[0];
		if (!file) return;
		previewing = null;
		reading = true;
		error = null;
		saveError = null;
		imported = null;
		routeSource = null;
		fileName = file.name;
		if (isRouteFile(file.name)) {
			const read = await readRouteFile(file);
			reading = false;
			if (read.ok) routeSource = read.source;
			else error = read.error;
			return;
		}
		const outcome = await importWorkoutFile(file, riderFtp);
		reading = false;
		if (outcome.ok) imported = outcome.imported;
		else error = outcome.error;
	}

	const drop = fileDrop((files) => void take(files));

	let picker = $state<HTMLInputElement | null>(null);
	function pick(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		if (input.files) void take(input.files);
		// Cleared so picking the same file twice still fires a change.
		input.value = '';
	}

	async function save(andEdit: boolean) {
		if (!imported || blocked) return;
		saving = true;
		saveError = null;
		savedAndEdit = andEdit;
		const result = await custom.save($state.snapshot(imported.workout));
		saving = false;
		if (result.error) {
			saveError = result.error;
			return;
		}
		toasts.push(`Imported “${imported.workout.name}” onto your shelf.`);
		// A pulled week is several workouts: one saved keeps the rest in reach.
		if (previewing !== null && !andEdit) {
			saved = [...saved, previewing];
			previewing = null;
			imported = null;
			return;
		}
		await goto(andEdit ? `/workouts/edit?w=${result.id}` : '/workouts');
	}
</script>

<svelte:head>
	<title
		>{asRoute ? 'Import a route' : 'Import a workout or a route'} · WattRoom</title
	>
</svelte:head>

<main class="page">
	<BackLink {back} class="mb-3" />
	<h1 class="page-title text-balance">
		{asRoute ? 'Import a route' : 'Import a workout or a route'}
	</h1>
	<p class="page-sub">
		{asRoute
			? 'A GPX, TCX or FIT file.'
			: 'A workout as ZWO, ERG or MRC, a route as GPX, TCX or FIT.'}
	</p>

	<input
		bind:this={picker}
		type="file"
		accept={(asRoute ? ROUTE_EXTENSIONS : IMPORT_EXTENSIONS).join(',')}
		onchange={pick}
		class="sr-only"
		aria-label={asRoute
			? 'Choose a route file'
			: 'Choose a workout or route file'}
	/>

	{#if !asRoute && (offerPull || pull)}
		<section class="mt-8">
			<div class="flex flex-wrap items-center gap-3">
				<h2 class="section-title">From intervals.icu</h2>
				{#if offerPull}
					<!-- A full navigation: the pull is a round trip through
					     intervals.icu's consent page, not a route of this app. -->
					<a
						href="/api/intervals/start"
						data-sveltekit-reload
						class="btn btn-secondary ml-auto"
					>
						Pull my planned workouts
					</a>
				{/if}
			</div>
			{#if !pull}
				<p class="text-muted mt-2 text-sm">
					Your planned workouts for the next seven days, read once. WattRoom
					keeps no access, and saves nothing until you choose.
				</p>
			{:else if pull.state === 'opening'}
				<Skeleton class="mt-3 h-16" rows={2} />
			{:else if pull.state === 'error'}
				<div class="mt-3">
					<Banner tone="error">
						{pull.error}
						{#snippet action()}
							{#if offerPull}
								<a
									href="/api/intervals/start"
									data-sveltekit-reload
									class="btn-link text-xs"
								>
									Pull again
								</a>
							{/if}
						{/snippet}
					</Banner>
				</div>
			{:else if pull.workouts.length === 0}
				<p class="text-muted mt-3 text-sm">
					No planned workouts in the next seven days on intervals.icu.
					{#if pull.skipped > 0}{leftOut(pull.skipped)}{/if}
				</p>
			{:else}
				<ul class="divide-frame mt-3 divide-y">
					{#each pull.workouts as planned, index (index)}
						<li class="flex flex-wrap items-center gap-3 py-2">
							<span class="text-muted num text-xs">{planned.date}</span>
							<span class="min-w-0 flex-1 truncate text-sm">
								{planned.name || 'Planned workout'}
							</span>
							{#if saved.includes(index)}
								<span class="text-ok text-xs">On your shelf</span>
							{:else}
								<button
									onclick={() => preview(index)}
									aria-pressed={previewing === index}
									class="btn btn-secondary btn-xs"
								>
									Preview
								</button>
							{/if}
						</li>
					{/each}
				</ul>
				{#if pull.skipped > 0}
					<p class="text-muted mt-2 text-xs">{leftOut(pull.skipped)}</p>
				{/if}
			{/if}
		</section>
	{/if}

	<section class="mt-8">
		<div
			{...drop.on}
			class="rounded-xl transition-colors {drop.over
				? 'bg-neon/15'
				: idle
					? 'bg-ink/4'
					: ''} {idle ? 'px-5 py-12 sm:py-16' : ''}"
		>
			{#if reading}
				<!-- Reading is usually instant; a file on a slow volume is not. -->
				<Skeleton class="h-24" rows={2} />
			{:else if idle}
				<div class="flex flex-col items-center gap-4 text-center">
					<FileUp size={28} strokeWidth={1.5} class="text-muted" />
					<!-- Nothing to drag under a finger. -->
					<h2 class="section-title pointer-coarse:hidden">Drop a file here</h2>
					<button
						onclick={() => picker?.click()}
						class="btn btn-primary btn-lg"
					>
						Choose a file
					</button>
					<p class="text-muted text-sm">
						You see what it became before anything is saved.
					</p>
				</div>
			{:else}
				<div class="flex flex-wrap items-center gap-x-3 gap-y-2">
					<FileUp size={16} class="text-muted shrink-0" />
					<p class="text-muted min-w-0 truncate text-sm" title={fileName}>
						{fileName}
					</p>
					<button onclick={() => picker?.click()} class="btn btn-ghost btn-xs">
						Choose another file
					</button>
				</div>

				{#if routeSource !== null}
					{#key routeSource}
						<RouteImport
							source={routeSource}
							onanother={() => picker?.click()}
						/>
					{/key}
				{:else if error}
					<!-- The refusal names what is wrong with the file, so it reads
					     here rather than as a toast that scrolls away. -->
					<div class="mt-3">
						<Banner tone="error">{error}</Banner>
					</div>
				{:else if imported}
					<div class="mt-4">
						<h2 class="page-title-sm break-words">{imported.workout.name}</h2>
						<p class="text-muted num mt-1 text-sm">{formatClock(total)}</p>
						<div class="panel panel-flush mt-4 overflow-hidden">
							<WorkoutPreview
								{segments}
								ftp={previewFtp}
								legendClass="px-4 pt-3"
							/>
						</div>
					</div>

					{#if imported.notes.length > 0}
						<!-- "Imported" over a file that lost half its blocks is the
						     same bug as "Something went wrong" (errors.md). -->
						<div class="mt-4">
							<h3 class="eyebrow">What the file could not bring</h3>
							<ul class="mt-1 space-y-1">
								{#each imported.notes as note (note)}
									<li class="flex gap-2 text-sm">
										<Info size={14} class="text-muted mt-[3px] shrink-0" />
										<span>{note}</span>
									</li>
								{/each}
							</ul>
						</div>
					{:else}
						<p class="text-muted mt-4 text-sm">
							Everything in the file came across.
						</p>
					{/if}

					{#if saveError}
						<!-- Atop the form it failed to submit (errors.md). -->
						<div class="mt-5">
							<Banner tone="error">
								{saveError}
								{#snippet action()}
									<button
										onclick={() => void save(savedAndEdit)}
										disabled={saving}
										class="btn-link text-xs"
									>
										Try again
									</button>
								{/snippet}
							</Banner>
						</div>
					{/if}
					<div class="mt-5 flex flex-wrap items-center gap-3">
						<button
							onclick={() => void save(false)}
							disabled={saving || blocked !== null}
							class="btn btn-primary btn-lg"
						>
							Save to my shelf
						</button>
						<button
							onclick={() => void save(true)}
							disabled={saving || blocked !== null}
							class="btn btn-ghost btn-lg"
						>
							Save and edit
						</button>
						{#if blocked}
							<span class="text-muted text-sm">{blocked}</span>
						{/if}
					</div>
					{#if custom.error}
						<div class="mt-3">
							<Banner tone="error">
								{custom.error}
								{#snippet action()}
									<button
										onclick={() => void custom.retry()}
										class="btn-link text-xs"
									>
										Retry
									</button>
								{/snippet}
							</Banner>
						</div>
					{/if}
				{/if}
			{/if}
		</div>
	</section>

	{#if imported}
		<p class="text-muted mt-6 text-xs">
			Targets in % of FTP move with your FTP; watts in a file stay watts.
		</p>
	{/if}
</main>
