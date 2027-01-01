<script lang="ts">
	// The lounge (ADR-0094): the room a voice channel is while the cozy room
	// is on (#4305). The page decides when it shows (#4302); this draws it to
	// fill the page, at the biggest whole pixel the height allows, in the
	// rider's theme. Everyone in the call is in it, with their name and marks
	// hung under them here in the page. A screen too narrow for the room pans
	// across it. House radio is queued on the deck like a track and
	// HouseRadioDeck plays it.
	import { tick, untrack, type Snippet } from 'svelte';
	import Bike from '@lucide/svelte/icons/bike';
	import Drum from '@lucide/svelte/icons/drum';
	import MicOff from '@lucide/svelte/icons/mic-off';
	import VolumeX from '@lucide/svelte/icons/volume-x';
	import { mixer } from '#lib/sound/mixer.svelte.ts';
	import ScreenShare from '@lucide/svelte/icons/screen-share';
	import Video from '@lucide/svelte/icons/video';
	import WifiOff from '@lucide/svelte/icons/wifi-off';
	import { useChannel } from '#lib/channel/context.ts';
	import { channelConnection } from '#lib/channel/connection.svelte.ts';
	import { playheadAt } from '#lib/channel/playhead.ts';
	import { awayState } from '#lib/away.ts';
	import {
		contextMenu,
		openMenu,
		type MenuEntry,
	} from '#lib/context-menu.svelte.ts';
	import { serverNow } from '#lib/server-clock.ts';
	import type { LoungeOp } from '#lib/protocol.ts';
	import { goto } from '$app/navigation';
	import { sessionPath } from '#lib/channel/address.ts';
	import { crewLive } from '#lib/nav/crew-live.svelte.ts';
	import { fetchPins } from '#lib/pins/pins.ts';
	import { presence } from '#lib/presence.svelte.ts';
	import { NO_MEMORY, fetchRoomMemory } from '#lib/lounge/memory.ts';
	import { prefersReducedMotion } from '#lib/motion/index.ts';
	import { fnv } from '#lib/world/loadout.ts';
	import LoungeDock, { type Panel } from '#lib/lounge/LoungeDock.svelte';
	import RadioPanel from '#lib/lounge/RadioPanel.svelte';
	import RoomPanel from '#lib/lounge/RoomPanel.svelte';
	import LookEditor from '#lib/lounge/LookEditor.svelte';
	import { sceneLoop } from '#lib/lounge/scene-loop.ts';
	import { drumsIn, positionAt } from '#lib/lounge/station.ts';
	import {
		MOODS,
		moodOf,
		crateOf,
		radioPickOf,
		stationPick,
		weatherOf,
		type RadioPick,
	} from '#lib/lounge/state.ts';
	import { radioNow, radioRetune } from '#lib/lounge/radio-now.ts';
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
		flybyAt,
		fondueNight,
		momentOf,
		owlHours,
		pizzaNight,
		seasonOf,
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
		newPlate,
		newPolaroid,
		takeBite,
	} from '#lib/lounge/today.ts';
	import Album from '#lib/lounge/Album.svelte';
	import ArcadeGame from '#lib/lounge/ArcadeGame.svelte';
	import { GAMES } from '#lib/lounge/games/index.ts';
	import Furnish from '#lib/lounge/Furnish.svelte';
	import Logbook from '#lib/lounge/Logbook.svelte';
	import NotebookPen from '@lucide/svelte/icons/notebook-pen';
	import Flame from '@lucide/svelte/icons/flame';
	import { METAL_BG, levelFromXp, metalOf } from '#lib/level.ts';
	import { play } from '#lib/sound/cues.ts';
	import type { CueId } from '#lib/sound/cue-catalogue.ts';
	import { enter, exit } from '#lib/motion/transitions.ts';
	import {
		CHEER_SEC,
		GAIN_SEC,
		cheerWords,
		cheersOf,
		gainsOf,
		type Cheer,
		type Gain,
		type SeenStanding,
	} from '#lib/lounge/standing.ts';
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
	import Goal from '@lucide/svelte/icons/goal';
	import { pairInitials } from '#lib/lounge/memory.ts';
	import Heart from '@lucide/svelte/icons/heart';
	import type { Tab } from '#lib/lounge/arcade-pick.ts';
	import { play as playCue } from '#lib/sound/cues.ts';
	import Hand from '@lucide/svelte/icons/hand';
	import PartyPopper from '@lucide/svelte/icons/party-popper';
	import PersonStanding from '@lucide/svelte/icons/person-standing';
	import Shirt from '@lucide/svelte/icons/shirt';
	import Sofa from '@lucide/svelte/icons/sofa';
	import { palette } from '#lib/palette.svelte.ts';
	import {
		LOUNGE,
		applyLoungeTheme,
		skyAt,
		type Sky,
	} from '#lib/lounge/palette.ts';
	import { drawBack, forgetWalls, shadeFor } from '#lib/lounge/draw-room.ts';
	import { forgetBikes } from '#lib/lounge/draw-people.ts';
	import { forgetBackdrops } from '#lib/lounge/draw-window.ts';
	import { fitOf } from '#lib/lounge/fit.ts';
	import {
		SCENE_H,
		SCENE_W,
		SAFE_W,
		ARCADE_SEAT,
		DOING_WORDS,
		acts,
		hintOf,
		type HintState,
		type Hotspot,
		type Tag,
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
		leaves,
		placeBox,
		type Box,
		type Heart as HeartAt,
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
	/** How long a change of light takes to cross over from the old picture (WCAG 2.3.1). */
	const FADE_SEC = 0.6;
	/** How fast the room may darken or brighten, per second: a lamp flipped on and off quickly fades instead of flashing (WCAG 2.3.1). */
	const SHADE_RATE = 0.3;
	/** How long the first frame waits for the channel's first tick at most. */
	const FIRST_FRAME_WAIT_MS = 1500;
	/** What the dock takes down the left edge, in page pixels. */
	const DOCK_W = 80;
	/** How long a tap's label stays, and half the widest a label is. */
	const TAP_HINT_MS = 2500;
	const LABEL_HALF_W = 128;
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
	/** House radio waits in the queue, behind what the jukebox plays. */
	const radioQueued = $derived(!!deck?.queue?.some((entry) => entry.radio));
	/** House radio's style, picked in its crate for everyone; '' is records. */
	const pick = $derived(radioPickOf(lounge));
	/** How far the channel skipped house radio ahead. */
	const shift = $derived(lounge?.radioShiftMs ?? 0);
	const fire = $derived(!!lounge?.fire);
	const mood = $derived(moodOf(lounge));

	let boxW = $state(0);
	let boxH = $state(0);
	let placeH = $state(0);
	/** The dock along the bottom, measured, and its 4 px off the edge. */
	let barH = $state(0);
	const bar = $derived((barH || 58) + 4);
	// In whole pixels of the screen: at 125 % a room pixel of 3 would be
	// 3.75, and every fourth row a pixel short.
	let dpr = $state(1);
	// A picture on the wall takes the room a whole pixel down: the same floor,
	// and the rows that win grow the wall. Under 3 it would be under 200 px
	// tall, YouTube's floor, so it hangs above the room instead. Read from
	// the whole place, which a picture above the room does not change.
	const placeFit = $derived(fitOf(boxW, placeH, dpr, bar, false));
	const cinema = $derived(!!screen && placeFit >= 3);
	// The dock stands down the left edge where the wall beside everything
	// clickable is wide enough for it, so it covers none of that and costs the
	// room no height. Never under a picture: nothing may lie on the player.
	const side = $derived(
		!cinema && (boxW - SAFE_W * fitOf(boxW, boxH, dpr, 0)) / 2 >= DOCK_W,
	);
	const barRoom = $derived(side ? 0 : bar);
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
	let hearts: HeartAt[] = [];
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
	let nowPlaying = $state({ title: '', by: '' });
	/** Your look's editor is open: you clicked yourself. */
	let dressing = $state(false);

	/** The window's sky: the mood's, else Zurich's hour. */
	const skyNow = () =>
		mood ? MOODS[mood].sky : skyAt(zurichDate(serverNow()).getHours());
	/** The room in the theme, lit for its sky. */
	function paint(sky: Sky) {
		if (applyLoungeTheme(palette.active, sky)) {
			forgetWalls();
			forgetBackdrops();
			forgetBikes();
		}
		wall = LOUNGE.wall;
	}
	// Before the loop's effect, so the first frame is already in the theme.
	$effect(() => paint(skyNow()));

	/**
	 * The picture as it was before a change of light, laid over the new one
	 * while it fades: a mood, a theme or the lamp never flashes the room.
	 */
	let lightSeen = '';
	let before: HTMLCanvasElement | undefined;
	let fadeAt = -Infinity;
	function keepBefore(g: CanvasRenderingContext2D) {
		before ??= document.createElement('canvas');
		before.width = g.canvas.width;
		before.height = g.canvas.height;
		before.getContext('2d')!.drawImage(g.canvas, 0, 0);
		fadeAt = clock;
	}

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

	function music(): Pick<SceneInput, 'playing' | 'beat' | 'pulsing'> {
		const current = deck?.current;
		// Records carry no tempo to dance to.
		if (current?.radio && crateOf(pick))
			return { playing: deck!.playing, beat: 0, pulsing: false };
		if (current?.radio) {
			const p = positionAt(
				station,
				(serverNow() + shift) / 1000,
				stationPick(pick),
			);
			return {
				playing: deck!.playing,
				beat: p.beat,
				pulsing: deck!.playing && drumsIn(p.tune, p.section),
			};
		}
		if (current) {
			const bpm = current.bpm ?? 0;
			const at = playheadAt(deck!, serverNow());
			return {
				playing: deck!.playing,
				beat: (at * bpm) / 60,
				pulsing: deck!.playing && bpm > 0,
			};
		}
		return { playing: false, beat: 0, pulsing: false };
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
			// A read that failed leaves the room as it was.
			if (crew !== station || seen === NO_MEMORY) return;
			if (newPolaroid(crew, seen.sessions)) {
				slideAt = clock;
				play('shutter');
			}
			const plates = Math.floor(seen.boardMetres / 1e6);
			if (newPlate(crew, plates)) celebratePlate(plates);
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
		...GAMES.map((g) => [g.id, g.name] as const),
		['toeggeli', 'Töggeli'] as const,
	];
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
	// a toast.
	let plateAt = -Infinity;
	function celebratePlate(plates: number) {
		const km = `${(plates * 1000).toLocaleString('de-CH')} km together`;
		plateAt = burstAt = clock;
		play('fanfare', { say: km });
		toasts.push(`${km}. A new plate on the km stone.`);
	}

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
	function noteVisitor(kind: Visitor) {
		if (!albumLoaded || album.some((s) => s.kind === kind)) return;
		album = [...album, { kind, seenAt: new Date().toISOString() }];
		void saveSighting(station, kind);
		toasts.push(`New in the album: ${VISITOR_NOTES[kind].name}.`);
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
	/** XP a voice block just paid, rising over who it paid. */
	let gains = $state<{ gain: Gain; at: number }[]>([]);
	const xpSeen = new Map<string, number>();
	$effect(() => {
		const riders = channel.riders;
		untrack(() => {
			const paid = gainsOf(xpSeen, riders);
			if (paid.length)
				gains = [...gains, ...paid.map((gain) => ({ gain, at: clock }))];
			const fresh = cheersOf(standingSeen, riders);
			if (!fresh.length) return;
			const ids = new Set(fresh.map((c) => c.id));
			cheering = [
				...cheering.filter((c) => !ids.has(c.cheer.id)),
				...fresh.map((cheer) => ({ cheer, at: clock })),
			];
			// Your own level has its fanfare on its card (LevelUp.svelte).
			const heard = fresh.filter(
				(c) => c.level === undefined || !byId.get(c.id)?.you,
			);
			if (heard.length)
				play(heard.some((c) => c.level !== undefined) ? 'fanfare' : 'summit');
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
		const light = `${palette.active.id}:${sky}:${lampOn}:${fire}:${mood === 'arcade'}`;
		if (lightSeen && light !== lightSeen && !still) keepBefore(g);
		lightSeen = light;
		paint(sky);
		const dark = shadeFor(lampOn, sky, fire, mood === 'arcade');
		shade =
			still || shade < 0
				? dark
				: shade +
					Math.max(-SHADE_RATE * dt, Math.min(SHADE_RATE * dt, dark - shade));
		if (cheering.some((c) => clock - c.at >= CHEER_SEC))
			cheering = cheering.filter((c) => clock - c.at < CHEER_SEC);
		if (gains.some((p) => clock - p.at >= GAIN_SEC))
			gains = gains.filter((p) => clock - p.at < GAIN_SEC);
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
		// A visitor and the hour pass without a sound: nobody did them.
		if (visitor && seen) noteVisitor(visitor.kind);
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
			neon: mood === 'arcade',
			focus: over?.box,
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
		const left = 1 - (clock - fadeAt) / FADE_SEC;
		if (before && left > 0 && before.width === g.canvas.width) {
			g.globalAlpha = left;
			g.drawImage(before, 0, 0);
			g.globalAlpha = 1;
		}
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
			nowPlaying = { title: '', by: '' };
			return;
		}
		const say = () =>
			(nowPlaying = radioNow(station, pick, shift, serverNow()));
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

	/** What a click on someone offers: you, your look and what you can do; anyone else, a heart and the rest. */
	function peopleMenu(id: string): MenuEntry[] {
		const who = byId.get(id);
		if (!who?.you)
			return [
				{
					label: 'Send a heart',
					icon: Heart,
					onSelect: () => live?.room({ emote: 'heart', to: id }),
				},
				...menuOf(id),
			];
		return [
			...EMOTES.map(({ emote, label, icon }) => ({
				label,
				icon,
				onSelect: () => live?.room({ emote }),
			})),
			'separator',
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
			...(who.seat
				? [
						{
							label: 'Sit anywhere',
							icon: Sofa,
							onSelect: () => live?.room({ seat: 0 }),
						},
					]
				: []),
		];
	}
	const touch = (id: string, e: MouseEvent & { currentTarget: HTMLElement }) =>
		openMenu(peopleMenu(id), e.clientX, e.clientY, e.currentTarget);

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

	/** The same for one rider, or why they are away. */
	function upTo(id: string): string {
		const r = byId.get(id);
		return r?.away
			? awayState(r.awayReason).label.toLowerCase()
			: DOING_WORDS[doingOf[id] ?? ''];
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

	/** What a pointer is over: what a click there takes, its box on the stage, and its words. */
	interface Over {
		kind: 'who' | 'seat' | 'spot' | 'cat';
		id?: string;
		seat?: number;
		spot?: Hotspot;
		box: Box;
		says: string;
	}

	/**
	 * What is at a pointer, first match wins: a person, a free place, a thing
	 * that answers, then the cat, which naps on some of them. A place someone
	 * has taken is that person, never a seat to take from under them.
	 */
	function overAt(e: MouseEvent): Over | undefined {
		const rect = canvas!.getBoundingClientRect();
		const { ox, oy } = middleOf(roomW, roomH, cinema);
		const x = ((e.clientX - rect.left) / rect.width) * roomW - ox;
		const y = ((e.clientY - rect.top) / rect.height) * roomH - oy;
		const front = hasFront(roomW, roomH, cinema);
		const seat = placeAt(x, y, front);
		const place = seat ? placeBox(seat) : undefined;
		const inPlace = (t: Tag) =>
			!!place &&
			t.x - ox >= place.x &&
			t.x - ox < place.x + place.w &&
			t.y - oy >= place.y &&
			t.head - oy < place.y + place.h;
		const who =
			tags.find(
				(t) =>
					Math.abs(x - t.x + ox) <= 8 && y >= t.head - oy - 2 && y <= t.y - oy,
			) ?? tags.find(inPlace);
		if (who) {
			const r = byId.get(who.id);
			return {
				kind: 'who',
				id: who.id,
				box: { x: who.x - ox - 9, y: who.head - oy - 2, w: 18, h: 25 },
				says: r?.you
					? 'You: wave, dance, change your look'
					: `${r?.name ?? ''}, ${upTo(who.id)}`,
			};
		}
		if (place) return { kind: 'seat', seat, box: place, says: 'Sit here' };
		const hot = spotAt(x, y, front, [
			...(shutDoor() ? (['advent'] as const) : []),
			...(offer() ? (['table'] as const) : []),
		]);
		const state = { ...hintState, table: offer(), advent: shutDoor() };
		if (hot && acts(hot.spot, state))
			return {
				kind: 'spot',
				spot: hot.spot,
				box: hot,
				says: hot.spot === 'stone' ? stoneSays : hintOf(hot.spot, state),
			};
		const cat = catAt(seed, serverNow() / 1000);
		if (Math.abs(x - cat.x) <= 11 && y <= cat.y + 1 && y >= cat.y - 20)
			return {
				kind: 'cat',
				box: { x: cat.x - 11, y: cat.y - 14, w: 22, h: 15 },
				says: 'Pet the cat',
			};
		return undefined;
	}

	/** What the hints need of the room, as it is now. */
	const hintState = $derived<HintState>({
		lampOn: !lounge?.lampOff,
		fire,
		onAir,
		running: !!running,
		season: seasonOf(new Date()),
		match: !!table && table.phase !== 'over',
	});

	/** What the pointer is on now, marked in the room and named over it. */
	let over = $state.raw<Over>();
	/** A phone has no hover: a tap says what it did, for a moment, or what a second one opens. */
	let tapped = $state.raw<Over>();
	let tapTimer = 0;
	const named = $derived(tapped ?? over);
	/** Where the label stands: over the box, inside the part of the room on screen. */
	const label = $derived.by(() => {
		if (!named || !pan) return undefined;
		const { ox, oy } = middleOf(roomW, roomH, cinema);
		const { box } = named;
		const half = Math.min(LABEL_HALF_W, boxW / 2);
		const mid = (ox + box.x + box.w / 2) * scale;
		const above = top + (oy + box.y - 4) * scale;
		// Nothing above the room's top edge: it hangs under the box instead.
		const under = above < 36;
		return {
			x: Math.min(
				Math.max(mid, pan.scrollLeft + half),
				Math.max(pan.scrollLeft + boxW - half, pan.scrollLeft + half),
			),
			y: under ? top + (oy + box.y + box.h + 4) * scale : above,
			under,
		};
	});
	function say(what: Over) {
		clearTimeout(tapTimer);
		tapped = what;
		tapTimer = window.setTimeout(() => (tapped = undefined), TAP_HINT_MS);
	}
	$effect(() => () => clearTimeout(tapTimer));
	const same = (a: Over | undefined, b: Over | undefined) =>
		a?.kind === b?.kind &&
		a?.id === b?.id &&
		a?.seat === b?.seat &&
		a?.spot === b?.spot &&
		a?.box.x === b?.box.x &&
		a?.says === b?.says;
	function move(e: PointerEvent) {
		if (e.pointerType === 'touch') return;
		const now = overAt(e);
		if (!same(now, over)) over = now;
	}

	/** A right-click on a figure is a click on them; elsewhere, the browser's. */
	function rightClick(e: MouseEvent & { currentTarget: HTMLElement }) {
		const id = overAt(e)?.id;
		if (!id) return;
		e.preventDefault();
		over = undefined;
		touch(id, e);
	}

	function click(e: MouseEvent & { currentTarget: HTMLElement }) {
		const hit = overAt(e);
		if (!hit) {
			tapped = undefined;
			return;
		}
		const { spot } = hit;
		if (
			(e as Partial<PointerEvent>).pointerType === 'touch' &&
			hit.kind !== 'who'
		) {
			// Away from the room only on a second tap: the first says where to.
			const first = !same(hit, tapped);
			say(hit);
			if (spot && leaves(spot) && first) return;
		}
		// What it said is no longer so; the next move of the pointer says it anew.
		over = undefined;
		if (hit.id) touch(hit.id, e);
		else if (hit.seat) live?.room({ seat: hit.seat });
		else if (hit.kind === 'cat') {
			ownPets++;
			wake();
			flip({ pet: true });
		} else if (spot === 'lamp') {
			flip({ lampOff: !lounge?.lampOff });
			flipped('lamp');
		} else if (spot === 'window') {
			panel = 'room';
		} else if (spot === 'clock') {
			cuckooUntil = clock + 3;
			ring('cuckoo', 'cuckoo', CLOCK_X, 'The cuckoo clock', 3);
		} else if (spot === 'deck') {
			panel = 'radio';
		} else if (spot === 'stove') {
			flip({ fire: !fire });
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
		else if (spot === 'laptop' && running)
			void goto(sessionPath(station, running.id));
	}

	/**
	 * Anything that changes what house radio plays starts it from the top of
	 * a record or tune, on every screen at once: the skip goes with it.
	 * Nothing here touches the room's mood or its lights.
	 */
	const retune = (style: RadioPick) =>
		flip(radioRetune(station, lounge, style, serverNow()));

	/**
	 * A change to the room for everyone: only what it names, which the hub
	 * lays over the room as it is, so a flip from someone else in the same
	 * moment stands too.
	 */
	const flip = (op: LoungeOp) => live?.room({ lounge: op });

	/** Next track, for everyone. */
	const next = () => retune(pick);

	/** House radio on the deck, as a song would go on. */
	const playRadio = () => live?.jukebox({ action: 'add', radio: true });
	/** Off the deck and out of the queue. */
	const stopRadio = () => live?.jukebox({ action: 'radioOff' });

	/** How tall a panel may stand under a picture on the wall: nothing lies on the player. */
	const panelMost = $derived.by(() => {
		if (!cinema) return undefined;
		const cloth = wallScreen(roomW, roomH);
		return boxH - (top + (cloth.y + cloth.h + 3) * scale) - bar - 12;
	});

	/** The dock's open panel: what plays, or how the room looks. */
	let panel = $state<Panel>('');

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
			r.inVoice && mixer.riderGain(r.id) === 0 && 'muted for you',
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
					oncontextmenu={rightClick}
					onpointermove={move}
					onpointerleave={() => (over = undefined)}
					style:cursor={over ? 'pointer' : 'default'}
					class="absolute bottom-0 left-0 block [image-rendering:pixelated]"
					style:width="{roomW * scale}px"
					style:height="{roomH * scale}px"
					aria-label="The lounge: who is in the call, on the sofa, the cushions or a trainer. Click someone for a heart and more, yourself to wave or change your look, or a free place to sit there. The lamp and the stove change the room for everyone, and the window and the record player open the same panels as the Room and Radio buttons; the cat, the clock, the goldfish and the plant answer you. The logbook on the desk holds your own numbers, the km stone your crew's km, and the arcade cabinet six games and Töggeli."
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
								{@attach contextMenu(() => peopleMenu(tag.id))}
								onclick={(e) => touch(tag.id, e)}
								title={r.you
									? 'You: your look, a wave, a dance'
									: `${r.name}, ${upTo(r.id)}`}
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
										class="{METAL_BG[
											metalOf(levelFromXp(r.totalXp))
										]} shrink-0 rounded-sm px-1 py-px tabular-nums"
									>
										{levelFromXp(r.totalXp)}
									</span>{/if}
								<span class="min-w-0 truncate">{r.name}</span>
								{#if r.muted && !r.away}<MicOff
										size={12}
										class="text-muted shrink-0"
									/>{/if}
								{#if r.inVoice && mixer.riderGain(r.id) === 0}<VolumeX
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
				<!-- XP for being here: seen, never said, every few minutes. Under where
				     a neighbour's banner hangs. -->
				<div aria-hidden="true">
					{#each gains as { gain, at } (`${gain.id} ${at}`)}
						{@const tag = tags.find((t) => t.id === gain.id)}
						{#if tag && !cheering.some((c) => c.cheer.id === gain.id)}
							<p
								in:enter={{ y: 16 }}
								out:exit={{ y: -12 }}
								data-testid="xp-gain"
								class="font-display pixel-words text-ink pointer-events-none absolute -translate-x-1/2 -translate-y-full leading-none font-bold whitespace-nowrap tabular-nums {scale >=
								4
									? 'text-base'
									: 'text-sm'}"
								style:left="{tag.x * scale}px"
								style:top="{top + (tag.head - 2) * scale}px"
							>
								+{gain.xp} XP
							</p>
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
				{#if named && label}<p
						role="status"
						class="bg-surface-raised text-ink border-frame pointer-events-none absolute z-10 w-max max-w-64 -translate-x-1/2 rounded-md border px-2.5 py-1.5 text-center text-xs font-medium shadow-lg {label.under
							? ''
							: '-translate-y-full'}"
						style:left="{label.x}px"
						style:top="{label.y}px"
					>
						{named.says}
						{#if tapped?.spot && leaves(tapped.spot)}<span
								class="text-muted block font-normal"
							>
								Tap again to go
							</span>{/if}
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
		<LoungeDock
			{side}
			bind:panel
			most={panelMost}
			bind:height={barH}
			playing={onAir && !!deck?.playing}
			match={table
				? `${players[0]} ${table.leftGoals}:${table.rightGoals} ${players[1]}`
				: ''}
			furnish={() => (furnishing = true)}
			seen="{albumSeen} of {VISITORS.length}"
			album={() => (browsing = true)}
			arcade={playGame}
			toeggeli={openToeggeli}
		>
			{#snippet radio()}<RadioPanel
					{onAir}
					queued={radioQueued}
					{pick}
					title={nowPlaying.title}
					by={nowPlaying.by}
					play={playRadio}
					stop={stopRadio}
					{next}
					tune={(p) => {
						if (p !== pick) retune(p);
						if (!onAir && !radioQueued) playRadio();
					}}
				/>{/snippet}
			{#snippet room()}<RoomPanel
					{mood}
					weather={weatherOf(lounge)}
					lampOn={!lounge?.lampOff}
					{fire}
					set={flip}
				/>{/snippet}
		</LoungeDock>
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
