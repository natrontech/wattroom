import { account } from '#lib/account.svelte.ts';
import { api } from '#lib/api.ts';
import type { Medal } from '#lib/components/MedalCard.svelte';
import { MEDAL_META } from '#lib/medals.ts';
import { MinRideSamples, type RaceBracket } from '#lib/protocol.ts';
import type { LiveRider } from '#lib/channel/types.ts';
import type { RideBatzen } from '#lib/ride/batzen.ts';
import type { RoadSample } from '#lib/ride/road-recap.ts';
import type { RideKind } from '#lib/ride/recap-frame.ts';
import type { createRecording } from '#lib/session/recording.svelte.ts';
import { untrack } from 'svelte';

/**
 * What the summary card draws, taken when the session closes (#2603). The
 * live values move on under it — the coach's next pick turns the phase back
 * to idle within a second, and the next countdown clears the recording — so
 * the card holds what the close drew until the rider is done with it.
 */
export interface SummaryCard {
	/** The session it closes — what a dismissal is remembered by. */
	sessionId: string;
	samples: ReturnType<typeof createRecording>['samples'];
	workoutName: string;
	/** The session's mode, for the card's eyebrow (#3686). */
	kind: RideKind;
	riders: LiveRider[];
	ftp: number;
	execution: number | undefined;
	/** The ride's live stats at the close: its time inside the bands. */
	stats: ReturnType<typeof createRecording>['live'];
	/** A race's results per Category (#3779): only on the tick, and only
	 *  for the game's linger, so the card keeps them. */
	race?: RaceBracket[];
}

/**
 * Session close (#39's summary design): my own samples this session become
 * the summary, and my medal — if the session awarded one — comes back with
 * the ride the pipeline saved for me, a moment after it commits (#2522).
 */
/**
 * The closes this tab's rider has already dismissed (#2603). The summary is
 * mounted per page, and the session's page hands off to its channel's at the
 * close (#2600) — a dismissal inside that hand-off came back on the next
 * mount. Per tab and per sitting, like the recording it summarises.
 */
const dismissedCloses = new Set<string>();
/**
 * Who rode each session, as last seen while its timeline ran (#3686). The
 * hub's tick at the close says nobody rides, since no session is open, and
 * the close usually lands on another mount — the session's address lets go
 * for the channel's — so it is kept here, the way the dismissals are.
 */
const rodeIn = new Map<string, LiveRider[]>();

