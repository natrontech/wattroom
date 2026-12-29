import { afterEach, describe, expect, it, vi } from 'vitest';
import { compressImage, gifUrl } from './media';

describe('gifUrl', () => {
	it('accepts direct media URLs from the allowlisted GIF hosts', () => {
		for (const url of [
			'https://media.tenor.com/abc123/sprint.gif',
			'https://c.tenor.com/xyz/tiny.gif',
			'https://media1.tenor.com/abc/shard.gif', // both shard their hosts (#878)
			'https://media0.giphy.com/media/abc/giphy.gif',
			'https://media4.giphy.com/media/abc/giphy.webp',
			'https://i.giphy.com/abc.gif',
			// What the picker sends: Giphy's URLs carry tracking query params,
			// and the media test is on the PATH (#909).
			'https://media0.giphy.com/media/abc/giphy.gif?cid=x&ep=y&ct=g',
			'  https://media.tenor.com/pad/ok.gif  ',
		]) {
			expect(gifUrl(url), url).toBe(url.trim());
		}
	});

	it('refuses everything else', () => {
		for (const text of [
			'',
			'gg',
			'look https://media.tenor.com/abc/two-words.gif', // not the whole message
			'https://media.tenor.com/view/not-media', // no media extension
			'https://evil.example/steal.gif', // host not allowlisted
			'https://media.tenor.com.evil.example/x.gif', // suffix spoof
			'http://media.tenor.com/abc/plain.gif', // not https
			'https://giphy.com/gifs/page-link', // share page, not media
		]) {
			expect(gifUrl(text), text).toBeNull();
		}
	});
});

describe('compressImage', () => {
	afterEach(() => vi.unstubAllGlobals());

	/** A browser whose canvas writes `sizes`, by type. */
	const canvasOf = (sizes: Record<string, number>) => {
		vi.stubGlobal('createImageBitmap', async () => ({
			width: 4032,
			height: 3024,
			close: () => {},
		}));
		vi.stubGlobal('document', {
			createElement: () => ({
				getContext: () => null,
				toBlob: (done: (blob: Blob) => void, type: string) =>
					done(new Blob([new Uint8Array(sizes[type])], { type })),
			}),
		});
	};
	const photo = new Blob(['x'], { type: 'image/jpeg' });

	it('sends a JPEG where the browser writes no small WebP', async () => {
		// Safari answers a WebP with a PNG, 4 MB for a phone's photo: every
		// camera picture from an iPhone was refused.
		canvasOf({ 'image/webp': 4_000_000, 'image/jpeg': 400_000 });
		expect((await compressImage(photo))?.type).toBe('image/jpeg');
	});

	it('refuses what is too large either way', async () => {
		canvasOf({ 'image/webp': 4_000_000, 'image/jpeg': 3_000_000 });
		expect(await compressImage(photo)).toBeNull();
	});
});
