import { goto } from '$app/navigation';
import { page } from '$app/state';
import type { Trainer } from '#lib/ble/trainer.ts';
import { channelConnection } from '#lib/channel/connection.svelte.ts';
import { askToEndWorkout, askToStopRamp } from '#lib/ride/end-ride.ts';
import { dockScreen, drawsTheRide } from '#lib/ride/ride-screens.ts';
import {
	quietTrainer,
	statusLine,
	trainerLine,
} from '#lib/ride/status-lines.ts';
import { theRide } from '#lib/ride/the-ride.svelte.ts';

// The riding screen the rider last had open (ADR-0093 point 5): where Open
// and End ride go. /ride until a ride has been seen on another.
let screen = $state('/ride');

/** The voice channel's ride while it is the device's ride (#4259). */
const inChannel = () =>
	theRide.alone ? null : theRide.channel?.riding ? theRide.channel : null;

/**
 * The ride dock's reading of the device's ride (ADR-0093 point 5): a
 * workout's session or a free ride on a road, whichever `theRide` holds, or
 * the voice channel's. The dock in the sidebar and its short form in a
 * phone's top bar both read it.
 */
export const rideDock = {
	get screen() {
		// A crew session's ride is on its own page: /ride would send you Home.
		const { session, current } = channelConnection;
		if (session?.riding()) return session.address.training;
		return dockScreen(screen, current?.address.training);
	},
	/** A page the rider opened: a riding screen drawing the live ride is the one to go back to. */
	saw(pathname: string) {
		if (theRide.live && drawsTheRide(pathname)) screen = pathname;
	},
	/** Time ridden: a workout's clock, or the free ride's. */
	get seconds(): number {
		const channel = inChannel();
		if (channel) return channel.seconds;
		return theRide.road?.free.seconds ?? theRide.session?.elapsed ?? 0;
	},
	/**
	 * The place the ride rides on, for the dock's eyebrow: the call or the
	 * crew session it moved to (#4259), or null for a ride alone. Its numbers
	 * stay the rider's either way; the call shows only that they ride.
	 */
	get place(): string | null {
		const channel = inChannel();
		if (!channel) return null;
		const { call, session } = channelConnection;
		return (
			[session, call].find((c) => c?.live === channel.live)?.address.name ??
			null
		);
	},
	get watts(): number {
		const channel = inChannel();
		if (channel) return channel.watts;
		return theRide.road
			? theRide.road.watts
			: (theRide.session?.sample?.watts ?? 0);
	},
	/** The trainer went quiet: the watts are not live. */
	get stale(): boolean {
		const channel = inChannel();
		if (channel) return channel.stale;
		return theRide.road ? theRide.road.stale : theRide.signalLost;
	},
	/**
	 * The ride's critical status (errors.md: persistent, never a toast): the
	 * trainer lost, with its one button, then no crash safety, with none.
	 */
	get status(): {
		text: string;
		alert: boolean;
		action?: string;
		name?: string;
	} | null {
		const channel = inChannel();
		// The frame's ChannelStatus says a channel ride's, once (#2885), but not
		// your own workout's: that one took the trainer, and only its page says.
		if (channel && !channel.ownRide.riding) return null;
		const session = channel ? channel.ownRide.session : theRide.session;
		const road = channel ? null : theRide.road;
		if (rideDock.stale)
			return {
				...trainerLine(
					quietTrainer((road?.solo ?? session)?.trainerStatus),
					!road && session?.state === 'autopaused',
				),
				alert: true,
			};
		if (!channel && theRide.noCrashSafety)
			return { text: statusLine('no-crash-copy').text, alert: false };
		return null;
	},
	/** Ride on with the trainer the chooser picked (#1847). */
	repair(next: Trainer) {
		const own = inChannel()?.ownRide;
		if (own?.riding) own.session?.repair(next);
		else if (theRide.road) theRide.road.solo.repair(next);
		else if (theRide.session) theRide.session.repair(next);
		// The ride was put away while it paired: nobody else would let it go.
		else void next.disconnect();
	},
	/**
	 * The riding screen's End ride, from the dock: a workout asks first, as
	 * there (#2623), and either ends on its closing card there. The count-in
	 * has nothing ridden yet, so it only cancels, as its screen's Cancel does.
	 */
	async end() {
		const channel = inChannel();
		if (channel) return endInChannel(channel);
		const session = theRide.session;
		const road = theRide.road;
		const ramp = theRide.ramp;
		if (session?.state === 'countdown') return theRide.cancelCountdown();
		const ask = road ? null : ramp ? askToStopRamp : askToEndWorkout;
		if (ask && !(await ask())) return;
		// The screen first: a save that answers with no page drawing the ride
		// lands as a toast instead of on its card (#1544).
		await goto(rideDock.screen);
		// A leave guard (an editor's unsaved changes) can keep the rider where
		// they were: the ride then rides on.
		if (!theRide.live || !drawsTheRide(page.url.pathname)) return;
		if (road) await road.end();
		else if (ramp) ramp.stop();
		else session?.stop();
	},
};

/** The channel's End ride, from the dock: its free ride, or your own workout. */
async function endInChannel(channel: NonNullable<typeof theRide.channel>) {
	const own = channel.ownRide;
	if (own.session?.state === 'countdown') return own.cancel();
	if (own.riding && !(await askToEndWorkout())) return;
	await goto(rideDock.screen);
	if (!theRide.live || !drawsTheRide(page.url.pathname)) return;
	if (own.riding) own.session?.stop();
	else channel.endFree();
}
