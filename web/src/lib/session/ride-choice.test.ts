import { describe, expect, it } from 'vitest';
import type { LiveSession } from '#lib/protocol.ts';
import { sessionToJoin } from './ride-choice.ts';

const crewSession = (over: Partial<LiveSession> = {}): LiveSession => ({
	id: 'crew-1',
	channel: '',
	workout: 'Sweet Spot 2×20',
	phase: 'running',
	elapsed: 600,
	coach: 'ana',
	coachName: 'Ana',
	riders: ['Ana', 'Cara'],
	riderIds: ['ana', 'cara'],
	...over,
});

// Ben is in the call with Ana, who started a session from it.
const call = {
	state: undefined,
	roster: [{ id: 'ana' }, { id: 'ben' }],
};

describe('sessionToJoin', () => {
	it('offers the crew session someone in the call started', () => {
		expect(sessionToJoin(call, [crewSession()], 'ben')).toEqual({
			id: 'crew-1',
			workout: 'Sweet Spot 2×20',
			riders: 2,
		});
	});

	it('offers nothing when the call has no session and its crew none either', () => {
		expect(sessionToJoin(call, [], 'ben')).toBeNull();
	});

	it('offers nothing the rider already rides', () => {
		const mine = crewSession({ riderIds: ['ana', 'ben'] });
		expect(sessionToJoin(call, [mine], 'ben')).toBeNull();
	});

	it('leaves out a crew session whose coach is not in this call', () => {
		const elsewhere = crewSession({ coach: 'dan', coachName: 'Dan' });
		expect(sessionToJoin(call, [elsewhere], 'ben')).toBeNull();
	});

	it('names a session with no workout the session', () => {
		const together = crewSession({ workout: '' });
		expect(sessionToJoin(call, [together], 'ben')?.workout).toBe('the session');
	});

	it('prefers a session running in the call itself', () => {
		const here = {
			state: { phase: 'running', id: 'call-1', workoutName: 'Tempo' },
			roster: [{ id: 'ana', inSession: true }, { id: 'ben' }],
		};
		expect(sessionToJoin(here, [crewSession()], 'ben')).toEqual({
			id: 'call-1',
			workout: 'Tempo',
			riders: 1,
		});
	});

	it('falls back to the crew session once the call holds only a finished one', () => {
		const done = {
			state: { phase: 'done', id: 'call-1', workoutName: 'Tempo' },
			roster: call.roster,
		};
		expect(sessionToJoin(done, [crewSession()], 'ben')?.id).toBe('crew-1');
	});
});
