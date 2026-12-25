import { account } from '#lib/account.svelte.ts';
import { ridePath, type PlaceAddress } from '#lib/channel/address.ts';
import type { createChannelAv } from '#lib/channel/av.svelte.ts';
import { comingsAndGoings } from '#lib/channel/comings-and-goings.ts';
import { listening, playOf } from '#lib/channel/listening.svelte.ts';
import type { createChannelLive } from '#lib/channel/live.svelte.ts';
import { screenShareChanges } from '#lib/channel/screen-shares.ts';
import { announce, divertWhileRiding } from '#lib/messages/announce.ts';
import { pokeArrival, pokeFriend } from '#lib/poke.ts';
import { toasts } from '#lib/toast.svelte.ts';
import { shouldAnnounce } from '#lib/notify-once.ts';
import { notify } from '#lib/notify.svelte.ts';
import { play } from '#lib/sound/cues.ts';
import { setDucking } from '#lib/sound/duck.ts';
import { shouldDuck } from '#lib/sound/ducking.ts';
import { mixer } from '#lib/sound/mixer.svelte.ts';
import { untrack } from 'svelte';

/**
 * What the live connection says out loud, wherever in the app you are
 * standing: who arrived, stepped out or joined the call, a screen going up,
 * a poke, a DM mid-ride, a session starting — and the mix ducking under a
 * voice. Called inside the connection's effect root, so every effect here
 * ends when the connection does.
 */
