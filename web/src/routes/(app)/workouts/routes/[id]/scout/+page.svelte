<script lang="ts">
	/**
	 * Scout a route (docs/spec/roads.md "Scouting a route"): its world and its
	 * map with nobody riding and no trainer, to see where it really goes before
	 * the day, and to put it right: where it starts and finishes, a wrong turn
	 * cut out, a height that jumped evened. Nothing is recorded, nobody is
	 * told, and the edited route is kept as a new one.
	 */
	import { untrack } from 'svelte';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Flag from '@lucide/svelte/icons/flag';
	import Minus from '@lucide/svelte/icons/minus';
	import Pause from '@lucide/svelte/icons/pause';
	import Play from '@lucide/svelte/icons/play';
	import Plus from '@lucide/svelte/icons/plus';
	import Scissors from '@lucide/svelte/icons/scissors';
	import TrendingUp from '@lucide/svelte/icons/trending-up';
	import Undo2 from '@lucide/svelte/icons/undo-2';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { account } from '#lib/account.svelte.ts';
	import { api } from '#lib/api.ts';
	import { localPath } from '#lib/back-link.ts';
	import BackLink from '#lib/components/BackLink.svelte';
	import Banner from '#lib/components/Banner.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import Segmented from '#lib/components/Segmented.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { formatKm } from '#lib/format.ts';
	import { isTyping } from '#lib/keys.ts';
	import { MinRouteMeters } from '#lib/protocol.ts';
	import RoadMap from '#lib/ride/RoadMap.svelte';
	import { homeRoad, homeRoute } from '#lib/ride/home-roads.ts';
	import { gradeAt, heightAt } from '#lib/road/at-metre.ts';
	import { classedOf, climbsOf } from '#lib/road/climbs.ts';
	import {
		checksOf,
		cutAt,
		editedPoints,
		evenedRoad,
		JOIN_M,
		kept,
		keptM,
		left,
		trackOf,
		unedited,
		widestGap,
		type Edits,
		type Span,
		type Track,
	} from '#lib/road/edit.ts';
	import { keepRoute } from '#lib/road/keep.ts';
	import { decodePolyline6, type Road } from '#lib/road/road.ts';
	import { toRoute, type Route } from '#lib/road/route.ts';
	import { roadOf, type StoredRoute } from '#lib/road/stored.ts';
	import { play as cue } from '#lib/sound/cues.ts';
	import { toasts } from '#lib/toast.svelte.ts';
	import { guardLeaving } from '#lib/workout/leave-guard.svelte.ts';
	import type { RidePlace } from '#lib/world/road-route.ts';
	import { loadPlace } from '#lib/world/real/load.ts';
	import type { Failure } from '#lib/world/ride-view.ts';
	import { capabilities } from '#lib/world/world-view.svelte.ts';
	import WorldLoading from '#lib/world/WorldLoading.svelte';
	import ScoutProfile from './ScoutProfile.svelte';

	const id = $derived(page.params.id ?? '');
	const back = $derived(
		localPath(page.url.searchParams.get('back'))
			? { href: page.url.searchParams.get('back')!, label: 'Back' }
			: {
					href: `/workouts/routes/${encodeURIComponent(id)}`,
					label: 'The route',
				},
	);

	type Scouted = {
		id: string;
		name: string;
		road: Road;
		loop: boolean;
		/** Where it runs, which an edit needs; null for a road that cannot be edited. */
		track: Track | null;
		stored: StoredRoute | null;
	};
	let on = $state.raw<Scouted | null>(null);
	let place = $state.raw<RidePlace | undefined>(undefined);
	let error = $state<string | null>(null);

	async function read(which: string): Promise<Scouted | string> {
		const home = homeRoad(which);
		if (home) {
			const { name, road, loop } = await homeRoute(home);
			return { id: which, name, road, loop: !!loop, track: null, stored: null };
		}
		const res = await api<StoredRoute>(
			`/api/routes/${encodeURIComponent(which)}`,
		);
		if (!res.ok) return res.error.message;
		const stored = res.data;
		const road = roadOf(stored);
		if (!road) return 'That route has no road to scout.';
		const shape = stored.hasPlace
			? await api<{ shape: string }>(
					`/api/routes/${encodeURIComponent(which)}/shape`,
				)
			: null;
		return {
			id: which,
			name: stored.name,
			road,
			loop: !!stored.loop,
			track: shape?.ok
				? trackOf(decodePolyline6(shape.data.shape), road)
				: null,
			stored,
		};
	}
	async function load(which: string) {
		error = null;
		on = null;
		place = undefined;
		const got = await read(which).catch(
			() => 'That route could not be read. Try again.',
		);
		if (which !== id) return;
		if (typeof got === 'string') return void (error = got);
		history = [{ edits: unedited(got.road), route: null }];
		m = 0;
		mark = null;
		on = got;
		const found = await loadPlace({ id: which });
		if (which === id) place = found;
	}
	$effect(() => {
		const which = id;
		untrack(() => void load(which));
	});

	// Where you are, and how you get along. Nobody pedals: play rolls on.
	const SPEEDS = ['30', '60', '120'] as const;
	let m = $state(0);
	let playing = $state(false);
	let kmh = $state<(typeof SPEEDS)[number]>('60');
	/** A standing world draws once a second: for a moment after a jump it draws on. */
	let sought = 0;
	const length = $derived(on?.road.length ?? 0);
	function seek(to: number) {
		m = Math.min(length, Math.max(0, to));
		sought = performance.now();
	}
	function roll() {
		if (!playing && m >= ends[1] - 1) seek(ends[0]);
		playing = !playing;
		cue('block', playing ? {} : { semitones: -5 });
	}
	$effect(() => {
		if (!playing) return;
		let last = performance.now();
		let frame = requestAnimationFrame(function step(now) {
			let to = m + ((now - last) / 1000) * (Number(kmh) / 3.6);
			last = now;
			// What is cut out is ridden past, as the new route will be.
			const over = out.find(([a, b]) => to >= a && to < b);
			if (over) to = over[1];
			if (to >= ends[1]) {
				seek(ends[1]);
				playing = false;
				return;
			}
			m = to;
			frame = requestAnimationFrame(step);
		});
		return () => cancelAnimationFrame(frame);
	});

	// What you see of it. The world is kept once it is up, held behind the map.
	const can3d = (({ webgl2, multiDraw }) => webgl2 && multiDraw)(
		capabilities(),
	);
	let view = $state<'3d' | 'map'>(can3d ? '3d' : 'map');
	let failed = $state<Failure | null>(null);
	let camera = $state<'chase' | 'heli' | 'look'>('chase');
	let opened = $state(can3d);
	function look(next: '3d' | 'map') {
		view = next;
		if (next === '3d') {
			failed = null;
			opened = true;
		}
		sought = performance.now();
	}
	const ZOOMS = [undefined, 6000, 2000, 700];
	let zoom = $state(0);

	// The edits, each a step Undo takes back, and the route each makes.
	let history = $state.raw<{ edits: Edits; route: Route | null }[]>([]);
	const edits = $derived(
		history.at(-1)?.edits ?? { start: 0, finish: length, cuts: [], evened: [] },
	);
	const edited = $derived(history.at(-1)?.route ?? null);
	const dirty = $derived(history.length > 1);
	const out = $derived(left(edits, length));
	/** Where what is left of it starts and finishes. */
	const ends = $derived.by((): Span => {
		const spans = kept(edits);
		return [spans[0]?.[0] ?? 0, spans.at(-1)?.[1] ?? length];
	});
	const road = $derived(on && evenedRoad(on.road, edits));
	const climbs = $derived(road ? climbsOf(road) : []);
	const gridRoad = $derived(
		road && { road, m, climbs: classedOf(climbs), from: { id } },
	);

	/** The stretch being chosen: from a mark to where you are, or a spot's own. */
	let mark = $state.raw<{ from: number } | { span: Span } | null>(null);
	const marked = $derived.by((): Span | null => {
		if (!mark) return null;
		if ('span' in mark) return mark.span;
		return [Math.min(mark.from, m), Math.max(mark.from, m)];
	});
	/** Why the last edit was not made, until the next thing done. */
	let refused = $state<string | null>(null);

	function refuse(why: string) {
		refused = why;
		cue('fault');
	}
	const hole = (gapM: number) =>
		refuse(
			`The two ends of that stretch are ${Math.round(Math.min(gapM, 9999))} m apart, so cutting it would leave a hole in the road. Mark a stretch that comes back to where it left.`,
		);
	function edit(change: Partial<Edits>) {
		if (!on?.track) return;
		const next = { ...edits, ...change };
		const short = `That would leave too little of it: a route is at least ${MinRouteMeters / 1000} km.`;
		if (keptM(next) < MinRouteMeters) return refuse(short);
		const gapM = widestGap(on.track, next);
		if (gapM > JOIN_M) return hole(gapM);
		let route: Route;
		try {
			route = toRoute(editedPoints(on.track, on.road, next), false);
		} catch {
			// A cut's join takes its corner off: a hair under is all it can be.
			return refuse(short);
		}
		history = [...history, { edits: next, route }];
		mark = null;
		refused = null;
		cue('block');
	}
	function undo() {
		if (!dirty) return;
		history = history.slice(0, -1);
		mark = null;
		refused = null;
		cue('block', { semitones: -5 });
	}
	function cut() {
		if (!marked || !on?.track) return;
		const found = cutAt(on.track, marked);
		if (Array.isArray(found)) edit({ cuts: [...edits.cuts, found] });
		else hole(found.gapM);
	}

	// Where a recording most often went wrong, until each is put right.
	const checks = $derived(
		on?.track && road
			? checksOf(on.track, road).filter(
					(c) => !out.some(([a, b]) => c.at >= a && c.at <= b),
				)
			: [],
	);
	const nth = $derived(
		mark && 'span' in mark
			? checks.findIndex((c) => c.span[0] === marked?.[0])
			: -1,
	);
	const check = $derived(checks[nth]);
	function visit(step: 1 | -1) {
		if (checks.length === 0) return;
		const next =
			nth >= 0
				? (nth + step + checks.length) % checks.length
				: step > 0
					? Math.max(
							0,
							checks.findIndex((c) => c.at > m),
						)
					: checks.length - 1;
		playing = false;
		refused = null;
		mark = { span: checks[next].span };
		seek(checks[next].at);
		cue('block');
	}

	let saving = $state(false);
	let naming = $state(false);
	let name = $state('');
	let saveError = $state<string | null>(null);
	function ask() {
		if (!on || !edited) return;
		playing = false;
		saveError = null;
		// A name of the rider's own goes along; a generated one is made anew.
		name =
			on.stored && on.stored.name !== on.stored.generatedName
				? `${on.stored.name.slice(0, 70)} (edited)`
				: edited.name;
		naming = true;
	}
	async function save() {
		if (!on?.stored || !edited || saving) return;
		saving = true;
		saveError = null;
		const { src, eleSource = 'file' } = on.stored;
		const result = await keepRoute(edited, { src, eleSource }, name);
		saving = false;
		if (!result.ok) return void (saveError = result.error);
		history = history.slice(0, 1);
		toasts.push(
			result.renameError
				? `Saved as “${result.name}”. Your own name did not stick: ${result.renameError}`
				: `Saved “${result.name}”. The one you scouted is still in your routes.`,
		);
		await goto(`/workouts/routes/${encodeURIComponent(result.id)}`);
	}
	guardLeaving(() => dirty, {
		title: 'Leave your edits?',
		body: 'They are not saved as a route yet.',
		action: 'Leave them',
	});

	function keys(event: KeyboardEvent) {
		if (event.defaultPrevented || isTyping(event) || naming || !on) return;
		if ((event.metaKey || event.ctrlKey) && event.key === 'z') {
			event.preventDefault();
			return undo();
		}
		if (event.metaKey || event.ctrlKey || event.altKey) return;
		const onButton = (event.target as Element | null)?.closest?.('button, a');
		if (event.key === ' ' && !onButton) roll();
		else if (event.key === 'ArrowLeft') seek(m - 50);
		else if (event.key === 'ArrowRight') seek(m + 50);
		else return;
		event.preventDefault();
	}
