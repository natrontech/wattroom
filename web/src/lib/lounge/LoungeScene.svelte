<script lang="ts">
	// The lounge (ADR-0094): the room a voice channel is while the cozy room
	// is on (#4305). The page decides when it shows (#4302); this draws it to
	// fill the page, at the biggest whole pixel the height allows, in the
	// rider's theme. Everyone in the call is in it, with their name and marks
	// hung under them here in the page. A screen too narrow for the room pans
	// across it. House radio is queued on the deck like a track and
	// HouseRadioDeck plays it.
	import { tick, untrack, type Snippet } from 'svelte';
	import { rideRoom } from '#lib/channel/ride-room.svelte.ts';
	import Disc3 from '@lucide/svelte/icons/disc-3';
	import SkipForward from '@lucide/svelte/icons/skip-forward';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import Bike from '@lucide/svelte/icons/bike';
	import Drum from '@lucide/svelte/icons/drum';
	import MicOff from '@lucide/svelte/icons/mic-off';
	import ScreenShare from '@lucide/svelte/icons/screen-share';
	import Video from '@lucide/svelte/icons/video';
	import WifiOff from '@lucide/svelte/icons/wifi-off';
	import { useChannel } from '#lib/channel/context.ts';
	import { channelConnection } from '#lib/channel/connection.svelte.ts';
	import { playheadAt } from '#lib/channel/playhead.ts';
	import { awayState } from '#lib/away.ts';
	import {
		MENU_HINT,
		contextMenu,
		openMenu,
		type MenuEntry,
	} from '#lib/context-menu.svelte.ts';
	import { serverNow } from '#lib/server-clock.ts';
	import type { LoungeOp } from '#lib/protocol.ts';
	import { goto } from '$app/navigation';
	import { sessionPath } from '#lib/channel/address.ts';
	import { device } from '#lib/device.svelte.ts';
	import { crewLive } from '#lib/nav/crew-live.svelte.ts';
	import { fetchPins } from '#lib/pins/pins.ts';
	import { presence } from '#lib/presence.svelte.ts';
	import { NO_MEMORY, fetchRoomMemory } from '#lib/lounge/memory.ts';
	import { mixer } from '#lib/sound/mixer.svelte.ts';
	import { prefersReducedMotion } from '#lib/motion/index.ts';
	import { fnv } from '#lib/world/loadout.ts';
	import { radioHeard } from '#lib/lounge/radio-heard.svelte.ts';
	import LookEditor from '#lib/lounge/LookEditor.svelte';
	import { sceneLoop } from '#lib/lounge/scene-loop.ts';
	import {
		KEY_NAMES,
		STYLE_NAMES,
		drumsIn,
		positionAt,
	} from '#lib/lounge/station.ts';
	import {
		MOODS,
		RADIO_PICKS,
		moodOf,
		nextWeather,
		crateOf,
		radioPickOf,
		skipShift,
		stationPick,
		weatherOf,
		type Mood,
		type RadioPick,
	} from '#lib/lounge/state.ts';
	import { recordAt, shelfOf } from '#lib/lounge/records.ts';
	import { cooled, crewOf, newWalks, walk } from '#lib/lounge/figures.ts';
	import {
		ADVENT_GIFTS,
		BITES,
		breadLost,
		catAt,
		cuckooing,
		dayOf,
		giftOf,
		keyOf,
		discoOn,
		flybyAt,
		fondueNight,
		momentOf,
		owlHours,
		pizzaNight,
		seasonOf,
		VISITOR_STAY_SEC,
		VISITORS,
		visitorAt,
		type Day,
		type Visitor,
	} from '#lib/lounge/moments.ts';
	import {
		GOLD_TAPS,
		bitesOn,
		feed,
		gild,
		goldOn,
		newPolaroid,
		takeBite,
	} from '#lib/lounge/today.ts';
	import Album from '#lib/lounge/Album.svelte';
	import ArcadeGame from '#lib/lounge/ArcadeGame.svelte';
	import Furnish from '#lib/lounge/Furnish.svelte';
	import Logbook from '#lib/lounge/Logbook.svelte';
	import NotebookPen from '@lucide/svelte/icons/notebook-pen';
	import Flame from '@lucide/svelte/icons/flame';
	import { levelFromXp } from '#lib/level.ts';
	import { play } from '#lib/sound/cues.ts';
	import type { CueId } from '#lib/sound/cue-catalogue.ts';
	import { enter, exit } from '#lib/motion/transitions.ts';
	import {
		CHEER_SEC,
		cheerWords,
		cheersOf,
		type Cheer,
		type SeenStanding,
	} from '#lib/lounge/standing.ts';
	import Armchair from '@lucide/svelte/icons/armchair';
	import {
		MOMENT_NOTES,
		VISITOR_NOTES,
		fetchAlbum,
		saveSighting,
		sighted,
		type Sighting,
	} from '#lib/lounge/album.ts';
	import { throttle } from '#lib/lounge/throttle.ts';
	import { zurichDate } from '#lib/lounge/zurich.ts';
	import { toasts } from '#lib/toast.svelte.ts';
	import type { LiveRider } from '#lib/channel/types.ts';
	import Beer from '@lucide/svelte/icons/beer';
	import BookOpen from '@lucide/svelte/icons/book-open';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import Gamepad2 from '@lucide/svelte/icons/gamepad-2';
	import Goal from '@lucide/svelte/icons/goal';
	import { pairInitials } from '#lib/lounge/memory.ts';
	import type { Tab } from '#lib/lounge/arcade-pick.ts';
	import { play as playCue } from '#lib/sound/cues.ts';
	import Hand from '@lucide/svelte/icons/hand';
	import PartyPopper from '@lucide/svelte/icons/party-popper';
	import PersonStanding from '@lucide/svelte/icons/person-standing';
	import Shirt from '@lucide/svelte/icons/shirt';
	import Sofa from '@lucide/svelte/icons/sofa';
	import { palette } from '#lib/palette.svelte.ts';
	import { LOUNGE, applyLoungeTheme, skyAt } from '#lib/lounge/palette.ts';
	import { drawBack, forgetWalls, shadeFor } from '#lib/lounge/draw-room.ts';
	import { forgetBikes } from '#lib/lounge/draw-people.ts';
	import { forgetBackdrops } from '#lib/lounge/draw-window.ts';
	import { fitOf } from '#lib/lounge/fit.ts';
	import {
		SCENE_H,
		SCENE_W,
		ARCADE_SEAT,
		DOING_WORDS,
		acts,
		hintOf,
		type HintState,
		type TableOffer,
		placeAt,
		wallScreen,
		type Crew,
		type Doing,
		drawScene,
		BURST_SEC,
		GLINT_SEC,
		hasFront,
		middleOf,
		spotAt,
		tagsOf,
		type Heart,
		type SceneInput,
	} from '#lib/lounge/scene.ts';

	let {
		menuOf,
		screen,
	}: {
		menuOf: (id: string) => MenuEntry[];
		/** What is shared: on the wall at this height, or at 0 above the room. */
		screen?: Snippet<[number]>;
	} = $props();

	/** The fewest rows a room at scale s draws: the stage, and under it the room's bar in page pixels. */
	const rowsAt = (s: number) => SCENE_H + Math.ceil(barRoom / s);
	/** How fast the room may darken or brighten, per second: a lamp flipped on and off quickly fades instead of flashing (WCAG 2.3.1). */
	const SHADE_RATE = 0.3;
	/** How long the first frame waits for the channel's first tick at most. */
	const FIRST_FRAME_WAIT_MS = 1500;
	/** The narrowest box whose bar goes on the wall, clear of the view switcher. */
	const BAR_TOP_W = 900;
	/** How long a tap's hint stays, and half its widest. */
	const TAP_HINT_MS = 2000;
	const TAP_HALF_W = 112;
	const KONAMI = [
		'ArrowUp',
		'ArrowUp',
		'ArrowDown',
		'ArrowDown',
		'ArrowLeft',
		'ArrowRight',
		'ArrowLeft',
		'ArrowRight',
		'b',
		'a',
	];

	const channel = useChannel();
	const live = $derived(channelConnection.call?.live);
	const deck = $derived(live?.tick?.jukebox);
	const lounge = $derived(live?.tick?.lounge);
	const station = $derived(channel.address.crew);
	const seed = $derived(fnv(station));

	const onAir = $derived(!!deck?.current?.radio);
	/** House radio's style, picked in its crate for everyone; '' is records. */
	const pick = $derived(radioPickOf(lounge));
	/** How far the channel skipped house radio ahead, and the stove's slower tunes. */
	const shift = $derived(lounge?.radioShiftMs ?? 0);
	const fire = $derived(!!lounge?.fire);
	const mood = $derived(moodOf(lounge));

	let boxW = $state(0);
	let boxH = $state(0);
	let placeH = $state(0);
	/** The room's bar along its bottom, measured (on a phone it wraps to two lines), and its 4 px off the edge. */
	let barH = $state(0);
	const bar = $derived((barH || 24) + 4);
	// In whole pixels of the screen: at 125 % a room pixel of 3 would be
	// 3.75, and every fourth row a pixel short.
	let dpr = $state(1);
	// A picture on the wall takes the room a whole pixel down: the same floor,
	// and the rows that win grow the wall. Under 3 it would be under 200 px
	// tall, YouTube's floor, so it hangs above the room instead. Read from
	// the whole place, which a picture above the room does not change.
	const placeFit = $derived(fitOf(boxW, placeH, dpr, bar, false));
	const cinema = $derived(!!screen && placeFit >= 3);
	// A wide screen hangs the bar on the wall's top left, clear of the front
	// row, so the room takes the height the bar took: 1440 × 900 draws at 3.
	const barTop = $derived(!cinema && boxW >= BAR_TOP_W);
	const barRoom = $derived(barTop ? 0 : bar);
	// Otherwise the whole room shows, its front row above the bar (fit.ts).
	const scale = $derived(
		cinema
			? Math.max(1, Math.round((placeFit - 1) * dpr)) / dpr
			: fitOf(boxW, boxH, dpr, barRoom),
	);
	const roomW = $derived(Math.max(SCENE_W, Math.floor(boxW / scale)));
	const roomH = $derived(
		Math.max(rowsAt(scale), Math.floor((cinema ? placeH : boxH) / scale)),
	);
	// Read by the frame on every tick, outside the effect that starts the loop.
	let size = { w: SCENE_W, h: SCENE_H + 32, cinema: false };
	$effect(() => {
		size = { w: roomW, h: roomH, cinema };
	});

	/** Where each figure sits, so a join or a leave moves nobody else. */
	const kept = new Map<string, number>();
	const crew = $derived(
		crewOf(
			channel.riders,
			0,
			roomW,
			roomH,
			undefined,
			undefined,
			cinema,
			kept,
			atTable(),
		),
	);
	const tags = $derived(tagsOf(crew, roomW, roomH, cinema));
	/** Who walks to their place, and who is on the way now: their name shows once they are there. */
	const walks = newWalks();
	let walkers = $state<string[]>([]);
	const byId = $derived(new Map(channel.riders.map((r) => [r.id, r])));
	/** Where the canvas's top sits in the box: above it when the box is too short. */
	const top = $derived(boxH - roomH * scale);

	let canvas = $state<HTMLCanvasElement | null>(null);
	let pan = $state<HTMLElement | null>(null);
	let wall = $state('');
	let hearts: Heart[] = [];
	let catAwakeUntil = 0;
	let cuckooUntil = 0;
	let mugUntil = 0;
	let scratchUntil = 0;
	let fishUntil = 0;
	let bloomUntil = 0;
	/** Today's calendar, and what this screen did with it (today.ts). */
	let day: Day = dayOf(new Date());
	let bites = bitesOn(day.key);
	let gold = goldOn(day.key);
	let fishTaps: number[] = [];
	/** When a new polaroid started dropping onto the corkboard, and how long it takes. */
	let slideAt = -Infinity;
	const SLIDE_SEC = 1.2;
	/** What the table offers a click today: the marmite, the fondue, a breakfast with a bite left. */
	const offer = (): TableOffer =>
		day.escalade
			? smashedToday()
				? ''
				: 'marmite'
			: fondueNight(roomDate)
				? 'fondue'
				: pizzaNight(roomDate)
					? ''
					: day.breakfast && bites < BITES[day.breakfast]
						? day.breakfast
						: '';
	/** The advent doors open for everyone, through this day of December. */
	const opened = () => {
		const at = lounge?.advent ?? '';
		return at.slice(0, 8) === day.key.slice(0, 8) ? Number(at.slice(8)) : 0;
	};
	const smashedToday = () =>
		!!lounge?.smashedAt && keyOf(zurichDate(lounge.smashedAt)) === day.key;
	/** Today's door while it is still shut, else 0. */
	const shutDoor = () => (day.advent > opened() ? day.advent : 0);
	/** The last dip into the fondue, on the scene's clock. */
	let dip = { at: -Infinity, lost: false };
	const DIP_SEC = 1.5;
	/** Where the table and the advent calendar's middle stand, for a cue's pan. */
	const TABLE_X = 160;
	function dipped(name: string, seq: number) {
		dip = { at: clock, lost: breadLost(seq) };
		ring(
			`dip ${seq}`,
			dip.lost ? 'fault' : 'poke',
			TABLE_X,
			dip.lost ? `${name} loses the bread` : `${name} dips the bread`,
			0,
		);
		if (dip.lost)
			toasts.push(
				`${name} lost the bread in the fondue and owes the next round.`,
			);
	}
	/** The marmite breaking is heard on every screen that saw it whole. */
	let smashSeen: number | undefined;
	$effect(() => {
		const at = lounge?.smashedAt ?? 0;
		if (smashSeen !== undefined && at > smashSeen) {
			ring('marmite', 'cheer', TABLE_X, 'The marmite is smashed');
			toasts.push('The marmite is smashed: marzipan for everyone.');
		}
		smashSeen = at;
	});
	/** A door opened on any screen is heard on every screen. */
	let doorSeen: number | undefined;
	$effect(() => {
		const n = opened();
		if (doorSeen !== undefined && n > doorSeen)
			ring('advent', 'equip', TABLE_X, `Door ${n} is open`);
		doorSeen = n;
	});
	let arcadeUntil = 0;
	let waveAt = -Infinity;
	let clock = 0;
	let shade = -1;
	let nowPlaying = $state('');
	/** Your look's editor is open: you clicked yourself. */
	let dressing = $state(false);
	let styleNow = $state<keyof typeof STYLE_NAMES>('lofi');

	// Before the loop's effect, so the first frame is already in the theme.
	$effect(() => {
		if (applyLoungeTheme(palette.active)) {
			forgetWalls();
			forgetBackdrops();
			forgetBikes();
		}
		wall = LOUNGE.wall;
	});

	/** Which sides of a room wider than the screen have more of it to pan to. */
	let pans = $state({ left: false, right: false });
	function panned() {
		if (!pan) return;
		pans = {
			left: pan.scrollLeft > 2,
			right: pan.scrollLeft + pan.clientWidth < pan.scrollWidth - 2,
		};
	}

	// A room wider than the screen opens on its middle, the sofa and the bike.
	$effect(() => {
		const over = roomW * scale - boxW;
		const el = pan;
		if (!el) return;
		void tick().then(() => {
			if (over > 0) el.scrollLeft = over / 2;
			panned();
		});
	});

	function music(): Pick<SceneInput, 'playing' | 'beat' | 'pulsing' | 'disco'> {
		const current = deck?.current;
		// Records carry no tempo to dance to.
		if (current?.radio && crateOf(pick))
			return { playing: deck!.playing, beat: 0, pulsing: false, disco: false };
		if (current?.radio) {
			const p = positionAt(
				station,
				(serverNow() + shift) / 1000,
				stationPick(pick),
				fire,
			);
			return {
				playing: deck!.playing,
				beat: p.beat,
				pulsing: deck!.playing && drumsIn(p.tune, p.section),
				disco: deck!.playing && discoOn(p.section, p.tune.slot),
			};
		}
		if (current) {
			const bpm = current.bpm ?? 0;
			const at = playheadAt(deck!, serverNow());
			return {
				playing: deck!.playing,
				beat: (at * bpm) / 60,
				pulsing: deck!.playing && bpm > 0,
				disco: false,
			};
		}
		return { playing: false, beat: 0, pulsing: false, disco: false };
	}

	/** The chalkboard's two lines: when the crew's next plan starts. */
	const chalked = $derived.by(() => {
		const at = channel.plan?.startsAt;
		if (!at) return undefined;
		const when = new Date(at);
		const today = when.toDateString() === new Date().toDateString();
		return {
			day: today
				? 'TODAY'
				: when.toLocaleDateString('en', { weekday: 'short' }).toUpperCase(),
			time: when.toLocaleTimeString('en-GB', {
				hour: '2-digit',
				minute: '2-digit',
			}),
		};
	});
	/** The crew's session running now, if any: the laptop shows it. */
	const running = $derived(
		crewLive.crews.find((c) => c.id === station)?.sessions?.[0],
	);
	/** How many notes the corkboard holds: the crew's pins. */
	let pins = $state(0);
	/** What the room remembers of the crew (memory.ts). */
	let memory = $state(NO_MEMORY);
	const readPins = () => {
		const crew = station;
		void fetchPins(crew).then((res) => {
			if (res.ok && crew === station) pins = res.data.length;
		});
	};
	/** Read the room's memory again: a new score or rug shows at once. */
	const reread = () => {
		const crew = station;
		void fetchRoomMemory(crew).then((seen) => {
			if (crew !== station) return;
			if (seen !== NO_MEMORY && newPolaroid(crew, seen.sessions)) {
				slideAt = clock;
				play('shutter');
			}
			memory = seen;
		});
	};
	$effect(() => {
		void station;
		untrack(() => {
			readPins();
			reread();
		});
	});
	// A lobby ping comes with every join, leave and mic in the crew, so the
	// wall reads again at most every few seconds: a pin pinned elsewhere
	// reaches the corkboard without anyone reopening the room. The memory's
	// three reads wait longer, and come at once when a session starts or ends.
	const pinsLater = throttle(readPins, 5_000);
	const memoryLater = throttle(reread, 30_000);
	let pingSeen = presence.version;
	$effect(() => {
		const version = presence.version;
		untrack(() => {
			if (version === pingSeen) return;
			pingSeen = version;
			pinsLater.call();
			memoryLater.call();
		});
	});
	$effect(() => () => {
		pinsLater.stop();
		memoryLater.stop();
	});
	let sessionSeen: string | undefined;
	$effect(() => {
		const now = running?.id ?? '';
		untrack(() => {
			if (sessionSeen !== undefined && now !== sessionSeen) reread();
			sessionSeen = now;
		});
	});

	const crewName = $derived(
		crewLive.crews.find((c) => c.id === station)?.name ?? '',
	);
	let furnishing = $state(false);

	/** Bergpreis: you go and stand at the cabinet, and come back after. */
	let gaming = $state(false);
	let arcadeTab = $state<Tab | undefined>();
	let seatBefore = 0;
	/** Töggeli: the match at the table, and challenges to or from you. */
	const youId = $derived(channel.riders.find((r) => r.you)?.id);
	const table = $derived(live?.table ?? null);
	const players = $derived(
		table ? pairInitials(table.leftName, table.rightName) : ['', ''],
	);
	const invites = $derived(live?.invites ?? []);
	const challenged = $derived(invites.find((i) => i.to === youId));
	const others = $derived(
		channel.riders
			.filter((r) => !r.you)
			.map((r) => ({ id: r.id, name: r.name })),
	);
	// A challenge to you gets a sound as well as the banner.
	let heardInvite = '';
	$effect(() => {
		const key = challenged ? `${challenged.from}:${challenged.until}` : '';
		untrack(() => {
			if (key && key !== heardInvite) playCue('poke');
			heardInvite = key;
		});
	});
	/** The cabinet's games as the logbook lists your bests. */
	const GAMES_LISTED = [
		['bergpreis', 'Bergpreis'],
		['feedzone', 'Feed zone'],
		['darts', 'Darts'],
		['toeggeli', 'Töggeli'],
	] as const;
	/** What the km stone says, on a hover and a tap. */
	const stoneSays = $derived(
		memory.boardMetres > 0
			? `${Math.round(memory.boardMetres / 1000).toLocaleString('de-CH')} km ridden in this crew's sessions, by the riders on its weekly board.`
			: 'The km stone counts km ridden in this crew’s sessions by riders on its weekly board. Switch “include me” on under Members to count yours.',
	);
	/** Who stands at the Töggeli table: a match's two players, until it clears. */
	function atTable() {
		return table ? [table.left, table.right] : [];
	}
	function openToeggeli() {
		arcadeTab = 'toeggeli';
		playGame();
	}
	function playGame() {
		arcadeUntil = clock + 8;
		seatBefore = channel.riders.find((r) => r.you)?.seat ?? 0;
		live?.room({ seat: ARCADE_SEAT });
		gaming = true;
	}
	function leaveGame() {
		// Closing the arcade walks away from your match, so it cannot score on.
		const you = channel.riders.find((r) => r.you)?.id;
		if (
			table &&
			table.phase !== 'over' &&
			you &&
			(table.left === you || table.right === you)
		)
			live?.toeggeli({ op: 'leave' });
		gaming = false;
		arcadeTab = undefined;
		live?.room({ seat: seatBefore });
	}

	// A new 1'000 km plate on the km stone: a glint, confetti, a fanfare and
	// a toast, once on each screen. A screen new to the crew only notes the
	// plates already there.
	let plateAt = -Infinity;
	$effect(() => {
		const plates = Math.floor(memory.boardMetres / 1e6);
		const crew = station;
		if (memory === NO_MEMORY) return;
		untrack(() => {
			const key = `wattroom.lounge.plates.v1.${crew}`;
			let was: number | undefined;
			try {
				const kept = localStorage.getItem(key);
				was = kept === null ? undefined : Number(kept);
				localStorage.setItem(key, String(plates));
			} catch {
				return;
			}
			if (was === undefined || plates <= was) return;
			plateAt = burstAt = clock;
			play('fanfare', {
				say: `${(plates * 1000).toLocaleString('de-CH')} km together`,
			});
			toasts.push(
				`${(plates * 1000).toLocaleString('de-CH')} km together. A new plate on the km stone.`,
			);
		});
	});

	/** The crew's album of visitors: what it has seen, and when. */
	let album = $state<Sighting[]>([]);
	let albumLoaded = false;
	let browsing = $state(false);
	/** Visitors seen: the album's moments are not among them. */
	const albumSeen = $derived(
		album.filter((s) => VISITORS.some((v) => v === s.kind)).length,
	);
	$effect(() => {
		const crew = station;
		albumLoaded = false;
		void fetchAlbum(crew).then((seen) => {
			if (crew !== station) return;
			album = seen;
			albumLoaded = true;
		});
	});
	/** A visitor on screen: the first time, it goes in the album. */
	function noteVisitor(kind: Visitor): boolean {
		if (!albumLoaded || album.some((s) => s.kind === kind)) return false;
		album = [...album, { kind, seenAt: new Date().toISOString() }];
		void saveSighting(station, kind);
		toasts.push(`New in the album: ${VISITOR_NOTES[kind].name}.`);
		play('summit', { say: `New in the album: ${VISITOR_NOTES[kind].name}` });
		return true;
	}

	/** Your logbook is open: you tapped the book on the desk. */
	let reading = $state(false);

	/**
	 * Who is celebrating a level or a week of rider streak, and since when on
	 * the scene's clock (standing.ts). The roster's numbers move when a ride
	 * saves; what this room saw first never celebrates.
	 */
	let cheering = $state<{ cheer: Cheer; at: number }[]>([]);
	const standingSeen: SeenStanding = new Map();
	$effect(() => {
		const riders = channel.riders;
		untrack(() => {
			const fresh = cheersOf(standingSeen, riders);
			if (!fresh.length) return;
			const ids = new Set(fresh.map((c) => c.id));
			cheering = [
				...cheering.filter((c) => !ids.has(c.cheer.id)),
				...fresh.map((cheer) => ({ cheer, at: clock })),
			];
			play(fresh.some((c) => c.level !== undefined) ? 'fanfare' : 'summit');
		});
	});
	/** Who dances right now: a cheer of theirs, unless they are doing something else. */
	const dancing = (riders: LiveRider[]) => {
		const toasting = clock - proschtAt < PROSCHT_SEC;
		if (!cheering.length && !toasting) return riders;
		return riders.map((r) =>
			r.emote
				? r
				: cheering.some((c) => c.cheer.id === r.id)
					? { ...r, emote: 'dance' }
					: toasting
						? { ...r, emote: 'cheers' }
						: r,
		);
	};

	/** Who rode a frame ago, and who keeps a towel on until when (figures.ts). */
	let ridingSeen: Set<string> = new Set();
	let coolingUntil: Map<string, number> = new Map();
	/** The room's clock in Zurich (zurich.ts), worked out once a second. */
	let roomSecond = -1;
	let roomDate = new Date();

	function frame(g: CanvasRenderingContext2D, dt: number, still: boolean) {
		// The clock runs either way: reduced motion holds the picture, not time,
		// so a heart or an awake cat still passes.
		clock += dt;
		const riders = channel.riders;
		const off = cooled(riders, ridingSeen, coolingUntil, clock);
		ridingSeen = off.riding;
		coolingUntil = off.until;
		// The wall clock keeps the viewer's hour; the sky, the visitors and the
		// calendar keep Zurich's, so every screen sees the same window.
		const here = new Date();
		const sec = serverNow() / 1000;
		if (Math.floor(sec) !== roomSecond) {
			roomSecond = Math.floor(sec);
			roomDate = zurichDate(roomSecond * 1000);
		}
		const now = roomDate;
		const today = dayOf(now, sec);
		if (today.key !== day.key) {
			bites = bitesOn(today.key);
			gold = goldOn(today.key);
		}
		day = today;
		// A mood brings its own sky; otherwise the window keeps Zurich's hour.
		const sky = mood ? MOODS[mood].sky : skyAt(now.getHours());
		const lampOn = !lounge?.lampOff;
		const dark = shadeFor(lampOn, sky, fire);
		shade =
			still || shade < 0
				? dark
				: shade +
					Math.max(-SHADE_RATE * dt, Math.min(SHADE_RATE * dt, dark - shade));
		if (cheering.some((c) => clock - c.at >= CHEER_SEC))
			cheering = cheering.filter((c) => clock - c.at < CHEER_SEC);
		const seated = crewOf(
			dancing(riders),
			still ? 0 : clock,
			size.w,
			size.h,
			new Set(coolingUntil.keys()),
			{ sec, music: !!deck?.playing },
			size.cinema,
			kept,
			atTable(),
		);
		// Reduced motion puts everyone in their place at once.
		const drawn = still
			? seated
			: walk(seated, walks, clock, `${size.w}x${size.h}:${size.cinema}`);
		const going = drawn.walking?.map((w) => w.f.id) ?? [];
		if (going.join() !== walkers.join()) walkers = going;
		watchEmotes(riders);
		noteDoing(seated, sec);
		const visitor = visitorAt(seed, sec, {
			sky,
			weather: weatherOf(lounge),
			lampOn,
			moment: momentOf(now),
			season: seasonOf(now),
			pizza: pizzaNight(now),
			christmasEve: day.christmasEve,
			sleigh: opened() >= 24,
		});
		const seen = !!visitor && sighted(visitor, size.cinema);
		if (visitor && seen && !noteVisitor(visitor.kind))
			ring(
				`visitor ${visitor.kind}`,
				visitor.kind === 'cow' ? 'cowbell' : 'join',
				160,
				VISITOR_NOTES[visitor.kind].name,
				VISITOR_STAY_SEC,
			);
		if (cuckooing(here.getMinutes(), here.getSeconds()))
			ring('hour', 'cuckoo', CLOCK_X, 'The cuckoo clock', 60);
		const input: SceneInput = {
			...size,
			visitor,
			t: clock,
			still,
			sky,
			weather: weatherOf(lounge),
			lampOn,
			crew: drawn,
			...music(),
			...(mood === 'arcade' && { disco: true }),
			fire,
			cat: catAt(seed, sec),
			catAwake: clock < catAwakeUntil,
			hearts,
			cheers: cheering.flatMap(({ cheer, at }) => {
				const tag = tags.find((t) => t.id === cheer.id);
				return tag ? [{ x: tag.x, y: tag.head, born: at }] : [];
			}),
			hours: here.getHours(),
			minutes: here.getMinutes(),
			cuckoo:
				cuckooing(here.getMinutes(), here.getSeconds()) || clock < cuckooUntil,
			shade,
			flyby: flybyAt(seed, sec, running?.riders.length ?? 0),
			mugDown: clock < mugUntil,
			scratch: clock < scratchUntil,
			season: seasonOf(now),
			waveAt,
			radio: pick,
			fishJump: clock < fishUntil,
			bloom: clock < bloomUntil,
			arcade: clock < arcadeUntil || mood === 'arcade',
			pizza: pizzaNight(now),
			fondue: fondueNight(now),
			moment: momentOf(now),
			club: {
				plan: chalked,
				pins,
				live: running?.riders.length ?? 0,
				...memory,
				initial: (crewName[0] ?? 'W').toUpperCase(),
			},
			owl: owlHours(now.getHours()),
			day,
			today: {
				bites,
				gold,
				slide:
					clock - slideAt < SLIDE_SEC
						? (clock - slideAt) / SLIDE_SEC
						: undefined,
				dip:
					clock - dip.at < DIP_SEC
						? { f: (clock - dip.at) / DIP_SEC, lost: dip.lost }
						: undefined,
			},
			opened: opened(),
			smashed: smashedToday(),
			unlit: !lit,
			glint:
				glintFrom !== undefined && clock - glintFrom < GLINT_SEC
					? clock - glintFrom
					: undefined,
			looking: seen,
			burst: clock - burstAt < BURST_SEC ? clock - burstAt : undefined,
			plate: clock - plateAt < BURST_SEC ? clock - plateAt : undefined,
			toeggeli: table,
		};
		drawScene(g, input);
		if (!lastInput) {
			bakeWhenIdle();
			glintFrom = firstVisit() ? clock + 1 : undefined;
		}
		lastInput = input;
	}

	// The room's first frame waits for the channel's first tick and a paint
	// after it, so the roster shows before the room is drawn. A channel that
	// never ticks still gets its room.
	let ready = $state(false);
	$effect(() => {
		if (ready) return;
		const late = window.setTimeout(() => (ready = true), FIRST_FRAME_WAIT_MS);
		if (!live?.tick) return () => clearTimeout(late);
		let timer = 0;
		const raf = requestAnimationFrame(
			() => (timer = window.setTimeout(() => (ready = true))),
		);
		return () => {
			clearTimeout(late);
			cancelAnimationFrame(raf);
			clearTimeout(timer);
		};
	});

	// Every screen hears a flip of the room when the tick brings it; the
	// first state it sees is the room as it was, and silent.
	let flipsSeen: string[] | undefined;
	$effect(() => {
		const now = [String(!!lounge?.lampOff), weatherOf(lounge), String(fire)];
		if (!ready) return;
		untrack(() => {
			const was = flipsSeen;
			flipsSeen = now;
			if (!was) return;
			// A mood flips several at once: one sound for it.
			if (was[0] !== now[0]) flipped('lamp');
			else if (was[1] !== now[1]) flipped('window');
			else if (was[2] !== now[2]) flipped('stove');
		});
	});

	// The first frame draws the room unlit, and the light bakes when the page
	// is idle after it: drawBack keeps the lit room for the next frame.
	let lit = false;
	let lastInput: SceneInput | undefined;

	/** When this screen's first visit glints start, a second after the room shows. */
	let glintFrom: number | undefined;
	const GLINTED = 'wattroom.lounge.glinted.v1';
	function firstVisit(): boolean {
		try {
			if (localStorage.getItem(GLINTED)) return false;
			localStorage.setItem(GLINTED, '1');
			return true;
		} catch {
			return false;
		}
	}
	function bakeWhenIdle() {
		const bake = () => {
			if (lastInput) {
				const { ox, oy } = middleOf(lastInput.w, lastInput.h, lastInput.cinema);
				const scratch = document.createElement('canvas').getContext('2d');
				if (scratch) drawBack(scratch, { ...lastInput, unlit: false }, ox, oy);
			}
			lit = true;
		};
		if ('requestIdleCallback' in window)
			requestIdleCallback(bake, { timeout: 500 });
		else setTimeout(bake, 50);
	}

	// Reduced motion holds a frame a second, so who sits where and the lamp
	// still follow the channel.
	$effect(() => {
		if (!canvas || !ready) return;
		const target = canvas;
		const still = prefersReducedMotion.current;
		return untrack(() =>
			sceneLoop(target, (g, dt) => frame(g, dt, still), still),
		);
	});

	$effect(() => {
		if (!onAir) {
			nowPlaying = '';
			return;
		}
		const say = () => {
			const at = (serverNow() + shift) / 1000;
			const crate = crateOf(pick);
			if (crate) {
				const { record } = recordAt(station, at, shelfOf(crate));
				nowPlaying = `“${record.title}” · ${record.artist}`;
				return;
			}
			const p = positionAt(station, at, stationPick(pick), fire);
			nowPlaying = `“${p.tune.name}” · ${KEY_NAMES[p.tune.key]} · ${p.tune.bpm} BPM`;
			styleNow = p.tune.style;
		};
		say();
		const every = setInterval(say, 1000);
		return () => clearInterval(every);
	});

	/** What you can do in the room, on your own figure. */
	const EMOTES = [
		{ emote: 'wave', label: 'Wave', icon: Hand },
		{ emote: 'dance', label: 'Dance', icon: PartyPopper },
		{ emote: 'cheers', label: 'Cheers', icon: Beer },
		{ emote: 'stretch', label: 'Stretch', icon: PersonStanding },
	];

	/** You: your look and what you can do. Anyone else: a heart everyone sees. */
	function touch(
		tag: { id: string; x: number; head: number },
		e: MouseEvent & { currentTarget: HTMLElement },
	) {
		const you = byId.get(tag.id);
		if (!you?.you) {
			live?.room({ emote: 'heart', to: tag.id });
			return;
		}
		openMenu(
			[
				{
					label: 'Change your look',
					icon: Shirt,
					onSelect: () => (dressing = true),
				},
				{
					label: 'Your logbook',
					icon: NotebookPen,
					onSelect: () => (reading = true),
				},
				...EMOTES.map(({ emote, label, icon }) => ({
					label,
					icon,
					onSelect: () => live?.room({ emote }),
				})),
				...(you.seat
					? [
							{
								label: 'Sit anywhere',
								icon: Sofa,
								onSelect: () => live?.room({ seat: 0 }),
							},
						]
					: []),
			],
			e.clientX,
			e.clientY,
			e.currentTarget,
		);
	}

	// An emote is the channel's: the roster carries each one once, by its
	// count. A heart sounds for the two it is between; a wave and a cheers
	// for everyone.
	const emotesSeen = new Map<string, number>();
	function watchEmotes(riders: LiveRider[]) {
		const you = riders.find((r) => r.you)?.id;
		const { ox } = middleOf(roomW, roomH, cinema);
		for (const r of riders) {
			const seq = r.emoteSeq ?? 0;
			const was = emotesSeen.get(r.id);
			emotesSeen.set(r.id, seq);
			if (was === undefined || seq <= was) continue;
			const by = (tags.find((t) => t.id === r.id)?.x ?? ox + 160) - ox;
			if (r.emote === 'dip') dipped(r.name, seq);
			if (r.emote === 'heart') {
				const to = tags.find((t) => t.id === r.emoteTo);
				if (to) heart(to.x - 2, to.head - 8);
				if (r.id === you || r.emoteTo === you)
					ring('heart', 'reaction', by, `${r.name} sends a heart`, 0);
			} else if (r.emote === 'wave') {
				ring(`wave ${r.id}`, 'reaction', by, `${r.name} waves`, 0, -3);
				if (crowd(waves, WAVES_TO_START)) startWave();
			} else if (r.emote === 'cheers') {
				ring(`cheers ${r.id}`, 'cheer', by, `${r.name} raises a mug`, 0);
				if (crowd(cheersAt, CHEERS_TO_PROSCHT)) proscht();
			} else if (r.emote === 'stadium') startWave();
		}
	}

	/**
	 * A crowd of the same emote: this one and enough others within CROWD_SEC
	 * on the page's clock, which runs in a hidden tab too. Every screen counts
	 * the same roster, so every screen starts the same thing.
	 */
	const CROWD_SEC = 5;
	const WAVES_TO_START = 4;
	const CHEERS_TO_PROSCHT = 3;
	const waves: number[] = [];
	const cheersAt: number[] = [];
	function crowd(times: number[], enough: number): boolean {
		const now = performance.now() / 1000;
		times.push(now);
		while (times.length && now - times[0] > CROWD_SEC) times.shift();
		if (times.length < enough) return false;
		times.length = 0;
		return true;
	}

	/** The stadium wave along everyone in the room, at most one at a time. */
	const WAVE_SEC = 4;
	function startWave() {
		if (clock - waveAt < WAVE_SEC) return;
		waveAt = clock;
		ring('stadium', 'cheer', 160, 'A stadium wave', WAVE_SEC, 4);
	}

	/** Proscht: every mug in the room goes up, and confetti falls. */
	const PROSCHT_SEC = 5;
	let proschtAt = -Infinity;
	let burstAt = -Infinity;
	function proscht() {
		if (clock - proschtAt < PROSCHT_SEC) return;
		proschtAt = burstAt = clock;
		ring('proscht', 'cheer', 160, 'Proscht!', PROSCHT_SEC, 12);
		if (!albumLoaded || album.some((s) => s.kind === 'proscht')) return;
		album = [...album, { kind: 'proscht', seenAt: new Date().toISOString() }];
		void saveSighting(station, 'proscht');
		toasts.push(`New in the album: ${MOMENT_NOTES.proscht.name}`);
	}

	/** Where the clock, the lamp, the window, the stove and the bowl sound from. */
	const CLOCK_X = 227;
	const FLIPS = {
		lamp: { cue: 'equip', x: 89, say: 'The lamp' },
		window: { cue: 'shutter', x: 160, say: 'The window' },
		stove: { cue: 'whoosh', x: 226, say: 'The stove' },
	} satisfies Record<string, { cue: CueId; x: number; say: string }>;

	/**
	 * A room sound from stage x, once: whoever clicked hears it at once, and
	 * no screen hears the same thing again within `hold` seconds, as when the
	 * tick brings that click back. On the page's clock: the scene's stops
	 * while the tab is hidden, and its sounds do not.
	 */
	const rang = new Map<string, number>();
	function ring(
		what: string,
		cue: CueId,
		x: number,
		say: string,
		hold = 2,
		semitones = 0,
	) {
		const now = performance.now() / 1000;
		if (now - (rang.get(what) ?? -Infinity) < hold) return;
		rang.set(what, now);
		const { ox } = middleOf(roomW, roomH, cinema);
		play(cue, { pan: ((ox + x) / roomW - 0.5) * 1.2, say, semitones });
	}
	const flipped = (what: keyof typeof FLIPS) =>
		ring(what, FLIPS[what].cue, FLIPS[what].x, FLIPS[what].say);

	/** Who is doing what, in words, refreshed every couple of seconds. */
	let doingOf = $state<Record<string, Doing>>({});
	let doingAt = -Infinity;
	function noteDoing(crew: Crew, sec: number) {
		if (sec - doingAt < 2) return;
		doingAt = sec;
		const all = [
			...crew.seated,
			...crew.floor.map((p) => p.f),
			...crew.placed.map((p) => p.f),
		];
		doingOf = Object.fromEntries(
			all.flatMap((f) => (f ? [[f.id, f.doing ?? '']] : [])),
		);
	}

	function heart(x: number, y: number) {
		hearts = [
			...hearts.filter((h) => clock - h.born < 2),
			{ x, y, born: clock },
		];
	}

	/** Wake the cat here, with a heart over it. */
	function wake() {
		const cat = catAt(seed, serverNow() / 1000);
		const { ox, oy } = middleOf(roomW, roomH, cinema);
		catAwakeUntil = clock + 4;
		heart(ox + cat.x - 2, oy + cat.y - 24);
		ring('cat', 'purr', cat.x, 'The cat purrs');
	}

	// A pet is the channel's (LoungeState.pets): every screen wakes its cat
	// when the count goes up, and every fifth pet the cat knocks the mug off
	// the desk. Your own pets woke it already, on the click.
	let petsSeen: number | undefined;
	let ownPets = 0;
	$effect(() => {
		const pets = lounge?.pets ?? 0;
		untrack(() => {
			const was = petsSeen;
			petsSeen = pets;
			if (was === undefined || pets <= was) return;
			const fresh = pets - was;
			if (fresh > ownPets) wake();
			ownPets = Math.max(0, ownPets - fresh);
			if (Math.floor(pets / 5) > Math.floor(was / 5)) mugUntil = clock + 30;
		});
	});

	/** A pointer in room pixels and in the middle's, and who or what it is over. */
	function at(e: MouseEvent) {
		const box = canvas!.getBoundingClientRect();
		const x = ((e.clientX - box.left) / box.width) * roomW;
		const y = ((e.clientY - box.top) / box.height) * roomH;
		const { ox, oy } = middleOf(roomW, roomH, cinema);
		const cat = catAt(seed, serverNow() / 1000);
		return {
			who: tags.find(
				(t) => Math.abs(x - t.x) <= 7 && y >= t.head - 2 && y <= t.y,
			),
			cat:
				Math.abs(x - ox - cat.x) <= 11 &&
				y - oy <= cat.y + 1 &&
				y - oy >= cat.y - 20,
			spot: spotAt(x - ox, y - oy, hasFront(roomW, roomH, cinema), [
				...(shutDoor() ? (['advent'] as const) : []),
				...(offer() ? (['table'] as const) : []),
			]),
			seat: placeAt(x - ox, y - oy, hasFront(roomW, roomH, cinema)),
		};
	}

	/** What the hints need of the room, as it is now. */
	const hintState = $derived<HintState>({
		lampOn: !lounge?.lampOff,
		fire,
		weather: weatherOf(lounge),
		onAir,
		running: !!running,
		riding: rideRoom.on,
		spectator: device.spectator,
		season: seasonOf(new Date()),
		match: !!table && table.phase !== 'over',
	});

	/**
	 * What a pointer is over, first match wins: a name, a place to sit, a
	 * thing that does something, then the cat, which naps on some of them.
	 */
	function overOf(e: MouseEvent) {
		const { who, cat, spot, seat } = at(e);
		const doing =
			spot && acts(spot, { ...hintState, table: offer(), advent: shutDoor() })
				? spot
				: undefined;
		return {
			who,
			seat: who ? 0 : seat,
			spot: who || seat ? undefined : spot,
			doing: who || seat ? undefined : doing,
			cat: !who && !seat && !doing && cat,
		};
	}

	/** What a pointer over the room is told: what a click there does. */
	function hintFor(over: ReturnType<typeof overOf>): string {
		if (over.who) return '';
		if (over.seat) return 'Sit here';
		if (over.cat) return 'Pet the cat';
		if (over.spot === 'stone') return stoneSays;
		return over.spot
			? hintOf(over.spot, {
					...hintState,
					table: offer(),
					advent: shutDoor(),
				})
			: '';
	}

	/** A phone has no hover: a tap says what it did, for a moment. */
	let tapped = $state<{ text: string; x: number; y: number }>();
	let tapTimer = 0;
	function showTap(e: MouseEvent, text: string) {
		clearTimeout(tapTimer);
		tapped = undefined;
		if (!text || !canvas || !pan) return;
		const box = canvas.getBoundingClientRect();
		const half = Math.min(TAP_HALF_W, boxW / 2);
		tapped = {
			text,
			x: Math.min(
				Math.max(e.clientX - box.left, pan.scrollLeft + half),
				pan.scrollLeft + boxW - half,
			),
			y: canvas.offsetTop + e.clientY - box.top,
		};
		tapTimer = window.setTimeout(() => (tapped = undefined), TAP_HINT_MS);
	}

	function click(e: MouseEvent) {
		const over = overOf(e);
		const { who, cat, spot, seat } = over;
		if ((e as PointerEvent).pointerType === 'touch' && spot !== 'stone')
			showTap(e, hintFor(over));
		if (who) touch(who, e as MouseEvent & { currentTarget: HTMLElement });
		else if (seat) live?.room({ seat });
		else if (cat) {
			ownPets++;
			wake();
			flip({ pet: true });
		}
		// A flip by hand leaves the mood: the room is no longer its preset.
		else if (spot === 'lamp') {
			flip({ lampOff: !lounge?.lampOff, mood: '' });
			flipped('lamp');
		} else if (spot === 'window') {
			flip({ weather: nextWeather(weatherOf(lounge)), mood: '' });
			flipped('window');
		} else if (spot === 'clock') {
			cuckooUntil = clock + 3;
			ring('cuckoo', 'cuckoo', CLOCK_X, 'The cuckoo clock', 3);
		} else if (spot === 'deck') (onAir ? next : playRadio)();
		// Lit, the generated styles start one of their slower tunes; records play on.
		else if (spot === 'stove') {
			if (crateOf(pick)) flip({ fire: !fire, mood: '' });
			else retune({ fire: !fire });
			flipped('stove');
		} else if (spot === 'fish') {
			fishUntil = clock + 1.2;
			ring('fish', 'blub', 275, 'The goldfish jumps', 1);
			fishTaps = feed(fishTaps, clock);
			if (!gold && fishTaps.length >= GOLD_TAPS) {
				gold = true;
				gild(day.key);
				ring('gold', 'summit', 275, 'The goldfish turns gold');
			}
		} else if (spot === 'table') {
			const on = offer();
			if (on === 'fondue') live?.room({ emote: 'dip' });
			else if (on === 'marmite') {
				live?.room({ emote: 'smash' });
				ring('smash', 'poke', TABLE_X, 'You smash the marmite', 0);
			} else if (on) {
				bites = takeBite(day.key);
				ring(
					'bite',
					'poke',
					TABLE_X,
					on === 'zopf' ? 'A bite of the Zopf' : 'A Gipfeli',
					0,
				);
			}
		} else if (spot === 'advent' && shutDoor()) {
			flip({ advent: day.key });
			ring('advent', 'equip', TABLE_X, `Door ${day.advent} is open`);
			toasts.push(
				day.advent === 24
					? 'Door 24: the sleigh comes by tonight.'
					: `Door ${day.advent}: ${ADVENT_GIFTS[giftOf(day.advent)]}.`,
			);
		} else if (spot === 'plant') bloomUntil = clock + 30;
		else if (spot === 'arcade') playGame();
		else if (spot === 'toeggeli') openToeggeli();
		else if (spot === 'board') void goto(`/crew/${station}/schedule`);
		else if (spot === 'cork') void goto(`/crew/${station}`);
		else if (spot === 'logbook') reading = true;
		else if (spot === 'stone') toasts.push(stoneSays);
		else if (spot === 'laptop' && running)
			void goto(sessionPath(station, running.id));
		else if (spot === 'bike' && rideRoom.on) rideRoom.on = false;
		else if (spot === 'bike' && !device.spectator)
			void goto(channel.address.training);
	}

	/**
	 * Anything that changes what house radio plays starts it from the top of
	 * a record or tune, on every screen at once: the skip goes with it.
	 */
	function retune(change: LoungeOp & { radioStyle?: RadioPick }) {
		const style = change.radioStyle ?? pick;
		flip({
			mood: '',
			...change,
			radioStyle: style,
			radioShiftMs: skipShift(station, style, shift, serverNow()),
		});
	}

	/**
	 * A change to the room for everyone: only what it names, which the hub
	 * lays over the room as it is, so a flip from someone else in the same
	 * moment stands too.
	 */
	const flip = (op: LoungeOp) => live?.room({ lounge: op });

	/** Next track, for everyone: the record player's click and the bar's button. */
	const next = () => retune({});

	/** House radio on the deck, as a song would go on: the empty record player's click. */
	const playRadio = () => live?.jukebox({ action: 'add', radio: true });

	const PICK_NAMES: Record<RadioPick, string> = {
		'': 'Records',
		chip: '8-bit',
		ambient: 'Ambient',
		synthwave: 'Synthwave',
		acoustic: 'Acoustic',
		mix: 'Synth',
	};

	/** The crate of styles, under the style's name in the bar. */
	const crate = (e: MouseEvent & { currentTarget: HTMLElement }) =>
		crateAt(e.currentTarget);
	function crateAt(anchor: HTMLElement) {
		const box = anchor.getBoundingClientRect();
		openMenu(
			RADIO_PICKS.map((p) => ({
				label: PICK_NAMES[p],
				icon: Disc3,
				hint: p === pick ? 'on' : undefined,
				onSelect: () => p !== pick && retune({ radioStyle: p }),
			})),
			box.left,
			box.top,
			anchor,
		);
	}

	/** One tap sets the window, lamp, stove and radio for everyone. */
	function more(e: MouseEvent & { currentTarget: HTMLElement }) {
		const anchor = e.currentTarget;
		const box = anchor.getBoundingClientRect();
		openMenu(
			[
				...(onAir
					? [
							{
								label: 'Radio style',
								icon: Disc3,
								hint: PICK_NAMES[pick],
								onSelect: () => crateAt(anchor),
							},
							{ label: 'Next track', icon: SkipForward, onSelect: next },
						]
					: []),
				{
					label: 'Furnish',
					icon: Armchair,
					onSelect: () => (furnishing = true),
				},
				{
					label: 'Album',
					icon: BookOpen,
					hint: `${albumSeen}/${VISITORS.length}`,
					onSelect: () => (browsing = true),
				},
				{ label: 'Arcade', icon: Gamepad2, onSelect: playGame },
			],
			box.left,
			box.top,
			anchor,
		);
	}
	function moods(e: MouseEvent & { currentTarget: HTMLElement }) {
		const box = e.currentTarget.getBoundingClientRect();
		openMenu(
			(Object.keys(MOODS) as Mood[]).map((m) => ({
				label: MOODS[m].name,
				icon: Sparkles,
				hint: m === mood ? 'on' : undefined,
				onSelect: () => {
					const { weather, lampOff, fire, radio } = MOODS[m];
					if (m === mood) return;
					// Records keep playing through a mood that keeps records.
					if (radio === pick) flip({ weather, lampOff, fire, mood: m });
					else retune({ radioStyle: radio, weather, lampOff, fire, mood: m });
				},
			})),
			box.left,
			box.top,
			e.currentTarget,
		);
	}

	// Every screen scratches the record as the style changes or the channel
	// skips, the picker's too.
	let tuneSeen: string | undefined;
	$effect(() => {
		const now = `${pick}:${shift}`;
		untrack(() => {
			if (tuneSeen !== undefined && now !== tuneSeen)
				scratchUntil = clock + 0.8;
			tuneSeen = now;
		});
	});

	let typed = 0;
	function key(e: KeyboardEvent) {
		if (
			(e.target as HTMLElement | null)?.closest?.(
				'input, textarea, [contenteditable]',
			)
		)
			return;
		typed = e.key === KONAMI[typed] ? typed + 1 : e.key === KONAMI[0] ? 1 : 0;
		if (typed < KONAMI.length) return;
		typed = 0;
		startWave();
		live?.room({ emote: 'stadium' });
	}

	/** What a tag says for a screen reader: the name, then what the marks show. */
	function described(id: string): string {
		const r = byId.get(id);
		if (!r) return '';
		const marks = [
			r.totalXp !== undefined && `level ${levelFromXp(r.totalXp)}`,
			r.away && awayState(r.awayReason).label.toLowerCase(),
			r.speaking && 'talking',
			r.muted && 'muted',
			r.riding && 'riding',
			r.cameraOn && 'camera on',
			r.sharing && 'sharing a screen',
			r.sounding && 'playing a sound',
			r.linkLost && 'connection lost',
		].filter(Boolean);
		return [r.you ? `${r.name} (you)` : r.name, ...marks].join(', ');
	}
