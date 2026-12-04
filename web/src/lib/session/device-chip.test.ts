import { describe, expect, it } from 'vitest';
import { devicesLine, pairTone } from './device-chip.ts';

describe('the device chip', () => {
	it('says each device in the words the Devices page uses', () => {
		expect(devicesLine('idle', 'idle')).toBe(
			'Trainer not paired · heart rate not paired',
		);
		expect(devicesLine('connected', 'reconnecting')).toBe(
			'Trainer connected · heart rate reconnecting',
		);
	});

	it('is green only when live, never the live-data magenta', () => {
		expect(pairTone('connected')).toBe('text-ok');
		expect(pairTone('idle')).toBe('text-muted-dim');
		expect(pairTone('failed')).toBe('text-danger');
		expect(pairTone('connecting')).toBe('text-warn');
		expect(pairTone('reconnecting')).toBe('text-warn');
	});
});
