import { describe, expect, it } from 'vitest';
import { keyBytes, toggled } from './push.svelte.ts';

describe('push switches', () => {
	it('keeps the kinds in one order whichever switch moves', () => {
		expect(toggled([], 'call', true)).toEqual(['call']);
		expect(toggled(['call'], 'dm', true)).toEqual(['dm', 'call']);
		expect(toggled(['dm', 'call'], 'dm', false)).toEqual(['call']);
		expect(toggled(['call'], 'call', false)).toEqual([]);
		expect(toggled(['dm'], 'dm', true)).toEqual(['dm']);
	});

	it('reads a base64url VAPID key as its 65 raw bytes', () => {
		// RFC 8292's example public key: an uncompressed P-256 point.
		const key =
			'BA1Hxzyi1RUM1b5wjxsn7nGxAszw2u61m164i3MrAIxHF6YK5h4SDYic-dRuU_RCPCfA5aq9ojSwk5Y2EmClBPs';
		const bytes = keyBytes(key);
		expect(bytes.length).toBe(65);
		expect(bytes[0]).toBe(0x04);
		expect(bytes[64]).toBe(0xfb);
	});
});
