import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let apiCalls: string[] = [];
let apiResponses: unknown[] = [];
vi.mock('#lib/api.ts', () => ({
	api: async (path: string) => {
		apiCalls.push(path);
		return apiResponses.shift() ?? { ok: true, data: undefined };
	},
}));

const { cardFor, knownCard, oembedFor, repeatedLinks, unfurl } =
	await import('./unfurl');

const fetchMock = vi.fn();

beforeEach(() => {
	apiCalls = [];
	apiResponses = [];
	fetchMock.mockReset();
	globalThis.fetch = fetchMock as unknown as typeof fetch;
});

afterEach(() => vi.restoreAllMocks());

const ok = (body: unknown) => ({ ok: true, json: async () => body });

describe('oembedFor (#866)', () => {
	it('claims the two services that answer a browser, and nothing else', () => {
		for (const url of [
			'https://www.youtube.com/watch?v=x',
			'https://music.youtube.com/watch?v=x',
			'https://youtu.be/x',
			'https://open.spotify.com/track/x',
		]) {
			expect(oembedFor(url), url).not.toBeNull();
		}
		for (const url of [
			'https://store.steampowered.com/app/440/',
			'https://github.com/natrontech/wattroom',
			'https://example.com',
			'not a url',
		]) {
			expect(oembedFor(url), url).toBeNull();
		}
	});
});

describe('unfurl (#866)', () => {
	it('asks YouTube directly and never troubles the server', async () => {
		fetchMock.mockResolvedValue(
			ok({ title: 'A ride', thumbnail_url: 'https://i.ytimg.com/x.jpg' }),
		);
		const card = await unfurl('https://youtu.be/abc');
		expect(card?.title).toBe('A ride');
		expect(apiCalls).toEqual([]);
		// Even YouTube's thumbnail goes through our proxy — the point is that
		// opening a chat tells nobody's server you were there.
		expect(card?.thumb).toBe(
			'/api/unfurl/image?url=' +
				encodeURIComponent('https://i.ytimg.com/x.jpg'),
		);
	});

	it('asks the server for everything else, and proxies its image', async () => {
		apiResponses.push({
			ok: true,
			data: {
				title: 'Team Fortress 2 on Steam',
				description: 'Nine distinct classes.',
				image: 'https://cdn.akamai.steamstatic.com/header.jpg',
				siteName: 'Steam',
				host: 'store.steampowered.com',
			},
		});
		const card = await unfurl('https://store.steampowered.com/app/440/');
		expect(card).toMatchObject({
			title: 'Team Fortress 2 on Steam',
			description: 'Nine distinct classes.',
			siteName: 'Steam',
			host: 'store.steampowered.com',
		});
		expect(card?.thumb).toContain('/api/unfurl/image?url=');
		expect(apiCalls[0]).toBe(
			'/api/unfurl?url=' +
				encodeURIComponent('https://store.steampowered.com/app/440/'),
		);
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('is one ask per link, and remembers a no as well as a yes', async () => {
		// 204 from the server: it looked, there was nothing. Asking again on
		// every scroll is what the cache exists to stop.
		apiResponses.push({ ok: true, data: undefined });
		expect(await unfurl('https://example.com/nothing')).toBeNull();
		expect(await unfurl('https://example.com/nothing')).toBeNull();
		expect(await unfurl('https://example.com/nothing')).toBeNull();
		expect(apiCalls).toHaveLength(1);
	});

	it('never turns a data: or relative image into an <img> source', async () => {
		apiResponses.push({
			ok: true,
			data: { title: 'x', image: 'data:image/png;base64,AAAA', host: 'e.test' },
		});
		expect((await unfurl('https://e.test/a'))?.thumb).toBeUndefined();
		apiResponses.push({
			ok: true,
			data: { title: 'x', image: '/relative.png', host: 'e.test' },
		});
		expect((await unfurl('https://e.test/b'))?.thumb).toBeUndefined();
	});

	it('waits out a refusal and the card still lands (#866)', async () => {
		// The ration means "early", not "nothing". A rider who opens a channel
		// full of unseen links spends the bucket; it refills over the next
		// second or two, and the card has to arrive on the message rather than
		// leaving a bare URL behind.
		vi.useFakeTimers();
		apiResponses.push({
			ok: false,
			error: { error: 'invalid_request', message: 'Too many previews.' },
		});
		apiResponses.push({
			ok: true,
			data: { title: 'It came through', host: 'example.com' },
		});
		const pending = unfurl('https://example.com/rationed');
		await vi.advanceTimersByTimeAsync(2000);
		expect((await pending)?.title).toBe('It came through');
		expect(apiCalls).toHaveLength(2);
		vi.useRealTimers();
	});

	it('gives up after the backoff, and forgets rather than remembering a no', async () => {
		vi.useFakeTimers();
		const refusal = {
			ok: false,
			error: { error: 'network', message: 'down' },
		};
		for (let i = 0; i < 4; i++) apiResponses.push(refusal);
		const pending = unfurl('https://example.com/down');
		await vi.advanceTimersByTimeAsync(60_000);
		expect(await pending).toBeNull();
		expect(apiCalls).toHaveLength(4); // the first ask plus three waits

		// Forgotten, not remembered as "this link has no card": a later render
		// starts over rather than inheriting one bad minute.
		apiResponses.push({
			ok: true,
			data: { title: 'Back up', host: 'example.com' },
		});
		expect((await unfurl('https://example.com/down'))?.title).toBe('Back up');
		vi.useRealTimers();
	});

	it('says nothing rather than throwing when a fetch dies', async () => {
		// Offline is retryable, so this rides the backoff out to its end and
		// then answers with a null like any other "no card".
		vi.useFakeTimers();
		fetchMock.mockRejectedValue(new Error('offline'));
		const pending = unfurl('https://youtu.be/dead');
		await vi.advanceTimersByTimeAsync(60_000);
		expect(await pending).toBeNull();
		vi.useRealTimers();
	});
});

describe('the queue behind the cards', () => {
	const said = (title: string) => ({
		ok: true,
		data: { title, host: 'q.test' },
	});
	const spent = {
		ok: false,
		error: { error: 'rate_limited', message: 'Too many previews at once.' },
	};
	const urls = (n: number, under: string) =>
		Array.from({ length: n }, (_, i) => `https://q.test/${under}/${i}`);
	const asked = () =>
		apiCalls.map((path) => decodeURIComponent(path).split('/').at(-1));

	// Each on a later day: the tests above ran the clock on, and a pause they
	// left behind is still to come by the real one.
	let day = 0;
	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(Date.now() + (day += 1) * 86_400_000);
	});
	afterEach(() => void vi.useRealTimers());

	it('asks three at a time, and the newest ask first', async () => {
		// Every answer waits for the test, so what is out stays out.
		const open: (() => void)[] = [];
		for (let i = 0; i < 8; i++)
			apiResponses.push(
				new Promise((done) => open.push(() => done(said(`${i}`)))),
			);
		const all = Promise.all(urls(8, 'three').map(unfurl));
		await vi.advanceTimersByTimeAsync(0);
		expect(asked()).toEqual(['0', '1', '2']);
		open[1]();
		await vi.advanceTimersByTimeAsync(0);
		// The line asked for last is the one the reader is at.
		expect(asked()).toEqual(['0', '1', '2', '7']);
		for (let i = 0; i < 8; i++) {
			open[i]();
			await vi.advanceTimersByTimeAsync(0);
		}
		expect((await all).every((card) => card?.host === 'q.test')).toBe(true);
	});

	it('stops asking for everything while the ration is spent', async () => {
		apiResponses.push(spent);
		const first = unfurl('https://q.test/spent/a');
		await vi.advanceTimersByTimeAsync(0);
		const second = unfurl('https://q.test/spent/b');
		await vi.advanceTimersByTimeAsync(1_000);
		expect(asked()).toEqual(['a']);
		apiResponses.push(said('one'), said('two'));
		await vi.advanceTimersByTimeAsync(1_000);
		expect((await first)?.host).toBe('q.test');
		expect((await second)?.host).toBe('q.test');
		expect(asked()).toHaveLength(3);
	});

	it('knows the answers it has, a no among them, and nothing about a give-up', async () => {
		const [yes, no, down] = urls(3, 'known');
		expect(knownCard(yes)).toBeUndefined();
		apiResponses.push(said('Yes'), { ok: true, data: undefined });
		await unfurl(yes);
		await unfurl(no);
		expect(knownCard(yes)?.title).toBe('Yes');
		expect(knownCard(no)).toBeNull();
		for (let i = 0; i < 4; i++) apiResponses.push(spent);
		const gone = unfurl(down);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(await gone).toBeNull();
		expect(knownCard(down)).toBeUndefined();
	});
});

