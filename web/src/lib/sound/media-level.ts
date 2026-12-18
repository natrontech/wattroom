/**
 * How loud a media element plays, 0–1.
 *
 * An iPhone and an iPad ignore `volume`: it reads 1 whatever is written, so
 * the music fader did nothing there. Where a write does not take, the element
 * plays through a gain instead. The graph is wired only once its context
 * runs, which a phone allows from a touch: until then the element keeps
 * playing on its own rather than going silent.
 */
interface Routed {
	source: MediaElementAudioSourceNode;
	gain: GainNode;
}

const levels = new Map<HTMLMediaElement, number>();
const routed = new Map<HTMLMediaElement, Routed>();
let ctx: AudioContext | undefined;

function wake(): void {
	if (ctx && ctx.state !== 'running') void ctx.resume().catch(() => {});
}

function context(): AudioContext {
	if (ctx) return ctx;
	ctx = new AudioContext();
	ctx.addEventListener('statechange', () => {
		if (ctx?.state !== 'running') return;
		for (const [el, level] of levels) setLevel(el, level);
	});
	// A phone call or a locked screen suspends the context; the next touch
	// brings the music back.
	for (const type of ['pointerdown', 'touchend', 'keydown'])
		window.addEventListener(type, wake, { capture: true, passive: true });
	return ctx;
}

export function setLevel(el: HTMLMediaElement, value: number): void {
	const level = Math.max(0, Math.min(1, value));
	levels.set(el, level);
	// `muted` holds on every browser, so a fader at zero is silent even
	// where nothing else here works.
	el.muted = level === 0;
	const via = routed.get(el);
	if (via) {
		via.gain.gain.setTargetAtTime(level, via.gain.context.currentTime, 0.02);
		return;
	}
	el.volume = level;
	if (Math.abs(el.volume - level) < 0.01) return;
	try {
		const audio = context();
		if (audio.state !== 'running') {
			wake();
			return;
		}
		const source = audio.createMediaElementSource(el);
		const gain = audio.createGain();
		gain.gain.value = level;
		source.connect(gain).connect(audio.destination);
		routed.set(el, { source, gain });
	} catch {
		// No graph: the element plays at its own level, as before.
	}
}

/**
 * The element is leaving the page. Stopped by hand: an element taken out of
 * the document mid-play can sound on, and the next one then plays over it.
 */
export function release(el: HTMLMediaElement): void {
	levels.delete(el);
	const via = routed.get(el);
	routed.delete(el);
	via?.source.disconnect();
	via?.gain.disconnect();
	el.pause();
	el.removeAttribute('src');
	el.load();
}
