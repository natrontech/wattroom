<script lang="ts">
	// The route lab, a dev machine's only (dev-only.ts): pick a GPX, TCX or FIT
	// file and ride or fly the road the world builds from it, to see where it
	// goes wrong. The file is read in this tab and goes nowhere: no upload, no
	// account, nothing stored. A note copied from here names a place by its
	// kilometre on the route, never by a coordinate, so it can be pasted into
	// an issue or to an AI (AGENTS.md: route geometry stays out of both).
	import { page } from '$app/state';
	import { parseRoute, type TrackPoint } from '#lib/road/parse.ts';
	import { roadStep, type Road } from '#lib/road/road.ts';
	import { toRoute, type Route } from '#lib/road/route.ts';
	import { crossingsOf, type Crossing } from '#lib/world/crossings.ts';
	import type { CameraMode, WorldScene } from '#lib/world/scene.ts';
	import type { World } from '#lib/world/world.ts';
	import MapOverview from '#lib/world/MapOverview.svelte';
	import Skyline from '#lib/ride/Skyline.svelte';

	const params = page.url.searchParams;
	// Look first: the place you stand at, from wherever you drag the eye. Orbit is the whole model on its table.
	const CAMERAS: [CameraMode, string][] = [
		['look', 'Look round'],
		['chase', 'Chase'],
		['heli', 'Overhead'],
		['side', 'Side'],
		['steady', 'Steady'],
		['orbit', 'Whole model'],
	];
	const cameraOf = (name: string | null) =>
		CAMERAS.find(([id]) => id === name)?.[0];
	const SPEEDS = [36, 100, 300, 1000]; // km/h

	let route = $state.raw<Route | null>(null);
	let crossings = $state.raw<Crossing[]>([]);
	let source = $state('');
	let error = $state('');
	let share = $state(params.get('share') !== '0');
	let camera = $state<CameraMode>(cameraOf(params.get('camera')) ?? 'look');
	let kmh = $state(100);
	// What the main pane shows: the world, the ride's flat road (the Skyline), or the map from above.
	const VIEWS = [
		['3d', '3D'],
		['flat', 'Flat'],
		['map', 'Map'],
	] as const;
	let view = $state<(typeof VIEWS)[number][0]>(
		VIEWS.find(([id]) => id === params.get('view'))?.[0] ?? '3d',
	);
	let land = $state.raw<World | null>(null);
	/** The road as the Flat view draws it: a loop twice round, so it runs on past its finish. */
	const flatRoad = $derived.by(() => {
		const road = route?.road;
		const n = route ? route.x.length - 1 : 0;
		// It comes home: its last sample stands where its first does.
		const home =
			!!route &&
			Math.hypot(route.x[n] - route.x[0], route.z[n] - route.z[0]) < 30;
		if (!road || !home) return road ?? { length: 0, heights: [], turns: [] };
		return {
			length: road.length * 2,
			heights: [...road.heights, ...road.heights.slice(1)],
			turns: [...road.turns, ...road.turns],
		};
	});
	let playing = $state(false);
	let m = $state(0);
	let note = $state('');
	let copied = $state(false);
	let points: ReturnType<typeof parseRoute>['points'] | null = null;
	let sought = 0;
	let scene: WorldScene | undefined;

	async function build() {
		if (!points) return;
		try {
			const { routeOfRoad } = await import('#lib/world/road-route.ts');
			// As a ride builds it (RideWorld.svelte): the road the file compiles to, walked.
			const next = routeOfRoad(toRoute(points).road, share);
			route = next;
			crossings = crossingsOf(next);
			m = Math.min(m, next.length - 1);
			error = '';
		} catch (err) {
			route = null;
			error = err instanceof Error ? err.message : String(err);
		}
	}

	/**
	 * `?route=<id>`: one of the signed-in rider's own routes as their ride
	 * builds it, what stands along it with it. `crew=1`: as their crew's does;
	 * `turned=1`: ridden from its end.
	 */
	async function stored(id: string) {
		try {
			const [{ loadRoad }, { loadPlace }, { routeOfRoad }, { turnedRound }] =
				await Promise.all([
					import('#lib/ride/roads.ts'),
					import('#lib/world/real/load.ts'),
					import('#lib/world/road-route.ts'),
					import('#lib/road/road.ts'),
				]);
			const read = await loadRoad(id);
			if (!read.ok) throw new Error(read.error);
			const cut = params.get('crew') === '1';
			const turned = params.get('turned') === '1';
			const place = await loadPlace({ id, cut, turned });
			const road = cut ? crewCut(read.route.road) : read.route.road;
			const next = routeOfRoad(turned ? turnedRound(road) : road, share, place);
			route = next;
			crossings = crossingsOf(next);
			source = place ? 'your route, on its map' : 'your route, no map';
			error = '';
		} catch (err) {
			error = err instanceof Error ? err.message : String(err);
		}
	}
	/** A road as its crew has it: a kilometre less at either end, its heights from nought (server/internal/road Cut). */
	function crewCut(road: Road): Road {
		const step = roadStep(road);
		const a = Math.ceil(1000 / step);
		const b = Math.floor((road.length - 1000) / step);
		return {
			length: (b - a) * step,
			heights: road.heights.slice(a, b + 1).map((h) => h - road.heights[a]),
			turns: road.turns.slice(a, b),
		};
	}

	async function pick(file: File | undefined) {
		if (!file) return;
		try {
			const text = /\.fit$/i.test(file.name)
				? new Uint8Array(await file.arrayBuffer())
				: await file.text();
			points = parseRoute(text).points;
			source = 'your file';
			picked = '';
			m = 0;
			await build();
		} catch (err) {
			error = err instanceof Error ? err.message : String(err);
		}
	}

	const STACKED = ['21 hairpins', 'Switchback'];
	/** Every road the app and its tests are built on, by what the lab calls it: WattRoom's own, the two eights, and the test tracks. */
	type Made = {
		id: string;
		label: string;
		points: () => Promise<TrackPoint[]>;
	};
	let made = $state.raw<Made[]>([]);
	const roads = (async () => {
		const [{ syntheticPoints }, { eight }, { HOME_ROADS }, fixtures] =
			await Promise.all([
				import('#lib/world/synthetic.ts'),
				import('#lib/world/eight.ts'),
				import('#lib/ride/home-roads.ts'),
				import('#lib/road/fixtures.ts'),
			]);
		const slug = (name: string) =>
			name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
		made = [
			...HOME_ROADS.map((home) => ({
				// 'loop' is the pass loop's name in a link an issue already holds.
				id: home.id === 'intro' ? 'loop' : home.id,
				label: home.name,
				points: async () => syntheticPoints(await home.shape()),
			})),
			{
				id: 'eight',
				label: 'Eight, level',
				points: async () => syntheticPoints(eight(0)),
			},
			{
				id: 'bridge',
				label: 'Eight, 8 m over',
				points: async () => syntheticPoints(eight(8)),
			},
			{
				id: 'hairpin-pass',
				label: 'Hairpin climb',
				points: async () => fixtures.hairpinPass(),
			},
			...Object.entries(fixtures.FIXTURES).map(([label, track]) => ({
				id: slug(label),
				// Legs side by side tens of metres over each other: no hillside, a test of the ground between them.
				label: STACKED.includes(label)
					? `${label} (stacked: a stress test)`
					: label,
				points: async () => track(),
			})),
			{
				id: 'out-and-back',
				label: 'Out and back',
				points: async () => fixtures.outAndBack(),
			},
			{
				id: 'home-street',
				label: 'Loop home along a street',
				points: async () => fixtures.homeStreet(),
			},
			{
				id: 'alpine',
				label: 'Alpine loop',
				points: async () => fixtures.alpineTrack(),
			},
		];
		return made;
	})();

	async function shape(name: string) {
		const road = (await roads).find((r) => r.id === name);
		if (!road) return;
		try {
			// `lift` raises a road by that many metres: a fixture over the treeline or the snowline.
			const lift = Number(params.get('lift') ?? 0);
			points = (await road.points()).map((p) =>
				lift && p.ele !== undefined ? { ...p, ele: p.ele + lift } : p,
			);
			source = road.label;
			picked = road.id;
			m = 0;
			await build();
		} catch (err) {
			error = err instanceof Error ? err.message : String(err);
		}
	}
	let picked = $state('');
	if (params.get('route'))
		void stored(params.get('route')!).then(() =>
			seek(Number(params.get('m') ?? 0)),
		);
	// `m` stands the lab that far along it: a link to a spot, or a script's shot of one.
	if (params.get('shape'))
		void shape(params.get('shape')!).then(() =>
			seek(Number(params.get('m') ?? 0)),
		);

	function seek(to: number) {
		if (!route) return;
		m = Math.max(0, Math.min(route.length - 1, to));
		sought = performance.now();
	}

	function world(node: HTMLCanvasElement, r: Route) {
		let gone = false;
		void Promise.all([
			import('#lib/world/scene.ts'),
			import('#lib/world/world.ts'),
			import('#lib/world/look.ts'),
			import('#lib/world/mode.ts'),
		]).then(([{ mount }, { generate }, look, { worldDiorama }]) => {
			if (gone) return;
			const paint = look.worldPaint(node.parentElement ?? document.body);
			const built = generate(r);
			land = built;
			scene = mount(node, {
				route: r,
				world: built,
				style: worldDiorama()
					? look.dioramaLook(paint, {
							night: params.get('night') === '1',
							weather:
								(['rain', 'snow'] as const).find(
									(w) => w === params.get('weather'),
								) ?? 'clear',
						})
					: look.rideLook(paint),
				// ?light=1: the World control's Light, the lowest rung.
				light: params.get('light') === '1',
				ftp: 250,
				camera,
				// Just sought, the world keeps drawing for a moment: a standing world draws once a second.
				metre: () => ({
					m,
					mps: playing ? kmh / 3.6 : performance.now() - sought < 1500 ? 1 : 0,
				}),
				onFail: (why) => (error = `The world stopped: ${why}`),
			});
		});
		return () => {
			gone = true;
			scene?.dispose();
			scene = undefined;
		};
	}

	$effect(() => {
		if (!playing || !route) return;
		const length = route.length;
		let last = performance.now();
		let raf = requestAnimationFrame(function tick(now) {
			m += ((now - last) / 1000) * (kmh / 3.6);
			last = now;
			if (m >= length - 1) {
				m = length - 1;
				playing = false;
				return;
			}
			raf = requestAnimationFrame(tick);
		});
		return () => cancelAnimationFrame(raf);
	});

	function setCamera(next: CameraMode) {
		camera = next;
		scene?.setCamera(next);
		sought = performance.now();
	}

	// The plan and the profile, drawn from the route's own samples.
	const box = $derived.by(() => {
		if (!route) return null;
		let x0 = Infinity;
		let x1 = -Infinity;
		let z0 = Infinity;
		let z1 = -Infinity;
		for (let i = 0; i < route.x.length; i++) {
			x0 = Math.min(x0, route.x[i]);
			x1 = Math.max(x1, route.x[i]);
			z0 = Math.min(z0, route.z[i]);
			z1 = Math.max(z1, route.z[i]);
		}
		const pad = Math.max(x1 - x0, z1 - z0) * 0.04 + 10;
		return {
			x: x0 - pad,
			z: z0 - pad,
			w: x1 - x0 + 2 * pad,
			h: z1 - z0 + 2 * pad,
		};
	});
	const plan = $derived(
		route
			? Array.from(
					route.x,
					(x, i) => `${x.toFixed(1)},${route!.z[i].toFixed(1)}`,
				).join(' ')
			: '',
	);
	/** The stretches drawn on an earlier pass (shared-road.ts), as index runs. */
	const sharedRuns = $derived.by(() => {
		const runs: string[] = [];
		const s = route?.shared;
		if (!route || !s) return runs;
		let from = -1;
		for (let i = 0; i <= s.length; i++) {
			const on = i < s.length && s[i] > 0;
			if (on && from < 0) from = i;
			if (!on && from >= 0) {
				let d = '';
				for (let k = from; k < i; k++)
					d += `${route.x[k].toFixed(1)},${route.z[k].toFixed(1)} `;
				runs.push(d);
				from = -1;
			}
		}
		return runs;
	});
	const profile = $derived.by(() => {
		if (!route) return '';
		const span = Math.max(1, route.maxEle - route.minEle);
		const n = route.ele.length;
		const every = Math.max(1, Math.floor(n / 600));
		let d = '';
		for (let i = 0; i < n; i += every)
			d += `${((i / (n - 1)) * 1000).toFixed(1)},${(58 - ((route.ele[i] - route.minEle) / span) * 54).toFixed(1)} `;
		return d;
	});
	const here = $derived.by(() => {
		if (!route) return null;
		const at = Math.min(m / route.step, route.x.length - 1);
		const i = Math.min(Math.floor(at), route.x.length - 2);
		const f = at - i;
		return {
			x: route.x[i] + (route.x[i + 1] - route.x[i]) * f,
			z: route.z[i] + (route.z[i + 1] - route.z[i]) * f,
			ele: route.ele[i] + (route.ele[i + 1] - route.ele[i]) * f,
			grade: route.grade[i],
			shared: route.shared?.[i] ?? 0,
		};
	});
	const km = (metres: number) => (metres / 1000).toFixed(2);
	/** The crossing you stand within 90 m of, on either pass. */
	const near = $derived(
		crossings.findIndex(
			(c) => Math.abs(c.a - m) < 90 || Math.abs(c.b - m) < 90,
		),
	);

	function onPlan(event: MouseEvent) {
		if (!route || !box) return;
		const svg = event.currentTarget as SVGSVGElement;
		const rect = svg.getBoundingClientRect();
		const scale = Math.max(box.w / rect.width, box.h / rect.height);
		const x =
			box.x + box.w / 2 + (event.clientX - rect.left - rect.width / 2) * scale;
		const z =
			box.z + box.h / 2 + (event.clientY - rect.top - rect.height / 2) * scale;
		let best = 0;
		let bestD = Infinity;
		for (let i = 0; i < route.x.length; i++) {
			const d = (route.x[i] - x) ** 2 + (route.z[i] - z) ** 2;
			if (d < bestD) ((bestD = d), (best = i));
		}
		seek(best * route.step);
	}

	/** What to paste: the place by its kilometre and what was seen there, no coordinate. */
	const report = $derived.by(() => {
		if (!route || !here) return '';
		const c = near >= 0 ? crossings[near] : null;
		return [
			`Route ride ${km(route.length)} km, +${Math.round(route.gain)} m (${source})`,
			`at ${km(m)} km, ${here.grade.toFixed(1)} %, camera ${camera}${share ? '' : ', shared roads off'}`,
			c
				? `crossing ${near + 1} of ${crossings.length}: passes at ${km(c.a)} km and ${km(c.b)} km, ${c.rise >= 0 ? '+' : ''}${c.rise.toFixed(1)} m, ${Math.round(c.angle)}°`
				: here.shared > 0
					? 'on a stretch drawn on an earlier pass'
					: '',
			note.trim(),
		]
			.filter(Boolean)
			.join('\n');
	});
	async function copy() {
		await navigator.clipboard.writeText(report);
		copied = true;
		setTimeout(() => (copied = false), 1500);
	}

	function onKey(event: KeyboardEvent) {
		if (event.target instanceof HTMLTextAreaElement || !route) return;
		const step = event.shiftKey ? 500 : 50;
		if (event.key === ' ') playing = !playing;
		else if (event.key === 'ArrowRight') seek(m + step);
		else if (event.key === 'ArrowLeft') seek(m - step);
		else if (event.key === 'c')
			setCamera(
				CAMERAS[
					(CAMERAS.findIndex(([id]) => id === camera) + 1) % CAMERAS.length
				][0],
			);
		else if (event.key === 'n' && crossings.length)
			seek((crossings.find((c) => c.b - 50 > m + 1) ?? crossings[0]).b - 50);
		else return;
		event.preventDefault();
	}

	Object.assign(window, {
		routeLab: {
			seek,
			setCamera,
			crossings: () => crossings,
			length: () => route?.length ?? 0,
			// Chunks of ground still to come in round the eye: a script's shot waits for none.
			pending: () => scene?.probe().ground.pending ?? -1,
			// Where a side road meets a road within 60 m of the road ridden, as metres along the ridden one: what a check of every junction and roundabout stands at.
			junctions: () => [
				...(land?.town?.mouths ?? []).map((m) => Math.round(m.on)),
				...(land?.sides ?? []).flatMap((s) =>
					s.mouths.flatMap((m) => {
						if (!m || !route) return [];
						let best = 60;
						let at = -1;
						for (let i = 0; i < route.x.length; i++) {
							const d = Math.hypot(route.x[i] - m.x, route.z[i] - m.z);
							if (d < best) {
								best = d;
								at = Math.round(i * route.step);
							}
						}
						return at < 0 ? [] : [at];
					}),
				),
			],
		},
	});
