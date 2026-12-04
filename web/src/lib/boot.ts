import { DUR, EASE } from '#lib/motion/tokens.ts';

/**
 * app.html's opening frame leaves (#2845): the page under it is drawn, so
 * the frame goes at once and never holds the app for its own animation. It
 * stops taking clicks on the first frame of its exit.
 *
 * - Faster than the mark's 250 ms delay: the mark never showed, and the
 *   surface fades into the page over `--dur-quick`.
 * - Shown: the mark flies into the W the page draws (the phone's header, a
 *   new rider's sidebar, sign-in), or settles and dissolves where there is
 *   none, while the surface fades over `--dur-base`.
 * - Reduced motion: it goes in one frame.
 */
export function bootDone(): void {
	const boot = document.getElementById('boot');
	if (!boot || boot.dataset.leaving !== undefined) return;
	boot.dataset.leaving = '';
	boot.style.pointerEvents = 'none';
	boot.removeAttribute('aria-busy');
	const surface = boot.querySelector<HTMLElement>('.surface');
	const mark = boot.querySelector<HTMLElement>('.mark');
	const bars = [...(mark?.children ?? [])] as HTMLElement[];
	if (
		matchMedia('(prefers-reduced-motion: reduce)').matches ||
		!surface ||
		!mark ||
		typeof boot.animate !== 'function'
	) {
		boot.remove();
		return;
	}
	const shown = bars.length > 0 && risen(bars[0]);
	const gone = () => boot.remove();
	if (!shown) {
		boot
			.animate([{ opacity: 1 }, { opacity: 0 }], {
				duration: DUR.quick,
				easing: ease(EASE.move),
			})
			.finished.then(gone, gone);
		return;
	}
	// Each bar stands up from wherever its wave was, so the letter is whole
	// for the flight rather than snapping.
	for (const bar of bars) {
		const now = getComputedStyle(bar).transform;
		bar.getAnimations().forEach((a) => a.cancel());
		bar.animate(
			[{ transform: now === 'none' ? 'none' : now }, { transform: 'none' }],
			{
				duration: DUR.quick,
				easing: ease(EASE.move),
			},
		);
	}
	const text = boot.querySelector<HTMLElement>('p');
	text?.getAnimations().forEach((a) => a.cancel());
	text?.animate([{ opacity: getComputedStyle(text).opacity }, { opacity: 0 }], {
		duration: DUR.quick,
		fill: 'forwards',
	});
	surface.animate([{ opacity: 1 }, { opacity: 0 }], {
		duration: DUR.base,
		easing: ease(EASE.move),
		fill: 'forwards',
	});
	const target = landing(boot);
	const landed = () => {
		if (target) target.style.visibility = '';
		gone();
	};
	const from = mark.getBoundingClientRect();
	const fly = target
		? flight(from, target.getBoundingClientRect())
		: 'translateY(-8px) scale(0.9)';
	if (target) target.style.visibility = 'hidden';
	mark
		.animate(
			[
				{ transform: 'none', opacity: 1 },
				{ transform: fly, opacity: target ? 1 : 0 },
			],
			{ duration: 300, easing: ease(EASE.move), fill: 'forwards' },
		)
		.finished.then(landed, landed);
}

/** Whether the bar's rise has begun: before it, the mark is not on screen. */
function risen(bar: HTMLElement): boolean {
	const rise = bar
		.getAnimations()
		.find((a) => (a as CSSAnimation).animationName === 'boot-rise');
	// No rise to ask means nothing hid it.
	if (!rise) return true;
	const delay = Number(rise.effect?.getTiming().delay ?? 0);
	return Number(rise.currentTime ?? 0) > delay;
}

/** The W the page draws on screen to stay, if it draws one. */
function landing(boot: HTMLElement): HTMLElement | null {
	for (const el of document.querySelectorAll<HTMLElement>(
		'[role="img"][aria-label="WattRoom"]',
	)) {
		if (boot.contains(el) || el.closest('[data-loading]')) continue;
		const r = el.getBoundingClientRect();
		if (onScreen(r, innerWidth, innerHeight)) return el;
	}
	return null;
}

export function onScreen(
	r: Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom' | 'width'>,
	width: number,
	height: number,
): boolean {
	return (
		r.width > 0 &&
		r.left >= 0 &&
		r.top >= 0 &&
		r.right <= width &&
		r.bottom <= height
	);
}

/** The transform that lays the box `from` over the box `to`, scaled from its centre. */
export function flight(
	from: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
	to: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
): string {
	const dx = to.left + to.width / 2 - (from.left + from.width / 2);
	const dy = to.top + to.height / 2 - (from.top + from.height / 2);
	return `translate(${dx}px, ${dy}px) scale(${to.width / from.width})`;
}

const ease = (curve: readonly number[]) => `cubic-bezier(${curve.join(',')})`;
