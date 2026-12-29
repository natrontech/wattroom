/**
 * What a pasted link becomes (#866, ADR-0031). Two sources, one card:
 *
 *  - YouTube and Spotify answer the browser directly over keyless oEmbed,
 *    with better data than their Open Graph tags and no cost to our server;
 *  - everything else goes to `GET /api/unfurl`, because almost nothing on
 *    the web lets a page that is not its own read it.
 *
 * One fetch per URL per session either way — a busy chat repeats the same
 * link — and a null is cached like a card, so a page with nothing to say is
 * asked once and not once per scroll. A few at a time, and only for lines
 * near the screen (LinkPreview.svelte).
 */
import { api } from '#lib/api.ts';
import { parseInline, type Part } from './inline';

export type Card = {
	title: string;
	description?: string;
	/** Already pointed at our image proxy — never at the linked site. */
	thumb?: string;
	host: string;
	siteName?: string;
};

const OEMBED: [RegExp, (url: string) => string][] = [
	[
		/^((www|music|m)\.)?youtube\.com$|^youtu\.be$/,
		(url) =>
			`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`,
	],
	[
		/^open\.spotify\.com$/,
		(url) => `https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`,
	],
];

/** The oEmbed endpoint for a URL, or null when nobody offers one. */
export function oembedFor(url: string): string | null {
	try {
		const host = new URL(url).hostname;
		for (const [pattern, build] of OEMBED)
			if (pattern.test(host)) return build(url);
	} catch {
		/* not a URL */
	}
	return null;
}

/**
 * What a card says before anybody answered, and all it says when the answer is
 * empty or never comes: where the link goes. The card stands from the first
 * paint at its one height, so an answer fills it in and never moves the thread.
 */
export function cardFor(url: string): { host: string; path: string } {
	const { pathname, search } = new URL(url);
	const path = pathname + search;
	return { host: hostOf(url) ?? url, path: path === '/' ? '' : path };
}

const cache = new Map<string, Promise<Card | null>>();
/** The answers already in, so a line drawn again draws them at once. */
const settled = new Map<string, Card | null>();

/** The card for one link: undefined while nobody has answered. */
export const knownCard = (url: string) => settled.get(url);

/**
 * Asks out at one time. A channel of links used to ask for every one at once,
 * spend the server's bucket and collect 429s, so cards landed in any order.
 */
const AT_ONCE = 3;

/**
 * How long to wait before asking again after a refusal or a dead network. The
 * server's bucket refills over a second or two, so the card is early, not
 * missing, and whoever asked holds the same promise throughout.
 */
const BACKOFF_MS = [1200, 2500, 5000];

type Ask = { url: string; tries: number; done: (card: Card | null) => void };
const waiting: Ask[] = [];
let asking = 0;
let heldUntil = 0;

function next() {
	const hold = heldUntil - Date.now();
	if (hold > 0) return void setTimeout(next, hold);
	while (asking < AT_ONCE && waiting.length) {
		asking += 1;
		// The newest ask first: it is the line the reader is at now.
		void answer(waiting.pop()!).finally(() => {
			asking -= 1;
			next();
		});
	}
}

async function answer(ask: Ask) {
	try {
		ask.done(await load(ask.url));
	} catch (refusal) {
		if (ask.tries >= BACKOFF_MS.length) {
			// Given up for now, but not for the session: forget it so a later
			// render can start over rather than inheriting today's bad minute.
			cache.delete(ask.url);
			return ask.done(null);
		}
		const wait = BACKOFF_MS[ask.tries];
		// A spent ration or a dead network is everybody's, not this link's.
		if (refusal instanceof AskAgain && refusal.all)
			heldUntil = Math.max(heldUntil, Date.now() + wait);
		setTimeout(() => {
			waiting.push({ ...ask, tries: ask.tries + 1 });
			next();
		}, wait);
	}
}

/**
 * Thrown for an answer that means "ask again" rather than "there is nothing
 * here": the server's ration, or a request that never arrived. The difference
 * matters, because a null is remembered for the whole session.
 */