</script>

<svelte:window onkeydown={onKey} />

<div
	class="cave bg-surface text-ink flex h-screen"
	role="presentation"
	ondragover={(e) => e.preventDefault()}
	ondrop={(e) => {
		e.preventDefault();
		void pick(e.dataTransfer?.files[0]);
	}}
>
	<main class="relative min-w-0 flex-1 bg-black">
		{#if route}
			{#key route}
				<canvas
					class="absolute inset-0 h-full w-full"
					{@attach (node) => world(node, route!)}
				></canvas>
			{/key}
			{#if view === 'flat'}
				<!-- As a ride's Flat view stands (RidingSurface.svelte): the Skyline
				     as a place, the world's dusk over its ridges and a meadow. The
				     lab paints that place in the 3D world's own colours, unmixed with
				     the theme's surface, as the Map's picture is (map-render.ts). -->
				<div class="flat-ground world-flat bg-surface absolute inset-0">
					<!-- A road that comes home is drawn on into its next lap, the finish marked on it: the line never stops short of the frame's edge. -->
					<Skyline
						road={flatRoad}
						{m}
						mps={playing ? kmh / 3.6 : 0}
						finishM={route.road.length}
					/>
				</div>
			{:else if view === 'map' && land}
				<div class="bg-surface absolute inset-0 p-3">
					<MapOverview {route} world={land} {m} />
				</div>
			{/if}
		{:else}
			<p
				class="text-muted absolute inset-0 grid place-items-center p-8 text-center"
			>
				Pick or drop a GPX, TCX or FIT file. It is read in this tab and goes
				nowhere.
			</p>
		{/if}
	</main>

	<aside
		class="border-edge flex w-96 shrink-0 flex-col gap-3 overflow-y-auto border-l p-4 text-sm"
	>
		<h1 class="font-display text-lg">Route lab</h1>
		<p class="text-muted">
			Dev machines only. Space plays, ← → move 50 m (Shift 500 m), C the camera,
			N the next crossing. Look round: drag to turn, wheel to zoom, right-drag
			to slide; click the plan to stand somewhere else.
		</p>
		<input
			type="file"
			accept=".gpx,.tcx,.fit"
			class="input"
			onchange={(e) => void pick(e.currentTarget.files?.[0])}
		/>
		<label class="flex items-center gap-2">
			<span class="eyebrow shrink-0">made up</span>
			<select
				class="input min-w-0 flex-1"
				value={picked}
				onchange={(e) => void shape(e.currentTarget.value)}
			>
				<option value="" disabled>Pick a road</option>
				{#each made as road (road.id)}
					<option value={road.id}>{road.label}</option>
				{/each}
			</select>
		</label>
		{#if error}<p class="text-danger" role="alert">{error}</p>{/if}

		{#if route && box && here}
			<p class="font-display" data-testid="lab-readout">
				{km(m)} / {km(route.length)} km · {Math.round(here.ele)} m · {here.grade.toFixed(
					1,
				)} %
			</p>
			<input
				type="range"
				min="0"
				max={route.length - 1}
				step="1"
				value={m}
				oninput={(e) => seek(Number(e.currentTarget.value))}
				aria-label="Place on the route"
			/>
			<div class="flex flex-wrap items-center gap-2">
				<button
					class="btn btn-sm btn-primary"
					onclick={() => (playing = !playing)}
				>
					{playing ? 'Pause' : 'Fly'}
				</button>
				{#each SPEEDS as s (s)}
					<button
						class="btn btn-sm"
						class:btn-primary={kmh === s}
						aria-pressed={kmh === s}
						onclick={() => (kmh = s)}
					>
						{s}
					</button>
				{/each}
				<span class="text-muted">km/h</span>
			</div>
			<div class="flex flex-wrap gap-2">
				{#each VIEWS as [id, label] (id)}
					<button
						class="btn btn-sm"
						class:btn-primary={view === id}
						aria-pressed={view === id}
						onclick={() => (view = id)}
					>
						{label}
					</button>
				{/each}
			</div>
			<div class="flex flex-wrap gap-2">
				{#each CAMERAS as [id, label] (id)}
					<button
						class="btn btn-sm"
						class:btn-primary={camera === id}
						aria-pressed={camera === id}
						onclick={() => setCamera(id)}
					>
						{label}
					</button>
				{/each}
			</div>
			<label class="flex items-center gap-2">
				<input
					type="checkbox"
					checked={share}
					onchange={(e) => {
						share = e.currentTarget.checked;
						void build();
					}}
				/>
				Draw a road ridden twice once (as a ride does)
			</label>

			<svg
				viewBox="{box.x} {box.z} {box.w} {box.h}"
				class="bg-surface-raised aspect-square w-full cursor-crosshair rounded"
				role="presentation"
				onclick={onPlan}
			>
				<polyline
					points={plan}
					fill="none"
					stroke="currentColor"
					stroke-width={box.w / 220}
				/>
				{#each sharedRuns as run, i (i)}
					<polyline
						points={run}
						fill="none"
						stroke="var(--color-neon)"
						stroke-width={box.w / 110}
					/>
				{/each}
				{#each crossings as c, i (i)}
					<circle
						cx={c.x}
						cy={c.z}
						r={box.w / 45}
						fill="none"
						stroke="var(--color-danger, red)"
						stroke-width={box.w / 180}
					/>
				{/each}
				<circle
					cx={here.x}
					cy={here.z}
					r={box.w / 60}
					fill="var(--color-watt)"
				/>
			</svg>
			<svg
				viewBox="0 0 1000 60"
				preserveAspectRatio="none"
				class="bg-surface-raised h-14 w-full cursor-crosshair rounded"
				role="presentation"
				onclick={(e) => {
					const rect = e.currentTarget.getBoundingClientRect();
					seek(((e.clientX - rect.left) / rect.width) * route!.length);
				}}
			>
				<polyline
					points={profile}
					fill="none"
					stroke="currentColor"
					stroke-width="1.5"
				/>
				<line
					x1={(m / route.length) * 1000}
					x2={(m / route.length) * 1000}
					y1="0"
					y2="60"
					stroke="var(--color-watt)"
					stroke-width="3"
				/>
			</svg>
			<p class="text-muted">
				Violet: drawn on an earlier pass. Red rings: the route crosses itself.
			</p>

			<h2 class="eyebrow">Crossings ({crossings.length})</h2>
			<ul class="flex flex-col gap-1">
				{#each crossings as c, i (i)}
					<li class="flex items-center gap-2">
						<span
							class="min-w-0 flex-1"
							class:text-ink={i === near}
							class:text-muted={i !== near}
						>
							{i + 1}. {km(c.a)} × {km(c.b)} km · {c.rise >= 0
								? '+'
								: ''}{c.rise.toFixed(1)} m ·
							{Math.round(c.angle)}°
						</span>
						<button class="btn btn-sm" onclick={() => seek(c.a - 80)}>
							1st
						</button>
						<button class="btn btn-sm" onclick={() => seek(c.b - 80)}>
							2nd
						</button>
					</li>
				{:else}
					<li class="text-muted">None.</li>
				{/each}
			</ul>

			<h2 class="eyebrow">Note</h2>
			<textarea
				class="input min-h-20"
				placeholder="What looks wrong here?"
				bind:value={note}></textarea>
			<pre
				class="bg-surface-raised text-muted rounded p-2 text-xs whitespace-pre-wrap">{report}</pre>
			<button class="btn btn-sm" onclick={copy}>
				{copied ? 'Copied' : 'Copy the note'}
			</button>
		{/if}
	</aside>
</div>

<style>
	/* The Flat view in the 3D world's own colours (Diorama's sky, ridges,
	   meadow and forest), unmixed with the theme's surface: the colours the
	   Map's picture is painted in. The ride's Flat view keeps its tint. */
	.world-flat {
		--color-sky-1: var(--world-dio-sky-zenith);
		--color-sky-2: color-mix(
			in oklab,
			var(--world-dio-sky-zenith),
			var(--world-dio-sky-horizon)
		);
		--color-sky-3: var(--world-dio-sky-horizon);
	}
	.world-flat :global(.fill-ridge-far) {
		fill: var(--world-px-ridge);
	}
	.world-flat :global(.fill-ridge-near) {
		fill: var(--world-px-ridge-rock);
	}
	.world-flat :global(.fill-land) {
		fill: var(--world-px-biome-meadow);
	}
	.world-flat :global(.fill-land-deep) {
		fill: var(--world-px-biome-forest);
	}
	.world-flat :global(.bg-land-deep) {
		background-color: var(--world-px-biome-forest);
	}
</style>