</script>

<svelte:head>
	<title>{on ? `Scout ${on.name} · ` : ''}Routes · WattRoom</title>
</svelte:head>
<svelte:window onkeydown={keys} />

<main class="flex h-full min-h-[34rem] flex-col">
	<header
		class="border-frame flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-2 sm:px-6"
	>
		<div class="min-w-0 flex-1 basis-56">
			<BackLink {back} />
			<h1 class="truncate text-lg leading-6 font-semibold">
				{on ? on.name : 'Scout'}
			</h1>
		</div>
		{#if edited && on}
			<p class="text-muted num text-sm" data-testid="scout-result">
				{formatKm(length)} km →
				<span class="text-ink font-semibold">
					{formatKm(edited.length)} km · {Math.round(edited.gain)} m up
				</span>
			</p>
		{/if}
		{#if on?.track}
			<div class="flex gap-2">
				<button onclick={undo} disabled={!dirty} class="btn btn-secondary">
					<Undo2 size={16} /> Undo
				</button>
				<button onclick={ask} disabled={!edited} class="btn btn-primary">
					Save as a new route
				</button>
			</div>
		{/if}
	</header>

	{#if error}
		<div class="p-6">
			<Banner tone="error">
				{error}
				{#snippet action()}
					<button onclick={() => void load(id)} class="btn-link text-xs">
						Retry
					</button>
				{/snippet}
			</Banner>
		</div>
	{:else if !on || !road || !gridRoad}
		<Skeleton class="m-4 min-h-0 flex-1" />
	{:else}
		{@const scouted = on}
		<div class="relative min-h-0 flex-1 overflow-hidden">
			{#if opened}
				<!-- The world as it will be ridden: built again when a height is
				     evened, on the land it always stood on. -->
				{#key edits.evened.length ? `${edits.evened} ${edits.cuts}` : ''}
					<div class="absolute inset-0" data-testid="scout-world">
						{#await import('#lib/world/RideWorld.svelte')}
							<WorldLoading />
						{:then { default: RideWorld }}
							<RideWorld
								{road}
								from={{ id: scouted.id }}
								loop={scouted.loop}
								metre={() => ({
									m,
									mps: playing
										? Number(kmh) / 3.6
										: performance.now() - sought < 1500
											? 0.01
											: 0,
								})}
								watts={playing ? 150 : 0}
								ftp={account.me?.ftpWatts || 200}
								scout={camera}
								paused={view === 'map'}
								onfail={(why) => {
									failed = why;
									opened = false;
									view = 'map';
									cue('fault');
								}}
							/>
						{:catch}
							<p class="grid h-full place-items-center p-6 text-sm">
								The 3D view did not load. The map still works.
							</p>
						{/await}
					</div>
				{/key}
			{/if}
			{#if view === 'map'}
				<div class="map-land absolute inset-0">
					{#if place}
						{#await import('#lib/world/RealMap.svelte') then { default: RealMap }}
							<RealMap
								{place}
								{road}
								climbs={gridRoad.climbs}
								{m}
								{out}
								{marked}
								across={ZOOMS[zoom]}
								onpick={seek}
							/>
						{/await}
					{:else}
						<RoadMap view={gridRoad} />
					{/if}
				</div>
				{#if place}
					<div class="absolute top-3 right-3 flex flex-col gap-2">
						<button
							onclick={() => (zoom = Math.min(ZOOMS.length - 1, zoom + 1))}
							disabled={zoom === ZOOMS.length - 1}
							aria-label="Closer"
							class="btn btn-secondary bg-surface-raised size-11 p-0"
						>
							<Plus size={20} />
						</button>
						<button
							onclick={() => (zoom = Math.max(0, zoom - 1))}
							disabled={zoom === 0}
							aria-label="Further out"
							class="btn btn-secondary bg-surface-raised size-11 p-0"
						>
							<Minus size={20} />
						</button>
					</div>
				{/if}
				{#if failed}
					<p
						role="status"
						class="bg-surface/90 absolute bottom-8 left-3 rounded px-3 py-2 text-sm"
					>
						3D stopped on this device. Tap 3D to try it again.
					</p>
				{/if}
			{:else if place}
				<button
					onclick={() => look('map')}
					aria-label="Open the map"
					class="map-land border-ink/20 hover:border-ink/45 absolute top-3 right-3 aspect-[7/5] h-[max(7rem,22%)] overflow-hidden rounded-2xl border"
				>
					{#await import('#lib/world/RealMap.svelte') then { default: RealMap }}
						<RealMap mini {place} {road} {m} {out} {marked} across={900} />
					{/await}
				</button>
			{/if}
			<p
				class="bg-surface/85 num pointer-events-none absolute top-3 left-3 rounded-lg px-3 py-1.5 text-lg leading-6 font-semibold"
				data-testid="scout-here"
			>
				km {(m / 1000).toFixed(2)}
				<span class="text-muted font-normal">
					· {Math.round(heightAt(road, m))} m · {gradeAt(road, m).toFixed(1)} %
				</span>
			</p>
		</div>

		<div class="border-frame flex flex-col gap-3 border-t px-4 py-3 sm:px-6">
			<ScoutProfile {road} {m} {out} {marked} {checks} onseek={seek} />

			<div class="flex flex-wrap items-center gap-x-4 gap-y-2">
				<button
					onclick={roll}
					aria-label={playing ? 'Pause' : 'Roll along the route'}
					title="Space"
					class="btn btn-primary size-11 p-0"
				>
					{#if playing}<Pause size={20} />{:else}<Play size={20} />{/if}
				</button>
				<Segmented
					label="speed"
					options={SPEEDS.map((v) => ({ value: v, label: `${v} km/h` }))}
					value={kmh}
					onpick={(v) => (kmh = v)}
				/>
				<Segmented
					label="view"
					options={[
						...(can3d ? [{ value: '3d' as const, label: '3D' }] : []),
						{ value: 'map' as const, label: 'Map' },
					]}
					value={view}
					onpick={look}
				/>
				{#if view === '3d'}
					<Segmented
						label="camera"
						options={[
							{ value: 'chase', label: 'Behind' },
							{ value: 'heli', label: 'Above' },
							{
								value: 'look',
								label: 'Look round',
								title: 'Drag to look round, scroll or pinch to go nearer',
							},
						]}
						value={camera}
						onpick={(v) => {
							camera = v;
							sought = performance.now();
						}}
					/>
				{/if}
			</div>

			{#if on.track}
				<div
					class="flex min-h-11 flex-wrap items-center gap-2"
					role="group"
					aria-label="edit the route"
				>
					{#if mark}
						<p class="mr-2 text-sm">
							{#if check}
								<span class="font-semibold">
									{check.kind === 'back'
										? 'There and back'
										: `${check.pct.toFixed(0)} % steep`}
								</span>
								<span class="text-muted">
									{check.kind === 'back'
										? `for ${Math.round((check.span[1] - check.span[0]) / 2)} m: a wrong turn?`
										: 'maybe a height that jumped?'}
								</span>
							{:else if marked && marked[1] - marked[0] < 20}
								Now move to the other end of the stretch.
							{:else if marked}
								<span class="num font-semibold">
									{Math.round(marked[1] - marked[0])} m
								</span>
								<span class="text-muted">
									marked from km {(marked[0] / 1000).toFixed(2)}
								</span>
							{/if}
						</p>
						{#if check?.kind !== 'steep'}
							<button
								onclick={cut}
								disabled={!marked || marked[1] - marked[0] < 20}
								class="btn btn-secondary"
							>
								<Scissors size={16} /> Cut it out
							</button>
						{/if}
						{#if check?.kind !== 'back'}
							<button
								onclick={() =>
									marked && edit({ evened: [...edits.evened, marked] })}
								disabled={!marked || marked[1] - marked[0] < 20}
								class="btn btn-secondary"
							>
								<TrendingUp size={16} /> Even out the heights
							</button>
						{/if}
						<button
							onclick={() => {
								mark = null;
								refused = null;
							}}
							class="btn btn-ghost"
						>
							Leave it
						</button>
					{:else}
						<button
							onclick={() => edit({ start: m })}
							disabled={Math.abs(m - edits.start) < 1}
							class="btn btn-secondary"
						>
							<Play size={16} /> Start here
						</button>
						<button
							onclick={() => edit({ finish: m })}
							disabled={Math.abs(m - edits.finish) < 1}
							class="btn btn-secondary"
						>
							<Flag size={16} /> Finish here
						</button>
						<button
							onclick={() => {
								mark = { from: m };
								refused = null;
								cue('block');
							}}
							class="btn btn-secondary"
						>
							<Scissors size={16} /> Cut or even out from here
						</button>
					{/if}
					{#if checks.length > 0}
						<div class="ml-auto flex items-center gap-1 text-sm">
							<button
								onclick={() => visit(-1)}
								aria-label="The spot before"
								class="icon-btn"
							>
								<ChevronLeft size={18} />
							</button>
							<button onclick={() => visit(1)} class="btn btn-ghost">
								<span class="bg-warn size-2.5 rounded-full"></span>
								{nth >= 0
									? `Spot ${nth + 1} of ${checks.length}`
									: `${checks.length} ${checks.length === 1 ? 'spot' : 'spots'} to check`}
							</button>
							<button
								onclick={() => visit(1)}
								aria-label="The next spot"
								class="icon-btn"
							>
								<ChevronRight size={18} />
							</button>
						</div>
					{/if}
				</div>
				{#if refused}
					<p class="text-danger text-sm" role="alert">{refused}</p>
				{/if}
			{:else if on.stored}
				<p class="text-muted text-sm">
					This route kept its heights, not its map, so it can be looked over but
					not edited. Import its file again to edit it.
				</p>
			{/if}
		</div>
	{/if}
</main>

{#if naming && edited}
	<Modal label="Save as a new route" onclose={() => (naming = false)}>
		<form
			onsubmit={(event) => {
				event.preventDefault();
				void save();
			}}
		>
			<h2 class="section-title">Save as a new route</h2>
			<p class="text-muted num mt-1 text-sm">
				{formatKm(edited.length)} km · {Math.round(edited.gain)} m up. The one you
				scouted stays, with your rides of it.
			</p>
			<label for="scout-name" class="eyebrow mt-4 block">
				Your name for it
			</label>
			<input
				id="scout-name"
				bind:value={name}
				maxlength="80"
				class="input mt-1 w-full"
			/>
			{#if saveError}
				<p class="text-danger mt-2 text-sm" role="alert">{saveError}</p>
			{/if}
			<div class="mt-5 flex gap-2">
				<button disabled={saving} class="btn btn-primary btn-lg">
					{saving ? 'Saving…' : 'Save the route'}
				</button>
				<button
					type="button"
					onclick={() => (naming = false)}
					class="btn btn-ghost btn-lg"
				>
					Back to scouting
				</button>
			</div>
		</form>
	</Modal>
{/if}
