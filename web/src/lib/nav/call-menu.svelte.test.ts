import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const call = vi.hoisted(() => ({
	av: { away: false, status: 'live' },
	setAway: vi.fn(),
}));
const play = vi.hoisted(() => vi.fn());

vi.mock('#lib/channel/connection.svelte.ts', () => ({
	channelConnection: { call, session: null },
}));
vi.mock('#lib/channel/leave.ts', () => ({ leaveSession: vi.fn() }));
vi.mock('#lib/sound/cues.ts', () => ({ play }));

const { awayShown, setAway } = await import('./call-menu.svelte.ts');

describe('setAway', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		call.av.away = false;
		call.setAway.mockClear();
		play.mockClear();
	});
	afterEach(() => vi.useRealTimers());

	it('sounds the step away, then mutes once the cue has played', () => {
		setAway(true, 'break');
		expect(play).toHaveBeenCalledOnce();
		expect(awayShown()).toBe(true);
		expect(call.setAway).not.toHaveBeenCalled();
		vi.advanceTimersByTime(300);
		expect(call.setAway).toHaveBeenCalledWith(true, 'break');
		expect(awayShown()).toBe(false); // the fake call never turned away
	});

	it('a second press before the mute means you never left', () => {
		setAway(true);
		setAway(false);
		vi.advanceTimersByTime(300);
		expect(call.setAway).not.toHaveBeenCalled();
		expect(awayShown()).toBe(false);
	});

	it('a named state picked while stepping out replaces the plain one', () => {
		setAway(true);
		setAway(true, 'food');
		vi.advanceTimersByTime(300);
		expect(play).toHaveBeenCalledOnce();
		expect(call.setAway).toHaveBeenCalledExactlyOnceWith(true, 'food');
	});

	it('coming back acts at once: the cue for it is everyone’s', () => {
		call.av.away = true;
		setAway(false);
		expect(call.setAway).toHaveBeenCalledWith(false, '');
		expect(play).not.toHaveBeenCalled();
	});
});