</script>

<svelte:window onkeydown={key} bind:devicePixelRatio={dpr} />

<div class="flex min-h-0 flex-1 flex-col" bind:clientHeight={placeH}>
	{#if screen && !cinema}
		<div class="shrink-0 px-2 pt-2">{@render screen(0)}</div>
	{/if}
	<!-- The room is the page here: it fills the place to its edges, and the
     page's own buttons float over its wall. -->
	<section
		class="relative min-h-0 flex-1 overflow-hidden"
		aria-label="the lounge"
		style:background={wall}
		bind:clientWidth={boxW}
		bind:clientHeight={boxH}
	>
		<div
			bind:this={pan}
			onscroll={panned}
			class="absolute inset-0 [scrollbar-width:none] overflow-x-auto overflow-y-hidden"
		>
			<div
				class="relative h-full"
				style:width="{roomW * scale}px"
				style:margin-left="{Math.floor(
					(Math.max(0, boxW - roomW * scale) / 2) * dpr,
				) / dpr}px"
			>
				<canvas
					bind:this={canvas}
					width={roomW}
					height={roomH}
					onclick={click}
					onmousemove={(e) => {
						const over = overOf(e);
						canvas!.style.cursor =
							over.who || over.cat || over.doing || over.seat
								? 'pointer'
								: 'default';
						canvas!.title = hintFor(over);
					}}
					class="absolute bottom-0 left-0 block [image-rendering:pixelated]"
					style:width="{roomW * scale}px"
					style:height="{roomH * scale}px"
					aria-label="The lounge: who is in the call, on the sofa, the cushions or a trainer. Click someone to send a heart, yourself to change your look, or a free place to sit there. The lamp, the window, the stove and the record player change the room for everyone; the cat, the clock, the goldfish and the plant answer you. The logbook on the desk holds your own numbers, the km stone your crew's km, and the arcade cabinet three games and Töggeli."
				></canvas>
				{#if cinema && screen}
					{@const cloth = wallScreen(roomW, roomH)}
					<div
						class="absolute"
						data-testid="wall-screen"
						style:left="{cloth.x * scale}px"
						style:top="{top + cloth.y * scale}px"
						style:width="{cloth.w * scale}px"
						style:height="{cloth.h * scale}px"
					>
						{@render screen(cloth.h * scale)}
					</div>
				{/if}
				<div role="group" aria-label="in the call">
					{#each tags as tag (tag.id)}
						{@const r = byId.get(tag.id)}
						{#if r}
							{@const Away = awayState(r.awayReason).icon}
							<button
								type="button"
								{@attach contextMenu(() => menuOf(tag.id))}
								onclick={(e) => touch(tag, e)}
								title={r.you
									? 'You: your look, a wave, a dance'
									: `${r.name}, ${DOING_WORDS[doingOf[r.id] ?? '']}. Send a heart · ${MENU_HINT}`}
								aria-label={described(tag.id)}
								class="font-display pixel-words absolute flex -translate-x-1/2 items-center gap-1 leading-none font-semibold whitespace-nowrap {scale >=
								4
									? 'text-sm'
									: scale >= 3
										? 'text-xs'
										: 'text-[11px]'} {r.away ? 'text-muted' : 'text-ink'} {r.you
									? 'decoration-neon underline decoration-2 underline-offset-2'
									: ''}"
								style:left="{tag.x * scale}px"
								style:top="{top + tag.y * scale}px"
								style:max-width="{Math.max(48, tag.span * scale)}px"
								style:visibility={walkers.includes(tag.id)
									? 'hidden'
									: undefined}
							>
								{#if r.away}<Away size={12} class="text-muted shrink-0" />{/if}
								{#if r.totalXp !== undefined}<span
										class="bg-neon text-on-neon shrink-0 rounded-sm px-1 py-px tabular-nums"
									>
										{levelFromXp(r.totalXp)}
									</span>{/if}
								<span class="min-w-0 truncate">{r.name}</span>
								{#if r.muted}<MicOff
										size={12}
										class="text-muted shrink-0"
									/>{/if}
								{#if r.riding && !crew.bikes.some((b) => b.rider?.id === tag.id)}<Bike
										size={12}
										class="text-muted shrink-0"
									/>{/if}
								{#if r.cameraOn}<Video
										size={12}
										class="text-muted shrink-0"
									/>{/if}
								{#if r.sharing}<ScreenShare
										size={12}
										class="text-muted shrink-0"
									/>{/if}
								{#if r.sounding}<Drum
										size={12}
										class="text-muted shrink-0"
									/>{/if}
								{#if r.linkLost}<WifiOff
										size={12}
										class="text-muted shrink-0"
									/>{/if}
							</button>
						{/if}
					{/each}
				</div>
				<!-- A level or a week of streak gained, over the rider's head for
				     everyone here (standing.ts), and said aloud to a screen reader. -->
				<div role="status" aria-live="polite">
					{#each cheering as { cheer } (cheer.id)}
						{@const tag = tags.find((t) => t.id === cheer.id)}
						{@const r = byId.get(cheer.id)}
						{#if tag && r}
							{@const Mark = cheer.level === undefined ? Flame : PartyPopper}
							<p
								in:enter={{ y: 8 }}
								out:exit={{ y: -8 }}
								class="font-display bg-neon text-on-neon pointer-events-none absolute flex -translate-x-1/2 -translate-y-full items-center gap-1.5 rounded px-2 py-1 leading-none font-bold whitespace-nowrap {scale >=
								4
									? 'text-base'
									: 'text-sm'}"
								style:left="{tag.x * scale}px"
								style:top="{top + (tag.head - 12) * scale}px"
							>
								<Mark size={14} aria-hidden="true" />
								<span class="sr-only">{r.name}:</span>
								{cheerWords(cheer)}
							</p>
						{/if}
					{/each}
				</div>
				{#if tapped}<p
						role="status"
						class="bg-surface-raised text-ink pointer-events-none absolute z-10 max-w-56 -translate-x-1/2 -translate-y-full rounded px-2 py-1 text-center text-xs shadow"
						style:left="{tapped.x}px"
						style:top="{tapped.y - 12}px"
					>
						{tapped.text}
					</p>{/if}
			</div>
		</div>
		<!-- A room wider than the screen pans; a shade marks the side there is more of. -->
		{#if pans.left}<div
				class="pointer-events-none absolute inset-y-0 left-0 w-6 bg-linear-to-r from-black/25 to-transparent"
			></div>{/if}
		{#if pans.right}<div
				class="pointer-events-none absolute inset-y-0 right-0 w-6 bg-linear-to-l from-black/25 to-transparent"
			></div>{/if}
		<div
			bind:clientHeight={barH}
			class="font-display pixel-words text-muted bg-surface/85 absolute left-1 flex flex-wrap items-center gap-x-3 rounded px-2 py-0.5 text-xs {barTop
				? 'top-1 max-w-[calc(100%-18rem)]'
				: 'bottom-1 max-w-[calc(100%-0.5rem)]'}"
		>
			{#if onAir}<button
					type="button"
					onclick={() => radioHeard.set(!radioHeard.current)}
					aria-pressed={radioHeard.current}
					class="btn btn-ghost btn-xs px-0 max-sm:min-h-11 max-sm:px-2 {radioHeard.current
						? 'text-ink'
						: ''}"
				>
					<Disc3 size={13} />
					{radioHeard.current
						? 'Hearing house radio'
						: 'House radio muted here'}
				</button>
				<button
					type="button"
					onclick={crate}
					title="Pick house radio's style for everyone"
					aria-haspopup="menu"
					class="btn btn-ghost btn-xs text-ink px-0 max-sm:hidden max-sm:min-h-11 max-sm:min-w-11 max-sm:px-2"
				>
					{pick === 'mix'
						? `Synth · ${STYLE_NAMES[styleNow]}`
						: PICK_NAMES[pick]}
				</button>
				<button
					type="button"
					onclick={next}
					title="Next track, for everyone"
					class="btn btn-ghost btn-xs text-ink px-0 max-sm:hidden max-sm:min-h-11 max-sm:min-w-11 max-sm:px-2"
				>
					<SkipForward size={13} /> Next
				</button>{:else}<button
					type="button"
					onclick={playRadio}
					title="Lofi made for your crew, for everyone here"
					class="btn btn-ghost btn-xs text-ink px-0 max-sm:min-h-11 max-sm:min-w-11 max-sm:px-2"
				>
					<Disc3 size={13} /> Play house radio
				</button>{/if}
			<button
				type="button"
				onclick={moods}
				title="Set the lounge's mood for everyone"
				aria-haspopup="menu"
				class="btn btn-ghost btn-xs text-ink px-0 max-sm:min-h-11 max-sm:min-w-11 max-sm:px-2"
			>
				<Sparkles size={13} />
				{mood ? MOODS[mood].name : 'Mood'}
			</button>
			<button
				type="button"
				onclick={() => (furnishing = true)}
				title="Furnish the lounge with your Batzen"
				class="btn btn-ghost btn-xs text-ink px-0 max-sm:hidden max-sm:min-h-11 max-sm:min-w-11 max-sm:px-2"
			>
				<Armchair size={13} /> Furnish
			</button>
			<button
				type="button"
				onclick={() => (browsing = true)}
				title="Who has come by"
				class="btn btn-ghost btn-xs text-ink px-0 max-sm:hidden max-sm:min-h-11 max-sm:min-w-11 max-sm:px-2"
			>
				<BookOpen size={13} /> Album {albumSeen}/{VISITORS.length}
			</button>
			<button
				type="button"
				onclick={playGame}
				title="The arcade: three games, Töggeli and your crew's high scores"
				class="btn btn-ghost btn-xs text-ink px-0 max-sm:hidden max-sm:min-h-11 max-sm:min-w-11 max-sm:px-2"
			>
				<Gamepad2 size={13} /> Arcade
			</button>
			<!-- A phone keeps the tools on one row of full-size buttons: the
			     radio's style and Next, and the three opened least, go under
			     More (#4569). -->
			<button
				type="button"
				onclick={more}
				aria-label="More in the lounge"
				aria-haspopup="menu"
				class="btn btn-ghost text-ink min-h-11 min-w-11 px-2 sm:hidden"
			>
				<Ellipsis size={16} />
			</button>
			{#if table}<button
					type="button"
					onclick={openToeggeli}
					title="Watch the match at the table"
					class="btn btn-ghost btn-xs text-ink px-0 tabular-nums max-sm:min-h-11 max-sm:min-w-11 max-sm:px-2"
				>
					<Goal size={13} /> Töggeli · {players[0]}
					{table.leftGoals}:{table.rightGoals}
					{players[1]}
				</button>{/if}
			{#if onAir && nowPlaying}<span class="tabular-nums max-sm:hidden">
					{nowPlaying}
				</span>{/if}
			{#if onAir && radioHeard.current && mixer.music === 0}<span>
					Music is at 0 in your mix.
				</span>{/if}
		</div>
		{#if furnishing}<Furnish
				crew={station}
				owned={memory.owned}
				picks={memory.picks}
				shop={memory.shop}
				togetherSec={memory.togetherSec}
				onclose={() => (furnishing = false)}
				onchange={reread}
			/>{/if}
		{#if challenged && !gaming && !table}
			<div
				class="bg-surface/90 absolute top-2 left-1/2 z-20 flex -translate-x-1/2 flex-wrap items-center gap-2 rounded px-3 py-2 text-sm shadow"
				role="status"
			>
				<Goal size={16} />
				<span>
					<span class="font-semibold">{challenged.fromName}</span> challenges you
					to Töggeli
				</span>
				<button
					type="button"
					class="btn btn-primary btn-xs"
					onclick={() => {
						live?.toeggeli({ op: 'accept', to: challenged.from });
						openToeggeli();
					}}
				>
					Play
				</button>
				<button
					type="button"
					class="btn btn-ghost btn-xs"
					onclick={() => live?.toeggeli({ op: 'decline', to: challenged.from })}
				>
					Not now
				</button>
			</div>
		{/if}
		{#if gaming}<ArcadeGame
				crew={station}
				open={arcadeTab}
				{table}
				{invites}
				riders={others}
				onToeggeli={(cmd) => live?.toeggeli(cmd)}
				you={channel.riders.find((r) => r.you)?.id}
				onclose={leaveGame}
				onscore={reread}
			/>{/if}
		{#if browsing}<Album {album} onclose={() => (browsing = false)} />{/if}
		{#if dressing}<LookEditor onclose={() => (dressing = false)} />{/if}
		{#if reading}<Logbook onclose={() => (reading = false)}>
				{#snippet arcade()}
					<ul class="grid gap-1 text-sm">
						{#each GAMES_LISTED as [id, name] (id)}
							<li class="flex justify-between gap-3">
								<span>{name}</span>
								<span class="font-display tabular-nums">
									{memory.bests[id]
										? `${memory.bests[id]}${id === 'toeggeli' ? ' wins' : ''}`
										: 'not yet'}
								</span>
							</li>
						{/each}
					</ul>
				{/snippet}
			</Logbook>{/if}
	</section>
</div>
