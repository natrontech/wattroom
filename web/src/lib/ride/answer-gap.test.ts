import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ANSWER_GAP_MS, answerer } from '#lib/ride/answer-gap.ts';

describe('answerer', () => {
	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => void vi.useRealTimers());

	it('sends the first answer at once and the newest after the gap, never losing the last', () => {
		const sent: string[] = [];
		const say = answerer((s: string) => sent.push(s));
		say('running');
		expect(sent).toEqual(['running']);
		vi.advanceTimersByTime(20);
		say('paused');
		say('paused again');
		expect(sent).toEqual(['running']);
		vi.advanceTimersByTime(ANSWER_GAP_MS);
		expect(sent).toEqual(['running', 'paused again']);
		vi.advanceTimersByTime(ANSWER_GAP_MS * 2);
		say('resumed');
		expect(sent).toEqual(['running', 'paused again', 'resumed']);
	});
});