export function connectionCues({
	address,
	live,
	av,
}: {
	address: PlaceAddress;
	live: ReturnType<typeof createChannelLive>;
	av: ReturnType<typeof createChannelAv>;
}): void {
	// Presence announces itself (#148) from HERE, not the page — someone
	// arriving is audible even while you are off browsing workouts; hidden
	// tabs get the browser notification instead (#202).
	let known: Set<string> | null = null;
	// The roster the last look saw: who left is no longer in this one.
	let lastRoster: { id: string; name: string }[] = [];
	let lastPhase: string | null = null;

	$effect(() => {
		const roster = live.tick?.roster ?? [];
		const ids = new Set(roster.map((rider) => rider.id));
		// Coming back announces the whole outage in one burst otherwise
		// (#1741) — the away and voice effects below already forget.
		if (live.status !== 'live') {
			known = null;
			return;
		}
		const previous = lastRoster;
		lastRoster = roster;
		if (known === null) {
			known = ids;
			return;
		}
		const before = known;
		known = ids;
		const arrived = roster.filter((rider) => !before.has(rider.id));
		const at = live.tick?.at ?? Date.now();
		if (arrived.length > 0) {
			// Once per tag across tabs, and the channel's name, not its slug.
			if (!shouldAnnounce(`join-${address.key}-${at}`, at)) return;
			play('join', {
				say: `${arrived.map((rider) => rider.name).join(', ')} joined the channel`,
			});
			notify.push(
				address.name,
				`${arrived.map((rider) => rider.name).join(', ')} joined the channel`,
				`join-${address.key}`,
				{ href: address.home },
			);
		} else if ([...before].some((id) => !ids.has(id))) {
			play('leave', {
				say: `${namesOf(previous, before, ids)} left the channel`,
			});
		}
	});

	// Stepping out is a door too (#906). An away rider stays in the
	// roster, so the pair above never fires and a channel of six can empty to
	// one in silence — the mark on their tile is on a screen nobody on a
	// bike is reading (ux.md). The same two cues a fifth down: the same
	// event, one layer in, and less final than actually leaving.
	//
	// Your own press is not special-cased here: it arrives after
	// `av.setAway` has already muted this device (#875), so the Away button
	// sounds your going itself (nav/call-menu), and coming back is the
	// first thing you hear, which is the proof the sound is back.
	let knownAway: Map<string, boolean> | null = null;
	$effect(() => {
		const roster = live.tick?.roster;
		// A drop stops the ticks, so the roster on the other side is a
		// fresh observation, not a change — without this, reconnecting
		// announces the whole outage in one burst.
		if (live.status !== 'live' || !roster) {
			knownAway = null;
			return;
		}
		const before = knownAway;
		knownAway = new Map(roster.map((rider) => [rider.id, !!rider.away]));
		if (before === null) return;
		for (const rider of roster) {
			const was = before.get(rider.id);
			// A rider the last tick did not have is arriving, not coming
			// back: that is the cue above's event, not this one's.
			if (was === undefined || was === !!rider.away) continue;
			play(rider.away ? 'leave' : 'join', {
				semitones: -7,
				say: rider.away
					? `${rider.name} stepped away`
					: `${rider.name} is back`,
			});
		}
	});

	// The voice channel says who arrived (#854). LiveKit chimes for
	// nobody, so a rider joined the call and you found out when they
	// spoke — or you did not. The channel's own join/leave cannot stand in:
	// opening the channel and entering the call are often hours apart.
	//
	// `tick.voice` and not `av.voice`: a client learns the roster from
	// LiveKit only once it has joined itself, so the local view of an
	// empty call is indistinguishable from a full one you have not
	// entered yet (protocol.go). The server's webhook answer is the only
	// one true for a rider who has not pressed Join.
	//
	// Pitched up a fifth: the same event as arriving in the channel, one
	// layer in, and siblings should sound like siblings.
	let knownVoice: Set<string> | null = null;
	$effect(() => {
		const voice = live.tick?.voice;
		// A dropped connection stops the ticks, so the roster on the other side
		// of a reconnect is a fresh observation, not a change — without
		// this, coming back announces the whole outage in one burst.
		if (live.status !== 'live' || !voice) {
			knownVoice = null;
			return;
		}
		const now = new Set(voice);
		const before = knownVoice;
		knownVoice = now;
		if (before === null) return;
		const names = new Map(
			(live.tick?.roster ?? []).map((rider) => [rider.id, rider.name]),
		);
		for (const change of comingsAndGoings(before, now, account.me?.id)) {
			const who = names.get(change.rider) ?? 'Someone';
			play(change.live ? 'join' : 'leave', {
				semitones: 7,
				say: change.live ? `${who} joined voice` : `${who} left voice`,
			});
		}
	});

	// Someone else's screen appearing announces itself (#664): while the
	// jukebox plays the stage stays on the music, so the share was one chip
	// in a picker nobody on a bike is watching. A local timeline line and
	// the join cue — something arrived in the channel — through the mixer
	// like every other cue. Only while voice is live: a drop empties the list,
	// and every share would otherwise read as ended.
	let knownScreens = new Set<string>();
	$effect(() => {
		if (av.status !== 'live') return;
		const now = new Set(
			av.stageSources
				.filter((source) => source.kind === 'screen')
				.map((source) => source.id),
		);
		const changes = screenShareChanges(knownScreens, now, account.me?.id);
		knownScreens = now;
		if (changes.length === 0) return;
		if (changes.some((change) => change.live))
			play('join', { say: 'A screen share started' });
	});

	// A DM, a poke or a bottle arriving mid-ride (#1743) does not toast:
	// a toast was the one thing on the ride that moved and was not data. The
	// sidebar's unread carries it until the ride ends.
	//
	// Running or paused, not merely countdown: the count-in is a rider
	// still walking back to the bike, and auto-pause is a rider reaching
	// for a bottle mid-interval, not a rider who has finished.
	$effect(() =>
		divertWhileRiding((arrival) => {
			// Read outside the announcing caller's reactivity: the tick is a
			// new object every second, and this must not become a dependency
			// of whatever effect happened to be running when a DM landed.
			const phase = untrack(() => live.tick?.state.phase);
			return phase === 'running' || phase === 'paused';
		}),
	);

	// A poke is delivered to every socket of this rider, and announced the
	// way every arrival is (#2721): the cue, then a toast naming who on a
	// focused screen or the notification on a hidden one, once per device.
	// A friend's is a DM line too, so the thread's poll finds it announced.
	//
	// The sender's own socket gets its poke back as the answer that it
	// landed — silence on success read as a button that did nothing.
	//
	// Each poke is handled once, by identity: this effect writes a toast,
	// and an effect that writes state is re-run by the flush that write
	// starts — the echo has no announcement dedupe to stop it, and looped.
	let heard: unknown = null;
	$effect(() => {
		const poke = live.lastPoke;
		if (poke === heard) return;
		heard = poke;
		untrack(() => {
			if (!poke?.fromId || !poke.from || !poke.at) return;
			if (poke.fromId === account.me?.id) {
				const name = live.tick?.roster?.find((r) => r.id === poke.to)?.name;
				toasts.push(`Poked ${name ?? 'them'}.`);
				return;
			}
			const { fromId, from } = poke;
			announce(
				pokeArrival(
					{ ...poke, fromId, from, at: poke.at },
					poke.dm
						? () => void pokeFriend(fromId, from)
						: () => live.poke(fromId),
					{ name: address.name, href: address.home },
				),
			);
		});
	});

	// The channel's audio follows the connection, not the page (#216): the gate
	// threshold doubles while the jukebox plays, and cues duck under a
	// voice — wherever in the app you are standing.
	$effect(() => {
		av.setDeckPlaying(!!live.tick?.jukebox?.playing);
	});
	// "Skip this one for me" ends when the deck moves on. Here and not in a
	// player: the YouTube one exists only while a video is queued, and a
	// rider who skipped a library song was never let back in. Only the call
	// has a deck, so a crew session's empty one ends nothing.
	$effect(() => {
		const deck = live.tick?.jukebox;
		if (address.avToken && deck) listening.sees(playOf(deck.current));
	});
	// The one caller (#988): the duck follows the CONNECTION, not whichever
	// page is mounted, and both the cue bus and the jukebox subscribe to
	// what it decides. Nothing here holds a timer — the hold and the
	// release live in the controller, where an effect re-running cannot
	// cancel them.
	// A crew session has no voice to duck for, and beside a call it let the
	// music back up over whoever was talking there.
	$effect(() => {
		if (!address.avToken) return;
		setDucking(shouldDuck(av.speaking, account.me?.id, mixer.duckSelf));
		// Leaving mid-sentence must not park the mix ducked forever.
		return () => setDucking(false);
	});

	// A session starting is the one event nobody wants to miss (#202).
	$effect(() => {
		const phase = live.tick?.state.phase ?? null;
		const before = lastPhase;
		lastPhase = phase;
		if (
			before !== null &&
			before !== phase &&
			(phase === 'countdown' || phase === 'running') &&
			before !== 'countdown' &&
			before !== 'paused'
		) {
			const at = live.tick?.at ?? Date.now();
			if (shouldAnnounce(`session-${address.key}-${at}`, at))
				notify.push(
					address.name,
					'The session is starting — saddle up',
					`session-${address.key}`,
					{ href: ridePath(address, live.tick?.state.id) },
				);
		}
	});
}

/** Who left between two looks, by name from the roster that still had them. */
function namesOf(
	roster: { id: string; name: string }[],
	before: Set<string>,
	now: Set<string>,
): string {
	const gone = roster.filter(
		(rider) => before.has(rider.id) && !now.has(rider.id),
	);
	return gone.length > 0
		? gone.map((rider) => rider.name).join(', ')
		: 'Someone';
}
