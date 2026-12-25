// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** A stand-in for YouTube: the hidden player that lists, and oEmbed's titles. */
type Events = { onReady: () => void; onError: () => void };
let playlist: string[] | null;
let players: { events: Events; destroyed: boolean; cued?: unknown }[];
let asked: string[];
let titleOf: (id: string) => Response | Promise<Response>;

const page = window as unknown as {
	YT?: unknown;
	onYouTubeIframeAPIReady?: () => void;
	happyDOM: { settings: { handleDisabledFileLoadingAsSuccess: boolean } };
};
// happy-dom loads no scripts and calls that an error; here the test says when.
page.happyDOM.settings.handleDisabledFileLoadingAsSuccess = true;
const youTubeArrives = () => {
	page.YT = {
		Player: class {
			#own: (typeof players)[number];
			constructor(_host: HTMLElement, options: { events: Events }) {
				this.#own = { events: options.events, destroyed: false };
				players.push(this.#own);
			}
			cuePlaylist(what: unknown) {
				this.#own.cued = what;
			}
			getPlaylist() {
				return playlist;
			}
			destroy() {
				this.#own.destroyed = true;
			}
		},
	};
};
const scripts = () => document.querySelectorAll('script[src*="iframe_api"]');
const named = (title: string) => Response.json({ title });
const ids = (n: number) => Array.from({ length: n }, (_, i) => `video-${i}`);

let resolvePlaylist: typeof import('./youtube-playlist').resolvePlaylist;
let titleFor: typeof import('./youtube-playlist').titleFor;

beforeEach(async () => {
	vi.useFakeTimers();
	vi.resetModules();
	document.head.innerHTML = '';
	document.body.innerHTML = '';
	delete page.YT;
	delete page.onYouTubeIframeAPIReady;
	playlist = null;
	players = [];
	asked = [];
	titleOf = (id) => named(`Title of ${id}`);
	vi.stubGlobal('fetch', async (url: string) => {
		const id = /(?:v|list)=([^&]+)/.exec(url)![1];
		asked.push(id);
		return titleOf(id);
	});
	({ resolvePlaylist, titleFor } = await import('./youtube-playlist'));
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe('reading a YouTube playlist (#615)', () => {
	it('answers the videos in order with their names, and leaves no player behind', async () => {
		youTubeArrives();
		const read = resolvePlaylist('PL1');
		players[0].events.onReady();
		expect(players[0].cued).toEqual({ listType: 'playlist', list: 'PL1' });
		await vi.advanceTimersByTimeAsync(300);
		playlist = ['b', 'a'];
		await vi.advanceTimersByTimeAsync(150);
		expect(await read).toEqual({
			playlistId: 'PL1',
			playlistTitle: 'Title of PL1',
			tracks: [
				{ videoId: 'b', title: 'Title of b' },
				{ videoId: 'a', title: 'Title of a' },
			],
			truncated: false,
		});
		expect(players[0].destroyed).toBe(true);
		expect(document.body.children).toHaveLength(0);
		expect(vi.getTimerCount()).toBe(0);
	});

	it('takes fifty of a longer list and says so, and a list of exactly fifty whole', async () => {
		youTubeArrives();
		for (const [held, truncated] of [
			[50, false],
			[51, true],
		] as const) {
			playlist = ids(held);
			const read = resolvePlaylist('PL1');
			players.at(-1)!.events.onReady();
			await vi.advanceTimersByTimeAsync(150);
			const got = await read;
			expect([held, got.tracks.length, got.truncated]).toEqual([
				held,
				50,
				truncated,
			]);
		}
	});

	it('gives up on a list that never answers, or that YouTube refuses', async () => {
		youTubeArrives();
		const silent = expect(resolvePlaylist('PL1')).rejects.toThrow('timeout');
		players[0].events.onReady();
		await vi.advanceTimersByTimeAsync(8_000);
		await silent;
		const refused = expect(resolvePlaylist('PL2')).rejects.toThrow(
			'unavailable',
		);
		players[1].events.onError();
		await refused;
		expect(players.every((p) => p.destroyed)).toBe(true);
		expect(vi.getTimerCount()).toBe(0);
	});

	it('starts no player for a list it has given up on', async () => {
		const read = expect(resolvePlaylist('PL1')).rejects.toThrow('timeout');
		await vi.advanceTimersByTimeAsync(8_000);
		await read;
		youTubeArrives();
		page.onYouTubeIframeAPIReady?.();
		expect(players).toHaveLength(0);
	});

	it('asks for YouTube’s script again after it failed to load', async () => {
		const first = expect(resolvePlaylist('PL1')).rejects.toThrow('timeout');
		expect(scripts()).toHaveLength(1);
		scripts()[0].dispatchEvent(new Event('error'));
		await vi.advanceTimersByTimeAsync(8_000);
		await first;
		const second = resolvePlaylist('PL2');
		expect(scripts()).toHaveLength(1);
		youTubeArrives();
		playlist = ['a'];
		page.onYouTubeIframeAPIReady?.();
		players[0].events.onReady();
		await vi.advanceTimersByTimeAsync(150);
		expect((await second).tracks).toHaveLength(1);
	});
});

describe('a video’s title', () => {
	it('is asked for once', async () => {
		expect(await titleFor('a')).toBe('Title of a');
		expect(await titleFor('a')).toBe('Title of a');
		expect(asked).toEqual(['a']);
	});

	it('falls back to the id, and is asked for again the next time', async () => {
		titleOf = () => Promise.reject(new TypeError('offline'));
		expect(await titleFor('a')).toBe('a');
		titleOf = () => new Response('', { status: 503 });
		expect(await titleFor('a')).toBe('a');
		titleOf = () => named('Climb');
		expect(await titleFor('a')).toBe('Climb');
	});
});
