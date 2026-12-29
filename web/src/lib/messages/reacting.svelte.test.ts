import { describe, expect, it } from 'vitest';
import { createReactions } from './reacting.svelte';

type Answer = Parameters<typeof createReactions>[0];
function setup() {
	const asks: ((value: Awaited<ReturnType<Answer>>) => void)[] = [];
	const reactions = createReactions(
		() => new Promise((resolve) => asks.push(resolve)),
	);
	const answer = async (at: number, added: boolean, count: number) => {
		asks[at]({ ok: true, data: { messageId: 'a', emoji: '🔥', count, added } });
		await new Promise((r) => setTimeout(r, 0));
	};
	return { reactions, asks, answer };
}

describe('createReactions', () => {
	it('shows a press at once, count and all', async () => {
		const { reactions, answer } = setup();
		reactions.learn({ a: { '🔥': 2 } }, {});
		const done = reactions.toggle('a', '🔥');
		expect(reactions.counts.a['🔥']).toBe(3);
		expect(reactions.mine['a:🔥']).toBe(true);
		await answer(0, true, 4); // somebody else pressed it meanwhile
		expect(await done).toBeNull();
		expect(reactions.counts.a['🔥']).toBe(4);
	});

	it('keeps the press while a read asked before it lands', () => {
		const { reactions } = setup();
		void reactions.toggle('a', '🔥');
		reactions.learn({ a: { '🔥': 1 } }, {});
		expect(reactions.counts.a['🔥']).toBe(2);
		expect(reactions.mine['a:🔥']).toBe(true);
	});

	it('takes the press back when it is refused', async () => {
		const { reactions, asks } = setup();
		const done = reactions.toggle('a', '🔥');
		asks[0]({ ok: false, error: { error: 'forbidden', message: 'Not here.' } });
		expect(await done).toBe('Not here.');
		expect(reactions.mine['a:🔥']).toBeFalsy();
		expect(reactions.counts.a?.['🔥'] ?? 0).toBe(0);
	});

	it('ends where two quick presses left it, one ask at a time', async () => {
		const { reactions, asks, answer } = setup();
		void reactions.toggle('a', '🔥');
		void reactions.toggle('a', '🔥');
		expect(reactions.mine['a:🔥']).toBe(false);
		expect(asks).toHaveLength(1);
		await answer(0, true, 1);
		expect(asks).toHaveLength(2);
		await answer(1, false, 0);
		expect(reactions.mine['a:🔥']).toBe(false);
		expect(reactions.counts.a['🔥']).toBe(0);
	});
});
