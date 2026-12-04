// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { bootDone, flight, onScreen } from '#lib/boot.ts';

describe('the opening frame', () => {
	it('lays the splash mark over the W it lands on', () => {
		// The 40 px mark centred on 1440×900, into a 22 px sidebar logo.
		const from = { left: 700, top: 430, width: 40, height: 40 };
		const to = { left: 16, top: 16, width: 22, height: 22 };
		expect(flight(from, to)).toBe('translate(-693px, -423px) scale(0.55)');
	});

	it('lands only on a W the rider can see', () => {
		const box = { left: 16, top: 16, right: 38, bottom: 38, width: 22 };
		expect(onScreen(box, 1440, 900)).toBe(true);
		// The closed drawer's logo, translated off the left edge.
		expect(onScreen({ ...box, left: -270, right: -248 }, 1440, 900)).toBe(
			false,
		);
		// An unmounted or display:none one measures 0.
		expect(onScreen({ ...box, width: 0 }, 1440, 900)).toBe(false);
	});

	it('leaves once, and a second call is a no-op', () => {
		document.body.innerHTML = '<div id="boot" aria-busy="true"></div>';
		bootDone();
		expect(document.getElementById('boot')).toBeNull();
		expect(() => bootDone()).not.toThrow();
	});
});