export function createSummary(deps: {
	recording: ReturnType<typeof createRecording>;
	phase: () => string | undefined;
	/**
	 * When the timeline started, by the server's clock (`tick.at − elapsed`)
	 * — the same arithmetic the saver dates the ride with, so a late joiner's
	 * ride is found too (#1537).
	 */
	startedAt: () => number | undefined;
	myName: () => string | undefined;
	myId: () => string | undefined;
	myExecution: () => number | undefined;
	/** What the card keeps at the close, beside the rider's own samples. */
	sessionId: () => string | undefined;
	workoutName: () => string | undefined;
	kind: () => RideKind;
	riders: () => LiveRider[];
	ftp: () => number;
	/** A race's results on the tick, where a race can run. */
	race?: () => RaceBracket[] | undefined;
}) {
	let dismissed = $state(false);
	let card = $state<SummaryCard | null>(null);
	let medalBase = $state<Omit<Medal, 'xp'> | undefined>(undefined);
	// The pipeline's XP for the ride the session saved (#1411): the card said
	// "0 XP" to everyone. Shown once the ride is found, never as a placeholder.
	let rideXp = $state<number | null>(null);
	let rideBatzen = $state<RideBatzen | null>(null);
	let roadSamples = $state.raw<RoadSample[] | null>(null);
	const medal = $derived<Medal | undefined>(
		medalBase
			? rideXp === null
				? medalBase
				: { ...medalBase, xp: rideXp }
			: undefined,
	);
	let fetched = false;
	// The ride the session saved for me (#1331): the saver writes it a moment
	// after the close and nothing on the tick names it, so it is found as the
	// newest crew ride on the account — asked once the pipeline has had its
	// tick or two, and once more if it has not landed yet. A crew ride names
	// its voice channel (#2443); `room` is only ever set on one from before.
	let rideId = $state<string | null>(null);
	// The looks ran out, or one was refused (#2631): the ride is saved or on
	// its way, and the summary says where rather than dropping the link.
	let rideLate = $state(false);
	let sessionStart = 0;
	function findMyRide(attempt: number) {
		void api<{
			rides?: {
				id: string;
				startedAt: string;
				inSession?: boolean;
				channel?: { id: string };
				xp?: number;
			}[];
		}>('/api/rides').then((res) => {
			if (!res.ok) {
				rideLate = true;
				return;
			}
			const mine = (res.data.rides ?? []).find(
				(r) =>
					(r.channel || r.inSession) &&
					Date.parse(r.startedAt) >= sessionStart - 60_000,
			);
			if (mine) {
				rideId = mine.id;
				rideXp = mine.xp ?? null;
				void readMedal(mine.id);
				// The ride has landed: what it suggests rides on /api/me (#2626).
				void account.load();
			} else if (attempt < 2) setTimeout(() => findMyRide(attempt + 1), 3000);
			else rideLate = true;
		});
	}

	/** A medal hangs off the ride it was won on (medals.ride_id), so it is
	 *  read from that ride — mine, by construction, and this session's. */
	async function readMedal(id: string) {
		const res = await api<{
			medals?: { kind: string }[];
			batzen?: RideBatzen;
			samples?: RoadSample[];
		}>(`/api/rides/${id}`);
		// What the ride paid and where it rode ride the same read (#4515,
		// #4516): the rider's own. The session's recording keeps watts alone;
		// the saved ride keeps the metres the bunch placed them at.
		if (res.ok && rideId === id) {
			rideBatzen = res.data.batzen ?? null;
			const samples = res.data.samples ?? [];
			roadSamples = samples.some((s) => (s.m ?? 0) > 0)
				? samples.map(({ watts, m, alt }) => ({ watts, m, alt }))
				: null;
			// A page reloaded mid-session recorded only what came after: the
			// card then draws the ride the server saved, which has all of it.
			if (card && samples.length > card.samples.length)
				card.samples = samples.map(({ watts }) => ({ watts }));
		}
		const won = res.ok ? res.data.medals?.[0] : undefined;
		if (!won) return;
		const meta = MEDAL_META[won.kind];
		const kjTotal = Math.round(
			(card?.samples ?? []).reduce((sum, s) => sum + s.watts, 0) / 1000,
		);
		// The big number is the medal's own metric or nothing (#1412): only
		// Metronome is an execution score; Diesel is variability, Hammer 5 s
		// w/kg, and neither is known here.
		const scored = won.kind === 'metronome';
		medalBase = {
			name: meta?.name ?? won.kind,
			criterion: meta?.criterion ?? '',
			rider: deps.myName() ?? 'You',
			value: scored
				? String(Math.round((deps.myExecution() ?? 0) * 100))
				: undefined,
			unit: scored ? '%' : undefined,
			kj: kjTotal,
		};
	}

	$effect(() => {
		const phase = deps.phase();
		const id = deps.sessionId();
		if (!id || (phase !== 'running' && phase !== 'paused')) return;
		const now = deps.riders();
		if (now.length > 0) rodeIn.set(id, now);
	});

	$effect(() => {
		const phase = deps.phase();
		if (phase === 'running') {
			// The rider's next session is under way: the last card goes.
			card = null;
			dismissed = false;
			fetched = false;
			medalBase = undefined;
			rideXp = null;
			rideBatzen = null;
			roadSamples = null;
			rideId = null;
			rideLate = false;
			sessionStart = deps.startedAt() ?? Date.now();
		}
		if (phase !== 'done' || deps.recording.samples.length === 0) return;
		// Taken the first time the close is seen, not only on the edge into
		// it: a page that remounts after the close (#2600) sees it done.
		if (!card)
			card = untrack(() => ({
				// Held, not copied: the recording and the roster replace their
				// arrays rather than emptying them, so these stay the close's.
				sessionId: deps.sessionId() ?? '',
				samples: deps.recording.samples,
				workoutName: deps.workoutName() ?? '',
				kind: deps.kind(),
				riders:
					deps.riders().length > 0
						? deps.riders()
						: (rodeIn.get(deps.sessionId() ?? '') ?? []),
				ftp: deps.ftp(),
				execution: deps.myExecution(),
				stats: deps.recording.live,
			}));
		// The race's card may ride a tick after the close.
		if (!card.race) {
			const race = deps.race?.();
			if (race) card.race = race;
		}
		if (fetched) return;
		fetched = true;
		// Server truth over the local clock at the close: the saver dates the
		// ride now − elapsed, and a rider who joined ten minutes in would
		// otherwise look for a ride that started after their own arrival.
		sessionStart = deps.startedAt() ?? sessionStart;
		// The pipeline commits within a tick or two of the close.
		setTimeout(() => findMyRide(0), 2500);
	});

	return {
		get medal() {
			return medal;
		},
		get dismissed() {
			return dismissed;
		},
		/** The saved ride's XP, streak bonus included (#3753). */
		get rideXp() {
			return rideXp ?? undefined;
		},
		/** What the saved ride put in the wallet (#4515), once it is read. */
		get rideBatzen() {
			return rideBatzen ?? undefined;
		},
		/** The saved ride's seconds on its road (#4516); absent off one. */
		get roadSamples() {
			return roadSamples ?? undefined;
		},
		/** The ride's own page, once the session has saved it. */
		get rideId() {
			return rideId;
		},
		/** No ride found yet, and no more looking: send the rider to Rides. */
		get rideLate() {
			return rideLate;
		},
		dismiss() {
			dismissed = true;
			if (card?.sessionId) dismissedCloses.add(card.sessionId);
		},
		/** The card, from the close until it is dismissed or the next session
		 *  runs — whatever the phase does in between. Null with nothing worth
		 *  showing (under a minute of riding, here and in the saved ride). */
		get card() {
			if (dismissed || !card || card.samples.length < MinRideSamples)
				return null;
			return dismissedCloses.has(card.sessionId) ? null : card;
		},
	};
}