class AskAgain extends Error {
	constructor(readonly all: boolean) {
		super('unfurl: ask again');
	}
}

/** The card for one link, fetched at most once per session. */
export function unfurl(url: string): Promise<Card | null> {
	const cached = cache.get(url);
	if (cached) return cached;
	const pending = new Promise<Card | null>((done) => {
		waiting.push({ url, tries: 0, done });
	}).then((card) => {
		// A give-up has already left the cache; it is not an answer to keep.
		if (cache.get(url) === pending) settled.set(url, card);
		return card;
	});
	cache.set(url, pending);
	next();
	return pending;
}

/**
 * The lines whose link another line already carded (#3734). The same article
 * pasted again, or quoted back in a reply, is the same card twice — the link
 * stays a link, and the thread stays mostly words. `carded` is the thread's
 * own, kept across calls: which line holds the card never changes while both
 * stand, so loading earlier lines takes no card from one being read.
 */
export function repeatedLinks(
	lines: readonly { key: string; text?: string }[],
	origin: string,
	carded = new Map<string, string>(),
): Set<string> {
	const here = new Set(lines.map((line) => line.key));
	const repeats = new Set<string>();
	for (const { key, text } of lines) {
		const url = text ? cardLink(parseInline(text, origin)) : undefined;
		if (!url) continue;
		const holder = carded.get(url);
		if (holder && holder !== key && here.has(holder)) repeats.add(key);
		else carded.set(url, key);
	}
	return repeats;
}

/** The link a message's card is for — messengers preview one, not five. */
export function cardLink(parts: Part[]): string | undefined {
	return parts.find((part) => part.external && URL.canParse(part.text))?.text;
}

async function load(url: string): Promise<Card | null> {
	const host = hostOf(url);
	if (host === null) return null;
	const endpoint = oembedFor(url);
	if (endpoint) {
		// Straight to the service, as before: their oEmbed is public, sends
		// CORS, and knows more about their own media than og: tags do.
		const res = await fetch(endpoint).catch(() => {
			throw new AskAgain(false); // offline, or their service is having a moment
		});
		// A 404 from oEmbed is an answer — no such video, and there never
		// will be. A 5xx is them, not the link.
		if (res.status >= 500) throw new AskAgain(false);
		if (!res.ok) return null;
		const data = await res.json().catch(() => null);
		return data?.title
			? { title: data.title, thumb: proxied(data.thumbnail_url), host }
			: null;
	}
	// 204: the server looked and there was nothing to draw. Not an error.
	const res = await api<{
		title?: string;
		description?: string;
		image?: string;
		siteName?: string;
		host?: string;
	}>(`/api/unfurl?url=${encodeURIComponent(url)}`);
	// A refusal is not an absence. The ration and a dead network both arrive
	// here as !ok, and both are worth asking about again; 204 — the server
	// looked and there was nothing — arrives as ok with no data, and that one
	// is the answer worth keeping.
	if (!res.ok)
		throw new AskAgain(/^(rate_limited|network)$/.test(res.error.error));
	if (!res.data) return null;
	const { title, description, image, siteName } = res.data;
	if (!title && !description && !image) return null;
	return {
		title: title || res.data.host || host,
		description,
		thumb: proxied(image),
		host: res.data.host || host,
		siteName,
	};
}

/**
 * Point an image at our own origin. A thumbnail loaded straight from the
 * linked site tells that site the address of everyone who scrolled past the
 * message — the exposure `media.ts` already refuses for pasted GIFs, and a
 * chat is full of other people's links.
 */
function proxied(image: string | undefined): string | undefined {
	if (!image || !/^https?:\/\//i.test(image)) return undefined;
	return `/api/unfurl/image?url=${encodeURIComponent(image)}`;
}

function hostOf(url: string): string | null {
	try {
		return new URL(url).hostname.replace(/^www\./, '');
	} catch {
		return null;
	}
}
