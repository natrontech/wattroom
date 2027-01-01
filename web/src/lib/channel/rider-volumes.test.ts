import { describe, expect, it } from 'vitest';
import { inVoice } from '#lib/channel/rider-volumes.ts';

const rider = (id: string, name: string) => ({ id, name });

describe('inVoice', () => {
	const roster = [rider('z', 'Zoe'), rider('me', 'Me'), rider('a', 'Ana')];

	it('lists everyone else in the call by name, and nobody only listed in the channel', () => {
		const voice = { z: 'live', me: 'live', a: 'muted' };
		expect(
			inVoice([...roster, rider('b', 'Bo')], voice, [], 'me').map((r) => r.id),
		).toEqual(['a', 'z']);
	});

	it('puts a rider moved earlier after them, once', () => {
		const moved = [rider('a', 'Ana'), rider('g', 'Gone')];
		expect(
			inVoice(roster, { a: 'live' }, moved, 'me').map((r) => r.id),
		).toEqual(['a', 'g']);
	});
});
