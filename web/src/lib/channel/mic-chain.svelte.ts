/**
 * This machine's microphone (#892): capture → meter → gate → published track,
 * and everything that decides whether anything reaches the call.
 *
 * The mic path (#151, SPEC voice channel audio): capture (browser DSP on) →
 * starting gain (#2120) → noise cancellation → meter → gate gain and lift →
 * published track. The gate drives the GAIN, never the track's mute — a muted track
 * broadcasts state, and a gate that flaps everyone's muted chip per pause in
 * speech is worse than no gate.
 *
 * A HANDHELD takes none of that: it publishes the capture as it comes and the
 * mic button is the gate, because holding a capture open is what puts the
 * call on a phone's earpiece. `open()` has the why; docs/SPEC.md has it as a
 * product fact.
 *
 * Split out of `av.svelte.ts`, which was one closure wide enough that a
 * cross-wired bug looked local. The host owns the LiveKit connection and hands
 * this two functions to reach it, so nothing here imports the SDK.
 */
import { watchMicHealth } from '#lib/channel/mic-health.ts';
import { glideTo } from '#lib/sound/glide.ts';
import {
	GATE_ATTACK_MS,
	GATE_RELEASE_MS,
	GATE_SHUT,
	type GateState,
	NOISE_DB,
	type NoiseStrength,
	gateStep,
} from '#lib/channel/gate.ts';
import { type MicDevices, captureMic } from '#lib/channel/capture.ts';
import { type Denoiser, createDenoiser } from '#lib/channel/denoiser.ts';
import { createGateSettings } from '#lib/channel/gate-settings.svelte.ts';
import { canPickOutput } from '#lib/channel/av-output.ts';
import {
	type MicMeter,
	type VoiceGate,
	type VoiceState,
	createMicMeter,
	createVoiceGate,
} from '#lib/channel/mic-level.ts';
import {
	STARTING_GAIN_GLIDE_MS,
	type StartingGain,
	createStartingGain,
} from '#lib/channel/starting-gain.ts';

export interface MicChainHost {
	/** The rider's chosen input, and what to do when that choice is gone. */
	devices: MicDevices;
	/** Put the transmit track on the wire. A no-op outside a call. */
	publish(track: MediaStreamTrack): Promise<void>;
	unpublish(track: MediaStreamTrack): void;
	/** Is this machine actually transmitting — is anyone on the other end? */
	live(): boolean;
	/** The level the call hears: 0 whenever nothing is getting through. */
	heard(level: number): void;
	/** The meter has gone; nothing is left to report the rider falling quiet. */
	silenced(): void;
	/** The capture device went away under an open mic (#640). */
	captureLost(): void;
	/**
	 * Is this a machine held in the hand? A phone publishes its capture as it
	 * comes — `open()` says why, and it is not a preference.
	 */
	handheld(): boolean;
}

interface Chain {
	/** null on a handheld: there is no graph, the capture IS the track. */
	ctx: AudioContext | null;
	raw: MediaStream;
	/** The capture's way into the graph, swapped when the rider switches mics. */
	source: AudioNode | null;
	/** The input it opened, '' for the browser's default. */
	mic: string;
	/** The rider's pick it opened on, '' when it opened on none. */
	pick: string;
	/** What the system's default was when it opened (Chromium names it). */
	defaultMic: string;
	gain: GainNode | null;
	/** The starting gain's node and its model; null on a handheld. */
	lift: { node: GainNode; model: StartingGain; aimed: number } | null;
	meter: MicMeter | null;
	/** The audio-thread gate; null on a handheld and where no worklet runs. */
	voice: VoiceGate | null;
	/** Noise cancellation, once it has loaded and been wired in front of the gate. */
	denoiser?: Denoiser;
	/** It is on its way: one load at a time. */
	denoising?: boolean;
	track: MediaStreamTrack;
	/** The capture track being watched for `ended` (#640). */
	capture: MediaStreamTrack | undefined;
	/** Stops watching it for a silent death (#4220). */
	unwatch?: () => void;
}

