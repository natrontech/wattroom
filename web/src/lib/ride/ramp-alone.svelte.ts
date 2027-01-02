import { drawsTheRide } from '#lib/ride/ride-screens.ts';
import { stampFtpAfter } from '#lib/ride/save.ts';
import { play } from '#lib/sound/cues.ts';
import { toasts } from '#lib/toast.svelte.ts';
import { RAMP, rampOver } from '#lib/workout/ramp.ts';
import { SIGNAL_LOST_MS } from '#lib/workout/ride-state.ts';
import type { createRideSession } from '#lib/workout/session.svelte.ts';

type Session = ReturnType<typeof createRideSession>;

/**
 * The ramp test, held as the device's one ride (ADR-0093): the workout
 * session is `theRide`'s, and this is what makes it a test. It notices the
 * end, and it stamps the FTP the test produced onto the ride it became. Its
 * effects live in a root of their own, so the test runs on while the rider
 * reads the crew. `dispose` lets it go with the session.
 */
export function holdRampAlone(deps: { session: Session }) {
	const { session } = deps;
	// The ramp part is over (#4558): blown, ridden to its last step, or
	// stopped with I'm done. The ride runs on into its cool-down; only End
	// ride, or the cool-down running out, ends it.
	let done = $state(false);
	// Where the ramp part ended: the clock and the samples it had. The FTP
	// and the steps count from these, never from the cool-down after them.
	let rampSeconds = $state(0);
	let rampSamples = $state(0);
	const coolIndex = () => session.segments.length - 1;

	function endRamp() {
		if (done) return;
		done = true;
		rampSeconds = session.elapsed;
		rampSamples = session.recording.length;
		if (session.state === 'done') return;
		// Straight to the cool-down: the trainer drops to its easy target now.
		for (let i = 0; i < session.segments.length; i++) {
			if (session.info.segmentIndex >= coolIndex()) break;
			session.skip();
		}
		play('finish', { say: 'Test over' });
		// The ride's own screen says it in a panel, which this would cover.
		if (!drawsTheRide(location.pathname))
			toasts.push('Test over · cool-down. End ride whenever you like.');
	}
	// The number this test produced, once the rider accepts it (#1572), and
	// the ride the test became, once its save answers. They arrive in either
	// order: accepted in the cool-down, the ride is not saved yet.
	let producedFtp: number | null = null;
	let rideId: string | null = null;
	let ftpMarkStatus = $state<string | null>(null);
	let ftpMarked = false;

	// The FTP onto the ride the test became, once both halves exist, once.
	// `ftp_watts` on that row is the number the ride was scored against, so
	// the trend drew the ramp's result a ride late; this puts the mark on the
	// ramp itself. A call, not an effect: Test again in the cool-down lets
	// the test go before its save answers, and the mark is still that ride's.
	function markFtp() {
		if (!rideId || !producedFtp || ftpMarked) return;
		ftpMarked = true;
		void stampFtpAfter(rideId, producedFtp).then((message) => {
			// The FTP is already on the account; only the chart mark is lost,
			// so this says exactly that rather than reading as a lost test.
			if (message)
				ftpMarkStatus = `${message} Your FTP is saved — the chart picks it up on your next ride.`;
		});
	}

	// The trainer went and the test waited for it: the seconds before it was
	// back on its target say nothing of the rider, so the end is judged from
	// the first one after.
	let away = false;
	let judgedFrom = 0;

	const dispose = $effect.root(() => {
		// The rider at the end of a ramp will not press a button; the test
		// notices for them. Against the PRESCRIBED target, not the actuator's:
		// stopping is how a ramp ends, and auto-pause releases the target to
		// zero three seconds before the five the test needs, so
		// `current.target` had the rider sitting in a pause that never resolved
		// into a result (#792).
		$effect(() => {
			if (done) return;
			if (session.trainerGone) away = true;
			else if (session.state === 'running') away = false;
			// Nor do the warm-up's: half of a low FTP is under what the first
			// step asks, and read as a rider who had blown the second it began.
			if (away || session.elapsed <= RAMP.warmupSeconds)
				judgedFrom = session.recording.length;
			const from = Math.max(
				judgedFrom,
				session.recording.length - RAMP.failSeconds,
			);
			const trailing = session.recording.slice(from).map((s) => ({
				watts: s.watts,
				target: session.info.targetWatts ?? 0,
			}));
			// The rows above are stamped with the target NOW: while no sample
			// lands they are a frozen record under a climbing target, which read
			// as a failure and ended a test on a Bluetooth glitch (#1794). The
			// tick still re-runs this every second, so the moment samples return
			// it looks again.
			const last = session.sample;
			const stale = !last || Date.now() - last.at > SIGNAL_LOST_MS;
			// The cool-down block reached is the last step ridden through.
			const cooling = session.info.segmentIndex >= coolIndex();
			if (
				rampOver(
					session.state === 'done' || cooling,
					session.elapsed,
					trailing,
					{
						stale,
						released: session.spiralActive,
					},
				)
			)
				endRamp();
		});
	});

	return {
		/** The test is over: by its own end, or by I'm done. The ride may
		 *  still be in its cool-down. */
		get done() {
			return done;
		},
		/** The ramp part's own clock: the cool-down never counts as a step. */
		get elapsed() {
			return done ? rampSeconds : session.elapsed;
		},
		/** The ramp part's power, for the FTP: never the cool-down's. */
		get watts() {
			const samples = done
				? session.recording.slice(0, rampSamples)
				: session.recording;
			return samples.map((s) => s.watts);
		},
		/** Its heart rate, for the LTHR suggestion. */
		get heartRates() {
			return session.recording
				.slice(0, done ? rampSamples : undefined)
				.map((s) => s.heartRate ?? 0);
		},
		get ftpMarkStatus() {
			return ftpMarkStatus;
		},
		/** I'm done, after its confirm (#2623). */
		stop() {
			endRamp();
		},
		/** The rider kept the number the test produced (#1572). */
		accept(ftp: number) {
			producedFtp = ftp;
			markFtp();
		},
		/** The ride the test became is on the account, as `id`. */
		saved(id: string) {
			rideId = id;
			markFtp();
		},
		dispose,
	};
}

export type RampAlone = ReturnType<typeof holdRampAlone>;
