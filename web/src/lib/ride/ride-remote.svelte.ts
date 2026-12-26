import { tabId } from '#lib/channel/rejoin.ts';
import { deviceWord } from '#lib/device.svelte.ts';
import { clockActions, pauseOf } from '#lib/ride/remote-blocks.ts';
import { shiftAnswer } from '#lib/ride/easier-harder.ts';
import { gearsEnabled } from '#lib/ride/gears-enabled.ts';
import { createRemoteRunner } from '#lib/ride/keys.ts';
import { createRideShift } from '#lib/ride/ride-shift.ts';
import { offeredActions, viewNow } from '#lib/ride/ride-offers.svelte.ts';
import type { RoadAlone } from '#lib/ride/road-alone.svelte.ts';
import { riderLane } from '#lib/rider-lane.svelte.ts';
import { DEFAULTS } from '#lib/workout/guards.ts';
import type { createRideSession } from '#lib/workout/session.svelte.ts';
import { askCamera, askPhoto } from '#lib/world/ride-view.ts';

type Session = ReturnType<typeof createRideSession>;

/**
 * The phone remote of the device's ride alone (#4425), the way a voice
 * channel's connection serves it for a ride there (#3217): this screen claims
 * the rider's lane while it rides alone, runs the phone's presses through the
 * same paths as the keys, and answers with its gear, pause and view. Talk and
 * Cheer have no call or channel here, so the phone draws neither.
 *
 * Called in the ride alone's effect root (ride-alone-effects.svelte.ts).
 */
export function serveRideRemote(ride: {
	session: () => Session | null;
	road: () => RoadAlone | null;
	/** The workout is the ramp test. */
	ramp: () => boolean;
}) {
	// The workout under way, count-in included; its summary is no ride.
	const workout = () => {
		const s = ride.session();
		return s && s.state !== 'idle' && s.state !== 'done' ? s : null;
	};
	const road = () => {
		const r = ride.road();
		return r?.solo.trainer ? r : null;
	};
	const riding = () => !!workout() || !!road();
	// The ramp test's clock is the test's: a pause or a skipped step spoils the
	// FTP it measures, and its screen has neither, so the phone has none.
	const clocked = () => (ride.ramp() ? null : workout());

	// The tab label as the sensor claim sends it (sensor-claim.ts): blocked
	// storage is one label in every tab, so it sends none.
	$effect(() => {
		const tab = tabId();
		riderLane.claimRide(
			riding(),
			tab === 'no-storage' ? '' : tab,
			deviceWord(),
		);
	});

	// One shifter for the phone's taps, as the riding screen's keys have theirs.
	const shift = $derived.by(() => {
		const s = workout();
		if (s) return createRideShift(s);
		return road()?.solo.shift ?? null;
	});
	const remote = createRemoteRunner(
		{
			shifts: () => gearsEnabled('phone') && !!shift,
			press: (dir, source) => shift?.press(dir, source),
			release: (source) => shift?.release(source),
			// With the phone's gears off a tap is the bias, as the ride's own
			// − and + move it (#4163). A road's watts are the road's.
			trim: (dir) => workout()?.nudgeBias(dir * DEFAULTS.biasStep),
		},
		() => {},
		{
			// Pause, Resume, Skip block and +1 min, where the screen offers them.
			...clockActions(clocked),
			// The view switch's segments, ⚑, TV and End: the screen's own
			// controls run them, where it draws them (ride-offers).
			...offeredActions(),
			camera: () => void askCamera(),
			photo: () => void askPhoto(),
		},
	);

	const sayGear = () => {
		const s = workout();
		const r = road();
		const answer = s
			? shiftAnswer(s, { bias: s.bias })
			: r
				? shiftAnswer(r.solo, null)
				: null;
		if (answer) riderLane.sendGear(answer);
	};
	const sayPause = () => {
		if (riding()) riderLane.sendPause(pauseOf(clocked()));
	};
	const sayView = () => {
		if (riding()) riderLane.sendView(viewNow());
	};
	$effect(sayGear);
	$effect(sayPause);
	$effect(sayView);
	$effect(() => {
		const off = riderLane.onRemote((cmd) => {
			remote.run(cmd);
			if (cmd.action === 'talk-keepalive') return;
			sayGear();
			sayPause();
			// A view, TV or flag press is answered by sayView's effect once the
			// screen has turned (connection.svelte.ts says why).
			if (cmd.action === 'sync') sayView();
		});
		return () => {
			off();
			remote.stop();
		};
	});
}
