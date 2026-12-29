import { describe, expect, it, vi } from 'vitest';

const signedIn = { me: { id: 'mara' } };
vi.mock('#lib/account.svelte.ts', () => ({ account: signedIn }));

const { createDesk, deskOf } = await import('./desk.svelte');

const settle = () => new Promise((r) => setTimeout(r, 0));
/** A desk whose sends wait for the test. */
function setup() {
	const out: { text: string; answer: (refusal: string | null) => void }[] = [];
	const desk = createDesk();
	desk.via(
		({ text }) => new Promise((resolve) => out.push({ text, answer: resolve })),
	);
	return { desk, out };
}
const waiting = (desk: ReturnType<typeof createDesk>) =>
	desk.outgoing.map((line) => [line.text, line.refused]);

describe('createDesk', () => {
	it('shows a line at once and sends one at a time, in order', async () => {
		const { desk, out } = setup();
		for (const text of ['one', 'two', 'three']) desk.send({ text });
		expect(waiting(desk).map(([text]) => text)).toEqual([
			'one',
			'two',
			'three',
		]);
		expect(out.map((o) => o.text)).toEqual(['one']);
		out[0].answer(null);
		await settle();
		expect(out.map((o) => o.text)).toEqual(['one', 'two']);
		expect(waiting(desk).map(([text]) => text)).toEqual(['two', 'three']);
	});

	it('keeps a refused line with its reason, and lets the next ones go', async () => {
		const { desk, out } = setup();
		desk.send({ text: 'one' });
		desk.send({ text: 'two' });
		out[0].answer('The server is not reachable.');
		await settle();
		out[1].answer(null);
		await settle();
		expect(waiting(desk)).toEqual([['one', 'The server is not reachable.']]);
		expect(out).toHaveLength(2);
	});

	it('sends a refused line again, or gives it up', async () => {
		const { desk, out } = setup();
		desk.send({ text: 'one' });
		out[0].answer('No.');
		await settle();
		desk.again(desk.outgoing[0].key);
		expect(waiting(desk)).toEqual([['one', null]]);
		out[1].answer('No.');
		await settle();
		desk.drop(desk.outgoing[0].key);
		expect(desk.outgoing).toEqual([]);
	});

	it('sends what was written before the page came back', async () => {
		const sent: string[] = [];
		const desk = createDesk();
		desk.send({ text: 'early' });
		desk.via(async ({ text }) => (sent.push(text), null));
		await settle();
		expect(sent).toEqual(['early']);
	});
});

describe('deskOf', () => {
	it('keeps one draft for each thread, and none for the next rider', () => {
		deskOf('dm:ines').text = 'half a thought';
		expect(deskOf('dm:ines').text).toBe('half a thought');
		expect(deskOf('dm:sam').text).toBe('');
		signedIn.me = { id: 'noor' };
		expect(deskOf('dm:ines').text).toBe('');
	});
});