export type MicChain = ReturnType<typeof createMicChain>;

/** SPEC (#4161): a chosen mic that sends pure silence this long is cut off. */
export const SILENT_MS = 3000;
/**
 * Pure silence, as the meter reads it: the envelope of a mic that went to
 * zeros, or of the one before it, is under this by SILENT_MS. The quietest
 * real mic stays well over it, noise cancellation and all.
 */
const DEAD_LEVEL = 1e-9;
/** SPEC: how long an open waits for noise cancellation before going live. */
export const DENOISE_WAIT_MS = 1000;
/**
 * A mic recovered by itself that dies again inside this is not coming back
 * by itself (#4220): the rider is told, and Reconnect is theirs.
 */
export const RECOVER_MS = 30_000;

export function createMicChain(host: MicChainHost) {
	const settings = createGateSettings();
	let chain: Chain | null = null;
	/** Bumped by every close: an open still on its way that finds it moved stands down. */
	let epoch = 0;
	/** The open or mic test under way: a pick made inside it waits for it. */
	let opening: Promise<unknown> = Promise.resolve();
	/** Bumped by every switch of mic, so only the last one of a few lands. */
	let switches = 0;
	let gate: GateState = GATE_SHUT;
	let level = $state(0);
	let transmitting = $state(false);
	let testing = $state(false);
	/** The mic is opening: the device takes from ~0.1 s to a few seconds. */
	let starting = $state(false);
	/**
	 * The capture died under us (#640): a headset unplugged, Bluetooth dropping
	 * to its phone profile, another app taking the device. Where we publish our
	 * own WebAudio track, LiveKit's device-loss recovery never sees it — the
	 * destination keeps emitting silence and nothing notices. `ended` on the
	 * capture is watched on both paths regardless, so the rider is told the
	 * same way whichever one they are on. Persistent until
	 * the mic is open again: the rider three metres away has to be able to see
	 * why the call stopped hearing them.
	 */
	let fault = $state(false);
	/** Noise cancellation asked for and not running, and why: it did not load,
	 *  it was too heavy for this machine, or this browser has no worklet. */
	let noiseFault = $state<'' | 'load' | 'slow' | 'browser'>('');
	/** Asked for and still loading: the gate works alone until it is in. */
	let noiseLoading = $state(false);
	/** It is in the graph now, cleaning what the mic picks up. */
	let noiseRunning = $state(false);
	/** The level it was given, beside `level`, which is what it left. */
	let before = $state(0);
	/** How many dB quieter it makes the room; null until a pause was heard. */
	let removed = $state<number | null>(null);
	/** The open mic has sent nothing but digital silence for SILENT_MS. */
	let silent = $state(false);
	/** The mic in use by name, when the rider's pick would not open. */
	let instead = $state('');
	/** The mark the audio-thread gate last reported: the room's, when automatic. */
	let marked = $state(0);
	/** What the audio-thread gate was last told, so a level post sends nothing new. */
	let sent = '';

	/**
	 * The capture ended without us asking (#640). `stop()` never fires this and
	 * `close()` unhooks it first anyway, so what arrives here is the device going
	 * away under a mic the rider believes is open — or under a mic test, which
	 * ends the same way and leaves the same fault to show.
	 */
	function onCaptureEnded() {
		if (chain && !testing) recover(chain);
		else lose();
	}

	/** The mic is gone and stays gone: persistent status (#640). */
	function lose() {
		fault = true;
		close();
		host.captureLost();
	}

	/**
	 * A live mic that died, by `ended` or silently (#4220), opens again on
	 * whatever the machine has now: the rider pressed nothing and meant to
	 * be heard. Once per RECOVER_MS; a refusal, or a second death, is a fault.
	 */
	let recovered = -Infinity;
	function recover(dead: Chain) {
		if (chain !== dead) return;
		const now = performance.now();
		if (now - recovered < RECOVER_MS) return lose();
		recovered = now;
		void open().catch(() => lose());
	}

	function watchCapture(raw: MediaStream) {
		const capture = raw.getAudioTracks()[0];
		capture?.addEventListener('ended', onCaptureEnded);
		return capture;
	}

	const capture = (hearsItself = false, strict = false) =>
		captureMic(host.devices, host.handheld(), hearsItself, strict);

	/** The audio thread gated this post itself; the rest is the same as a level. */
	function onVoice(state: VoiceState) {
		if (!chain?.voice) return;
		marked = state.threshold;
		transmitting = state.open;
		before = state.before;
		removed = state.removed;
		onLevel(state.level);
	}

	/** The mark the gate holds the rider to right now. */
	const gateAt = () => marked || settings.effective;

	/** Every level the audio thread reports: the meter's number and the gate's. */
	function onLevel(next: number) {
		level = next;
		if (next > DEAD_LEVEL) silent = false;
		liftStart();
		runGate();
		// Your own tile lights on the same measurement as everybody else's
		// (#987). What the call hears is what the gate lets through, so a level
		// under your own threshold is not you speaking — and neither is a hot
		// mic you have switched off.
		host.heard(host.live() && transmitting ? next : 0);
	}

	/**
	 * Lifts a quiet start toward where this device last settled. Re-aimed only
	 * on a real move: each glide is an automation event the param keeps.
	 */
	function liftStart() {
		const lift = chain?.lift;
		if (!lift || !chain?.ctx) return;
		const now = performance.now();
		const next = lift.model.step(level, lift.node.gain.value, gateAt(), now);
		if (Math.abs(next - lift.aimed) < 0.02) return;
		lift.aimed = next;
		glideTo(
			lift.node.gain,
			next,
			chain.ctx.currentTime,
			STARTING_GAIN_GLIDE_MS,
		);
	}

	/**
	 * capture → starting gain → level → gate gain. The caller connects the gain
	 * to wherever the audio is going: the call, or your own ears.
	 */
	async function build(hearsItself = false) {
		const { raw, mic } = await capture(hearsItself);
		// Opus's rate, not the output device's (#1340): a context left to
		// default follows the speakers — 44.1 kHz on plenty of Macs and DACs —
		// and the mic is then resampled 48 → 44.1 → 48 on its way to the wire.
		const ctx = new AudioContext({ sampleRate: 48_000 });
		const source: AudioNode = ctx.createMediaStreamSource(raw);
		// Before the meter: the gate's thresholds were set against the settled
		// level this lifts toward, so the gate has to see the lifted signal.
		// Keyed by the mic it opened, which #4161 may have chosen.
		const lift = {
			node: ctx.createGain(),
			model: createStartingGain(performance.now(), mic),
			aimed: 1,
		};
		source.connect(lift.node);
		const gain = ctx.createGain();
		gate = GATE_SHUT;
		sent = '';
		marked = 0;
		const voice = await createVoiceGate(ctx, lift.node, onVoice);
		if (voice) {
			// The worklet gates on the audio thread; this gain stays at unity.
			voice.out.connect(gain);
			return { ctx, raw, source, mic, gain, lift, meter: voice, voice };
		}
		// ponytail: no worklet (a CSP that blocks blob:) gates from the main
		// thread on the rider's own mark, with no lookahead, automatic mark or
		// noise cancellation. Ship the DSP as a module file if that ever matters.
		gain.gain.value = 0; // closed until the gate opens
		const meter = await createMicMeter(ctx, lift.node, onLevel);
		meter.out.connect(gain);
		return { ctx, raw, source, mic, gain, lift, meter, voice: null };
	}

	function setGate(openNow: boolean) {
		if (!chain?.gain || !chain.ctx || chain.voice) return;
		transmitting = openNow;
		// Up in 5 ms, down over 150 ms (SPEC): opening fast is what keeps the
		// first syllable, and a close that fades is one the call forgives — it
		// reads as a breath ending rather than a cut, and re-opening inside the
		// fade is inaudible.
		glideTo(
			chain.gain.gain,
			openNow ? 1 : 0,
			chain.ctx.currentTime,
			openNow ? GATE_ATTACK_MS : GATE_RELEASE_MS,
		);
	}

	/**
	 * Noise cancellation goes in front of the gate once it has loaded. The
	 * first open downloads 12 MB, and a voice through the gate alone beats a
	 * mic stuck on starting, so `open` waits DENOISE_WAIT_MS for it and no more.
	 */
	async function denoise(c: Chain) {
		const off = () => settings.noise === 'off';
		if (off() || !c.lift || !c.ctx) return;
		if (c.denoiser || c.denoising) return;
		if (!c.voice) {
			noiseFault = 'browser';
			return;
		}
		c.denoising = noiseLoading = true;
		try {
			const made = await createDenoiser(c.ctx, (why) => {
				if (chain === c) undenoise(c, why);
			});
			if (chain !== c || off()) return made.dispose();
			c.lift.node.disconnect(c.voice.out);
			c.lift.node.connect(made.node);
			made.node.connect(c.voice.out);
			c.lift.node.connect(c.voice.out, 0, 1); // the mic as it was, beside it
			c.denoiser = made;
			noiseRunning = true;
			noiseFault = '';
		} catch {
			if (chain === c) noiseFault = 'load';
		} finally {
			c.denoising = false;
			if (chain === c) noiseLoading = false;
		}
	}

	/** Back to the gate alone: the rider turned it off, or the machine can't. */
	function undenoise(c: Chain, fault: '' | 'slow' | 'load') {
		noiseFault = fault;
		if (!c.denoiser || !c.voice || !c.lift) return;
		noiseRunning = false;
		c.lift.node.disconnect(c.denoiser.node);
		c.lift.node.disconnect(c.voice.out);
		c.denoiser.dispose();
		c.denoiser = undefined;
		c.lift.node.connect(c.voice.out);
	}

	/** Tells the audio-thread gate what the main thread knows: the rider's choices and the call. */
	function syncGate(voice: VoiceGate) {
		const next = {
			threshold: settings.effective,
			auto: settings.auto,
			shut: !host.live() && !testing,
			keep:
				settings.noise === 'off' ? 1 : 10 ** (-NOISE_DB[settings.noise] / 20),
		} as const;
		const key = JSON.stringify(next);
		if (key === sent) return;
		sent = key;
		voice.set(next);
	}

	function runGate() {
		if (chain?.voice) return syncGate(chain.voice);
		if (!chain?.ctx || (!host.live() && !testing)) return;
		// The hold no longer chases the timer that fed it (#214's fix): the level
		// arrives from the audio thread, at the same rate whether this tab is in
		// front or behind another window.
		gate = gateStep(gate, level, settings.effective, performance.now());
		if (gate.open !== transmitting) setGate(gate.open);
	}

	/**
	 * Opens the mic onto the wire. Throws what the browser refused; resolves
	 * false when a close landed first.
	 *
	 * A muted mic holds no capture (#4161): `close()` stops it, because a
	 * Bluetooth headset stays on its call profile for as long as anything
	 * captures its mic. So every unmute is a fresh open, and `starting` says so
	 * on the mic button while the device comes up. That can take seconds, so a
	 * mute, Away or leave in the meantime wins: the open finds `epoch` moved,
	 * hands its capture back and stands down, rather than going live behind it.
	 */
	function open(): Promise<boolean> {
		const opened = openNow();
		opening = opened;
		return opened;
	}

	async function openNow(): Promise<boolean> {
		if (chain || testing) close(); // a mic test or stale chain must not orphan a stream
		const mine = ++epoch;
		starting = true;
		try {
			const next = await openChain();
			if (mine !== epoch) {
				release(next);
				return false;
			}
			chain = next;
			runGate(); // shut until the call is live
			// Its model holds this graph's audio thread for a quarter of a
			// second as it loads. In front of the track that costs a slower
			// unmute; behind it, every listener conceals 180 ms and stays 30 ms
			// further behind this rider. The first open's download can't wait.
			await Promise.race([
				denoise(next),
				new Promise((go) => setTimeout(go, DENOISE_WAIT_MS)),
			]);
			if (mine !== epoch) return false;
			await host.publish(next.track);
			if (mine !== epoch) {
				host.unpublish(next.track); // closed mid-publish: take it back off
				return false;
			}
			if (!next.ctx) transmitting = true; // a handheld's mic button is its gate
			// Opening again is the only thing that clears the fault — the rider
			// pressing Reconnect, tapping the mic, or the next join finding it.
			fault = false;
			took(next);
			return true;
		} finally {
			if (mine === epoch) starting = false;
		}
	}

	/** A capture just went into use: what there is to watch and to say about it. */
	function took(c: Chain) {
		c.unwatch?.();
		c.unwatch = testing ? undefined : watchMicHealth(c, () => recover(c));
		instead =
			host.devices.micId && !c.pick
				? (!c.mic && host.devices.defaultMic) ||
					c.capture?.label ||
					'another mic'
				: '';
		watchSilence(c);
		// The grant just made the labels readable (#658), the default's too.
		void host.devices
			.refresh()
			.then(() => (c.defaultMic = host.devices.defaultMic));
	}

	/**
	 * The computer's mic chosen beside Bluetooth headphones (#4161) can be cut
	 * off in hardware and still listed: a MacBook's is while its lid is shut.
	 * Pure digital silence for SILENT_MS is that, and a mic that hears nothing
	 * is worse than call-quality music, so the chain goes back to the default
	 * and the store leaves that mic alone for this page. Any other mic that
	 * does it is the rider's to fix, and the gate's status says so: an empty
	 * meter alone reads as a gate set too high.
	 */
	function watchSilence(c: Chain) {
		silent = false;
		if (!c.meter) return;
		const { raw } = c;
		setTimeout(() => {
			if (chain !== c || c.raw !== raw || level > DEAD_LEVEL) return;
			if (!c.mic || c.mic === c.pick) {
				silent = true;
				return;
			}
			host.devices.heardNothing(c.mic);
			void switchMic().catch(() => {});
		}, SILENT_MS);
	}

	/** What an open would take right now, '' for the browser's default. */
	const wanted = () =>
		host.devices.micId || (host.devices.besideBluetooth?.deviceId ?? '');

	/**
	 * Moves an open mic, or a running test, onto what an open would take now.
	 *
	 * The graph and the published track stay, and the new mic opens before the
	 * old one goes: the call hears no gap, nobody sees the rider drop to muted,
	 * and a mic that refuses leaves them on the one they had. It throws what
	 * the browser refused, unless a later switch or a close has overtaken it.
	 */
	async function switchMic(): Promise<void> {
		await opening.catch(() => {});
		const c = chain;
		if (!c) return;
		if (!c.ctx || !c.lift) {
			// A handheld publishes its capture, so a new mic is a new track, and
			// a phone holds one capture at a time: close first, then open.
			try {
				await open();
			} catch (cause) {
				host.captureLost();
				throw cause;
			}
			return;
		}
		const mine = ++switches;
		const overtaken = () => chain !== c || mine !== switches;
		let next: Awaited<ReturnType<typeof capture>>;
		try {
			next = await capture(testing, true);
		} catch (cause) {
			if (overtaken()) return;
			throw cause;
		}
		if (overtaken()) {
			for (const t of next.raw.getTracks()) t.stop();
			return;
		}
		const source = c.ctx.createMediaStreamSource(next.raw);
		c.source?.disconnect();
		source.connect(c.lift.node);
		drop(c);
		// Its AGC settles somewhere of its own, so its lift starts over too.
		c.lift.model.close();
		c.lift.model = createStartingGain(performance.now(), next.mic);
		c.lift.aimed = 1;
		glideTo(c.lift.node.gain, 1, c.ctx.currentTime, GATE_ATTACK_MS);
		Object.assign(c, {
			...next,
			source,
			pick: pickOf(next.mic),
			capture: watchCapture(next.raw),
		});
		took(c);
	}

	/**
	 * The machine's devices changed. An open mic follows when what it should
	 * be on is another mic now: a picked headset that came back, headphones
	 * that connected, or a new system default, which a capture never follows
	 * by itself. A refusal leaves it where it is.
	 */
	async function follow() {
		await opening.catch(() => {});
		if (!chain) return;
		const want = wanted();
		// Without a name it says nothing: a browser can take the labels back.
		const system = host.devices.defaultMic;
		const moved =
			want !== chain.mic || (!want && !!system && system !== chain.defaultMic);
		if (moved) await switchMic().catch(() => {});
	}

	const pickOf = (mic: string) => (mic === host.devices.micId ? mic : '');

	/** Builds the chain without putting it anywhere: `open` decides that. */
	async function openChain(): Promise<Chain> {
		if (host.handheld()) {
			// A phone publishes what getUserMedia handed over — no meter, no
			// gate (#2142). Two reasons, and they are the same reason:
			//
			//  - While a page holds an audio capture, iOS and Android both put
			//    the device into its communication mode and play the page —
			//    WebAudio and media elements alike — out of the EARPIECE.
			//    Nothing on the web can override that route; releasing the
			//    capture is the only thing that hands the loudspeaker back.
			//    A gate holds the capture open for as long as a rider is in
			//    voice, so a phone sat in earpiece mode the whole time (rider
			//    report: "no speaker like on phone", and the call sounding
			//    terrible with it). Here the mic button IS the capture.
			//  - capture → worklet → MediaStreamDestination is a round trip a
			//    phone does not always keep up with, and the same report had
			//    the input lagging and flickering — a gate chattering mid-word
			//    on a starved audio thread.
			//
			// ponytail: no gate on a handheld, and the mic button is it. The
			// upgrade path would be a meter cheap enough to run there — which
			// still would not buy the loudspeaker back, so it is not on the
			// way to anything.
			const { raw, mic } = await capture();
			return {
				ctx: null,
				raw,
				source: null,
				mic,
				pick: pickOf(mic),
				defaultMic: host.devices.defaultMic,
				gain: null,
				lift: null,
				meter: null,
				voice: null,
				track: raw.getAudioTracks()[0],
				capture: watchCapture(raw),
			};
		}
		return wire(await build());
	}

	/** A built graph as a chain, ending in the track the call would hear. */
	function wire(built: Awaited<ReturnType<typeof build>>): Chain {
		const dest = built.ctx.createMediaStreamDestination();
		built.gain.connect(dest);
		return {
			...built,
			pick: pickOf(built.mic),
			defaultMic: host.devices.defaultMic,
			track: dest.stream.getAudioTracks()[0],
			capture: watchCapture(built.raw),
		};
	}

	/**
	 * Mic test (#178): hear yourself through the gate before anyone else does.
	 * Same chain as transmission, output to the local speakers; the meter and
	 * the transmitting verdict run identically. Only outside a live mic — in
	 * voice, the meter is already the truth.
	 */
	function startTest(): Promise<void> {
		if (chain || testing || starting) return Promise.resolve();
		const started = startTestNow();
		opening = started;
		return started;
	}

	async function startTestNow() {
		const mine = ++epoch;
		// From the press, not from the device: a second press stops it, where
		// it used to start a second capture nothing could stop.
		testing = true;
		let next: Chain;
		try {
			next = wire(await build(true));
		} catch (cause) {
			if (mine !== epoch) return;
			throw cause;
		}
		if (mine !== epoch) return release(next);
		chain = next;
		applySink();
		next.gain!.connect(next.ctx!.destination); // your own ears, not the call
		took(next);
		runGate();
		void denoise(next);
	}

	/** A test plays through the speakers the rider picked for the crew's voices. */
	function applySink() {
		if (!testing || !chain?.ctx || !canPickOutput) return;
		void (chain.ctx as unknown as { setSinkId(id: string): Promise<void> })
			.setSinkId(host.devices.sinkId)
			.catch(() => {});
	}

	function stopTest() {
		if (!testing) return;
		testing = false;
		close();
	}

	/** Hands a chain's capture back to the machine. */
	function drop(c: Chain) {
		// Unhook before stopping: a close the rider asked for is not a fault.
		c.capture?.removeEventListener('ended', onCaptureEnded);
		c.unwatch?.();
		for (const t of c.raw.getTracks()) t.stop();
	}

	/** The same, with its graph and its track. */
	function release(c: Chain) {
		drop(c);
		c.meter?.stop();
		c.lift?.model.close();
		host.unpublish(c.track);
		void c.ctx?.close();
	}

	function close() {
		epoch += 1; // an open still on its way stands down
		starting = false;
		if (chain) release(chain);
		chain = null;
		gate = GATE_SHUT;
		level = 0;
		marked = 0;
		transmitting = false;
		testing = false;
		silent = noiseLoading = noiseRunning = false;
		before = 0;
		removed = null;
		instead = '';
		host.silenced();
	}

	return {
		get level() {
			return level;
		},
		get transmitting() {
			return transmitting;
		},
		get testing() {
			return testing;
		},
		get starting() {
			return starting;
		},
		get fault() {
			return fault;
		},
		/** Suspended contexts do not run their audio thread — no level, no gate. */
		resume() {
			// `interrupted` is an iPhone's word for the same (av-output.ts).
			if (chain?.ctx && chain.ctx.state !== 'running')
				void chain.ctx.resume().catch(() => {});
			return !chain?.ctx || chain.ctx.state === 'running';
		},
		/** Stepping away, or handing the mic to another tab, is not a fault. */
		clearFault() {
			fault = false;
		},
		open,
		close,
		startTest,
		stopTest,
		switchMic,
		follow,
		applySink,
		/** The rider's pick the open mic is on, '' when it is on none. */
		get pick() {
			return chain?.pick ?? '';
		},
		/** The mic in use by name, when the rider's pick would not open. */
		get instead() {
			return instead;
		},
		/** The open mic sends pure digital silence: muted at the mic, or dead. */
		get silent() {
			return silent;
		},

		// --- the gate's settings, which nothing outside this chain reads
		get threshold() {
			return settings.threshold;
		},
		get effectiveThreshold() {
			return gateAt();
		},
		get auto() {
			return settings.auto;
		},
		/** How much of the room noise cancellation takes, or 'off'. */
		get noise() {
			return settings.noise;
		},
		/** It was asked for and is not running, and the rider should know why. */
		get noiseFault() {
			return noiseFault;
		},
		get noiseLoading() {
			return noiseLoading;
		},
		get noiseRunning() {
			return noiseRunning;
		},
		/** The mic's level before noise cancellation; 0 while it is not running. */
		get before() {
			return before;
		},
		/** How many dB quieter it makes the room, null until a pause was heard. */
		get removed() {
			return removed;
		},
		setAuto(on: boolean) {
			settings.setAuto(on);
			runGate();
		},
		/** Heard at once; picking again is also the retry after a fault. */
		setNoise(next: NoiseStrength) {
			settings.setNoise(next);
			noiseFault = '';
			if (!chain) return;
			runGate();
			if (next === 'off') undenoise(chain, '');
			else void denoise(chain);
		},
		setThreshold(next: number) {
			settings.setThreshold(next);
			runGate();
		},
		setDeckPlaying(playing: boolean) {
			settings.setDeckPlaying(playing);
		},
	};
}
