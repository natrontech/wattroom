import { describe, expect, it } from 'vitest';
import type { LiveSession } from '#lib/protocol.ts';
import { calledOut, calloutLine, firstHeard } from './session-callout';

const session = (over: Partial<LiveSession> = {}): LiveSession => ({
	id: 's1',
	channel: '',
	workout: 'Sweet Spot 2×20',
	phase: 'running',
	elapsed: 1200,
	coach: 'ana',
	coachName: 'Ana',
	riders: ['Ana'],
	riderIds: ['ana'],
	...over,
});

describe('calledOut', () => {
	const inCall = new Set(['ana', 'ben']);

	it('keeps a running session on offer, not only its count-in', () => {
		for (const phase of ['countdown', 'running', 'paused'])
			expect(calledOut([session({ phase })], inCall, 'ben')).toHaveLength(1);
	});

	it('offers nothing the rider already rides', () => {
		const riding = session({ riderIds: ['ana', 'ben'] });
		expect(calledOut([riding], inCall, 'ben')).toEqual([]);
	});

	it('offers only sessions coached by someone in this call', () => {
		const elsewhere = session({ coach: 'cara', coachName: 'Cara' });
		expect(calledOut([elsewhere], inCall, 'ben')).toEqual([]);
	});
});

describe('calloutLine', () => {
	it('names the coach and the workout', () => {
		expect(calloutLine(session())).toBe('Ana rides Sweet Spot 2×20');
	});

	it('says a session when there is no workout', () => {
		expect(calloutLine(session({ workout: '' }))).toBe('Ana rides a session');
	});
});

describe('firstHeard', () => {
	it('announces each session once', () => {
		const heard = new Set<string>();
		expect(firstHeard([session()], heard)).toHaveLength(1);
		expect(firstHeard([session()], heard)).toEqual([]);
		expect(firstHeard([session(), session({ id: 's2' })], heard)).toEqual([
			session({ id: 's2' }),
		]);
	});
});
