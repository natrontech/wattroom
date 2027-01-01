<script module lang="ts">
	import { onShellVisibility } from '#lib/desktop.ts';

	// The desktop shell put its window away (a close to the tray): nobody is
	// looking, so the world holds. One listener for the page, however many
	// rides mount a world.
	let shellHidden = $state(false);
	onShellVisibility((visible) => (shellHidden = !visible));
</script>

<script lang="ts">
	/**
	 * The world in slot 2 (#3031, ADR-0066): the rider's ride on a road, drawn
	 * behind the docked slots, built from the road this ride carries, with
	 * your figure at the ride's own metre and nobody on it who is not there
	 * (#3663); on a session's road, the bunch around you (#3098). Where it
	 * drew everyone sits on the canvas as `data-riders`, a few times a
	 * second, which is how two screens are checked against each other. It
	 * reads the ride and writes nothing back — rendering never
	 * drives the trainer. A world that will not start, or
	 * stops, says why through `onfail`, and rideView() takes it from there
	 * (#3080). A right-click on it offers the flat road.
	 */
	import { onMount, untrack } from 'svelte';
	import { contextMenu } from '#lib/context-menu.svelte.ts';
	import { CAMERA_ASK, PHOTO_ASK, type Failure } from './ride-view';
	import { CAMERA_PRESETS, type CameraPreset } from './cameras';
	import { computerShown } from '#lib/session/computer-shown.svelte.ts';
	import type { Road } from '#lib/road/road.ts';
	import type { Route } from '#lib/road/route.ts';
	import { routeOfRoad } from './road-route';
	import { sceneOf } from './designed';
	import { mount, type CameraMode, type WorldScene } from './scene';
	import type { RideMetre } from './sim';
	import type { BunchView } from '#lib/channel/bunch-view.ts';
	import { channelConnection } from '#lib/channel/connection.svelte.ts';
	import type { RoadMate } from '#lib/channel/road-mates.ts';
	import type { PaintedGate } from '#lib/road/gates.ts';
	import { account } from '#lib/account.svelte.ts';
	import { prefersReducedMotion } from '#lib/motion/index.ts';
	import { play } from '#lib/sound/cues.ts';
	import { AMBIENCE, ambience, brookAt } from '#lib/sound/ambience.ts';
	import { linesOf } from '#lib/world/lines.ts';
	import { at, leftOf } from '#lib/road/along.ts';
	import { loadPlace, type RouteRef } from './real/load';
	import { generate, type World } from './world';
	import { dioramaLook, rideLook, worldPaint, type Paint } from './look';
	import { skyAt } from '#lib/lounge/palette.ts';
	import { weatherOf } from '#lib/lounge/state.ts';
	import { worldDiorama } from './mode';
	import { PICTURE, worldPicture, type PictureMoment } from './picture.svelte';
	import { dueToDraw, momentsFor, type RideMoments } from './ride-moments';
	import { MaxRidePhotos } from '#lib/protocol.ts';
	import { toasts } from '#lib/toast.svelte.ts';
	import WorldCredit from './WorldCredit.svelte';
	import WorldLoading from './WorldLoading.svelte';

	let {
		road,
		from,
		metre,
		bunch,
		mates,
		loop = false,
		watts,
		silent = false,
		ftp,
		progress = null,
		paused = false,
		look = 'full',
		countIn = null,
		ghosts,
		gates,
		onfail,
		onflat,
		ride,
		scout,
	}: {
		/** The road this ride rides, the way it rides it. */
		road: Road;
		/** The route it comes from: its owner's world is what stands along it, where the server has a map of it. Anyone else's, or without one, the country is invented. */
		from?: RouteRef;
		/** Where the ride has you on it, from its first sample. */
		metre: () => RideMetre;
		/** Everyone on the road with you, on a session's road. */
		bunch?: () => BunchView | null;
		/** Channel-mates free-riding this road with you, or the other racers on a race's, each at their own metre (#3117, #3778). */
		mates?: () => readonly RoadMate[];
		/** The ride laps the road, a session's or a loop's (#4261): it has no finish. */
		loop?: boolean;
		watts: number;
		/** The trainer is silent past SIGNAL_LOST_MS, the signal the panels read "—" from. */
		silent?: boolean;
		ftp: number;
		/** How far through the ride, 0–1, for the light; null when it has no known end (ADR-0072). */
		progress?: number | null;
		/** A shared screen has the focus. */
		paused?: boolean;
		/** The World control's choice (#3214): Steady's camera, Light's L1 on the quality ladder (#3295). */
		look?: 'full' | 'steady' | 'light';
		/** The count-in's seconds left and its length (#3087): the eye flies its reveal to the start arch over it. */
		countIn?: { left: number; total: number } | null;
		/** Your ghosts on a solo ride of your own road, where each is now (#3245); absent, the world has none. */
		ghosts?: () => RideMetre[];
		/** A workout's next blocks on this road (#3101), in the ride's metres. */
		gates?: () => readonly PaintedGate[];
		onfail: (why: Failure) => void;
		/** The rider asked for the flat road on this device. */
		onflat?: () => void;
		/**
		 * The ride this world draws, when it outlives the world (ADR-0093):
		 * reopened mid-ride, the world keeps its picture's moments. Absent,
		 * each world is a ride of its own.
		 */
		ride?: object;
		/** Nobody rides: a road looked over from this camera, its own page's to choose, and no pictures kept of it. */
		scout?: CameraMode;
	} = $props();

	let canvas = $state<HTMLCanvasElement>();
	let scene = $state.raw<WorldScene | null>(null);
	// Its loading line stands until the scene's first tick (UX-21).
	let drawn = $state(false);
	// It is a real country, and whose map it is gets said.
	let mapped = $state(false);
	// The frame loop reads the count-in, it is not read by a render.
	let counting: typeof countIn = null;
	$effect(() => {
		counting = countIn;
	});

	// The camera this world shows: the look's own until the rider asks for
	// one (keys 1-4, #3216) or steps on (a remote's or controller's Camera,
	// #4253), through CAMERA_ASK.
	let shown = $state<CameraPreset>(
		untrack(() => (look === 'steady' ? 'steady' : 'chase')),
	);
	$effect(() => {
		scene?.setCamera(scout ?? shown);
	});
	$effect(() => {
		if (scout) return;
		computerShown.camera = shown;
		// Said on the canvas, as its shot is: a test reads it there.
		if (canvas) canvas.dataset.camera = shown;
		return () => {
			computerShown.camera = null;
		};
	});

	// The ride's picture (#4221, #4263): drawn as this world closes, at the
	// ride's best moment once it settled, or at the moment the rider took it
	// (#4253); the last ride's is let go when the next ride's world opens.
	// Where it stands is said on the canvas, as its shot is: a capture waits
	// for it.
	const PICTURE_POLL_S = 2;
	let route: Route | null = null;
	const now = (): PictureMoment => ({ m: metre().m, p: progress, watts });

	/** The metres along the road a crowd stands at: its lines (lines.ts). */
	let crowds: number[] = [];
	/** What the ride hears where you are (#3186): the land either side of the road, what is over it, a crowd ahead, and a village you are passing. */
	function hear(world: World, road: Route, km: number, ele: number) {
		// Up in a designed road's snow it snows (designed.ts), and stops 40 m under the snowline: no flurry on and off along its edge.
		const snowline = sceneOf(world.scene)?.climate.snowline;
		if (snowline !== undefined)
			snowing = ele > snowline || (snowing && ele > snowline - 40);
		const d = km * 1000;
		// Lapped the way the world laps it (compose.ts).
		const lap =
			loop || road.loop ? ((d % road.length) + road.length) % road.length : d;
		// Scouting is looking at a road, at a pointer's speed: silent (#3186).
		if (scout) return;
		const p = at(road, lap);
		const { lx, lz } = leftOf(p.heading);
		const s = AMBIENCE.besideM;
		const under = (spans: World['tunnels']) =>
			spans.some(([from, to]) => lap >= from && lap <= to);
		ambience.hear({
			counting: !!counting,
			mps: metre().mps,
			beside: [-s, s].map((o) => world.biomeAt(p.x + lx * o, p.z + lz * o)),
			birds: !night && weather !== 'snow',
			brook: brookAt(world.waters, p.x, p.z),
			ele,
			village:
				world.villageNames.find((v) => Math.abs(v.d - lap) <= AMBIENCE.villageM)
					?.d ?? null,
			roof: under(world.tunnels)
				? 'tunnel'
				: under(world.galleries)
					? 'gallery'
					: null,
			rain: weather === 'rain',
			crowdM: Math.min(
				...crowds.map((m) => {
					const off = Math.abs(m - lap);
					return road.loop || loop ? Math.min(off, road.length - off) : off;
				}),
			),
		});
	}
	onMount(() => {
		// The pictures are a ride's: scouting leaves the last one's be.
		const moments: RideMoments = scout
			? { ridden: [], chosen: [], drawn: 0 }
			: momentsFor(ride);
		const ask = (event: Event) => {
			const preset = (event as CustomEvent<CameraPreset | undefined>).detail;
			shown =
				preset ??
				CAMERA_PRESETS[
					(CAMERA_PRESETS.indexOf(shown) + 1) % CAMERA_PRESETS.length
				];
			event.preventDefault();
		};
		// A photo is a shutter and a line (ux.md: every state change is heard
		// and seen); at the cap, the fault and the line that says where they are.
		// One line at a time: a run of photos replaces its own, never stacks
		// over the now bar.
		let said: string | null = null;
		const say = (text: string) => {
			const last = toasts.items.find((t) => t.text === said);
			if (last) toasts.dismiss(last.id);
			said = text;
			toasts.push(text, { seconds: 3 });
		};
		const photo = (event: Event) => {
			if (!scene) return;
			event.preventDefault();
			const n = worldPicture.took();
			if (n === null) {
				play('fault');
				say(
					`A ride keeps ${MaxRidePhotos} photos. They are on its page after the ride.`,
				);
				return;
			}
			moments.chosen.push(now());
			play('shutter');
			say(
				`Photo ${n} of ${MaxRidePhotos}. It is on the ride's page after the ride.`,
			);
			if (canvas) canvas.dataset.picture = 'taken';
		};
		if (!scout) {
			window.addEventListener(CAMERA_ASK, ask);
			window.addEventListener(PHOTO_ASK, photo);
		}
		// A ride whose moments are logged has settled already.
		let moving = moments.ridden.length > 0 ? PICTURE.settleS : 0;
		const picture = setInterval(() => {
			if (scout || !scene || counting || paused || metre().mps <= 0.5) return;
			moving += PICTURE_POLL_S;
			if (moving <= PICTURE.settleS) return;
			moments.ridden.push(now());
			if (canvas && !canvas.dataset.picture) canvas.dataset.picture = 'due';
		}, PICTURE_POLL_S * 1000);
		// Building holds the main thread for a moment: let the surface paint first.
		let gone = false;
		const t = setTimeout(async () => {
			try {
				// The road as it is now, with its own place: a session's may change while that comes.
				const on = road;
				const place = await loadPlace(from);
				if (gone) return;
				mapped = !!place;
				const ridden = (route = routeOfRoad(on, true, place));
				const world = generate(ridden);
				crowds = linesOf(ridden, world.arches, true).map((l) => l.m);
				if (!scout) ambience.prepare();
				const paint = worldPaint(canvas!.parentElement ?? document.body);
				dioramaPaint = worldDiorama() ? paint : null;
				scene = mount(canvas!, {
					route,
					world,
					style: dioramaPaint
						? dioramaLook(dioramaPaint, { night, weather: (dressed = weather) })
						: rideLook(paint),
					watts,
					ftp,
					metre,
					bunch,
					mates,
					loop,
					countIn: () => counting,
					ghosts,
					gates,
					camera: scout ?? shown,
					light: look === 'light',
					steady: () => prefersReducedMotion.current || look === 'steady',
					onCue: scout ? undefined : play,
					// Your kit is keyed by who you are, solo or in a bunch: the crew sees the one you see.
					youId: account.me?.id,
					// In Diorama 3D everyone rides as they sit in the cozy room.
					loungeLook: (id) =>
						id === account.me?.id
							? account.me?.loungeLook
							: channelConnection.current?.live.tick?.roster.find(
									(r) => r.id === id,
								)?.loungeLook,
					// The theme's neon as the world resolves it, for the coach's chevron.
					neon: paint('color-neon'),
					// When, at what speed, and where: two screens read a moment apart still compare.
					onTick: (hud) => {
						drawn = true;
						hear(world, ridden, hud.km, hud.ele);
						if (hud.shot) canvas!.dataset.shot = hud.shot;
						else delete canvas!.dataset.shot;
						canvas!.dataset.riders = JSON.stringify({
							t: Date.now(),
							mps: hud.kmh / 3.6,
							riders: hud.riders.map((r) => ({
								id: r.id,
								d: Math.round(r.d * 10) / 10,
								v: Math.round(r.v * 10) / 10,
								lane: Math.round(r.lane * 100) / 100,
							})),
						});
					},
					onFail: onfail,
					// The quality ladder's rung (#3295), said on the canvas as its shot is: a test reads it there.
					onRung: (rung, why) => {
						canvas!.dataset.rung = `L${rung}`;
						canvas!.dataset.rungWhy = why;
					},
				});
			} catch (err) {
				console.error('world: slot 2 did not start', err);
				onfail('build-failed');
			}
		}, 40);
		return () => {
			gone = true;
			window.removeEventListener(CAMERA_ASK, ask);
			window.removeEventListener(PHOTO_ASK, photo);
			clearTimeout(t);
			clearInterval(picture);
			ambience.stop();
			const closing = scene;
			scene = null;
			const due = dueToDraw(
				moments,
				route && (loop ? { ...route, loop } : route),
			);
			// One at a time: each picture is the closing world's renderer.
			if (closing && due.length > 0)
				void worldPicture
					.drawAll(
						due.map(({ n, at }) => ({ n, shoot: () => closing.picture(at) })),
					)
					.finally(() => closing.dispose());
			else closing?.dispose();
		};
	});

	// Diorama's sky (look.ts): night by the rider's own hour as the room's window
	// has it, read once a ride; the weather of the room this rider's call is in,
	// clear without one. The weather redresses the world as it changes.
	const night = skyAt(new Date().getHours()) === 'night';
	const roomLounge = $derived(
		(channelConnection.call?.live ?? channelConnection.current?.live)?.tick
			?.lounge,
	);
	let snowing = $state(false);
	const weather = $derived.by(() => {
		const room = roomLounge ? weatherOf(roomLounge) : 'clear';
		return room === 'clear' && snowing ? 'snow' : room;
	});
	let dioramaPaint: Paint | null = null;
	let dressed = '';
	$effect(() => {
		const w = weather;
		if (!scene || !dioramaPaint || w === dressed) return;
		dressed = w;
		scene.setStyle(dioramaLook(dioramaPaint, { night, weather: w }));
	});
	$effect(() => scene?.setWatts(watts));
	$effect(() => scene?.setProgress(progress));
	$effect(() => scene?.setSilent(silent));
	$effect(() => scene?.hold('displaced', paused));
	$effect(() => scene?.hold('shell', shellHidden));
</script>

<canvas
	bind:this={canvas}
	{@attach contextMenu(() =>
		onflat
			? [{ label: 'Ride the flat road on this device', onSelect: onflat }]
			: [],
	)}
	class="block h-full w-full"
	class:invisible={paused}
	aria-hidden="true"
></canvas>
{#if !drawn}<WorldLoading />{/if}
{#if mapped && drawn}<WorldCredit />{/if}
