import { describe, expect, it } from 'vitest';
import {
	trackFailure,
	trackFailureIsGlobal,
	youtubeFailureIsGlobal,
} from './playback-failure';

describe('whose playback failure it is (#1896)', () => {
	it("ends the deck's play only for what nobody can play", () => {
		for (const code of [2, 100, 101, 150])
			expect(youtubeFailureIsGlobal(code)).toBe(true);
		for (const code of [5, 0, 42])
			expect(youtubeFailureIsGlobal(code)).toBe(false);
	});
	it('treats a track that is gone as gone for everyone, and nothing else', () => {
		expect(trackFailureIsGlobal(404)).toBe(true);
		expect(trackFailureIsGlobal(410)).toBe(true);
		for (const status of [200, 206, 500, 502, 0])
			expect(trackFailureIsGlobal(status)).toBe(false);
	});
});

describe('a track failure answered late (#4735)', () => {
	it('skips a song that is gone while it is still on', () => {
		expect(trackFailure(404, true, true)).toEqual({ gone: true, act: true });
		// Sitting out changes nothing for the others: the deck still needs it.
		expect(trackFailure(404, true, false)).toEqual({ gone: true, act: true });
	});

	it('leaves the next song alone', () => {
		expect(trackFailure(404, false, true).act).toBe(false);
		expect(trackFailure(0, false, true).act).toBe(false);
	});

	it('sits only this rider out, and only while the player that failed is on', () => {
		expect(trackFailure(0, true, true)).toEqual({ gone: false, act: true });
		expect(trackFailure(0, true, false).act).toBe(false);
	});
});