describe('cardFor', () => {
	it('says where a link goes before anybody answers', () => {
		expect(cardFor('https://www.example.org/a/b?c=1')).toEqual({
			host: 'example.org',
			path: '/a/b?c=1',
		});
		expect(cardFor('https://example.org')).toEqual({
			host: 'example.org',
			path: '',
		});
	});
});

describe('repeatedLinks (#3734)', () => {
	it('cards a link once, however often it is said', () => {
		const origin = 'https://wattroom.test';
		const repeats = repeatedLinks(
			[
				{ key: 'a', text: 'look https://example.com/route' },
				{ key: 'b', text: 'nice' },
				{ key: 'c', text: 'https://example.com/route again' },
				{ key: 'd', text: 'https://example.com/other' },
				{ key: 'e' },
				{ key: 'f', text: 'yes https://example.com/route' },
			],
			origin,
		);
		expect([...repeats]).toEqual(['c', 'f']);
	});

	it('leaves the card on its line when earlier lines come in above it', () => {
		const origin = 'https://wattroom.test';
		const text = 'https://example.com/plan';
		const carded = new Map<string, string>();
		const newer = { key: 'new', text };
		const older = { key: 'old', text };
		expect([...repeatedLinks([newer], origin, carded)]).toEqual([]);
		// Fresh eyes would card the older line and take the card, and its
		// height, out from under whoever is reading the newer one.
		expect([...repeatedLinks([older, newer], origin, carded)]).toEqual(['old']);
		// The line that held it is gone: the next one takes over.
		expect([...repeatedLinks([older], origin, carded)]).toEqual([]);
	});
});
