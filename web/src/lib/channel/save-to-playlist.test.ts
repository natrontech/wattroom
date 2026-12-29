import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiError } from '#lib/api.ts';
import type { JukeboxEntry } from '#lib/protocol.ts';
import type { PlaylistStore } from './playlists.svelte';

const push = vi.hoisted(() => vi.fn());
vi.mock('#lib/toast.svelte.ts', () => ({ toasts: { push } }));

import {
	recreatePlaylist,
	saveEntryTo,
	saveQueueAsPlaylist,
} from './save-to-playlist';

const video = (n: number): JukeboxEntry => ({
	id: `e${n}`,
	videoId: `video${n}`,
	title: `Song ${n}`,
	addedBy: 'Ana',
});
const upload = (n: number): JukeboxEntry => ({
	...video(n),
	videoId: '',
	trackId: `t${n}`,
});

const notYours: ApiError = {
	error: 'validation_error',
	message: 'That track is not in your library.',
};
const offline: ApiError = {
	error: 'network',
	message: 'The server is not reachable.',
};

/** A store whose tracks are answered in turn; null is a track that went in. */
function shelf(answers: (ApiError | null)[], created: ApiError | null = null) {
	const addTrack = vi.fn();
	for (const error of answers)
		addTrack.mockResolvedValueOnce(
			error ? { ok: false, error } : { ok: true, data: {} },
		);
	const create = vi.fn(async (name: string) =>
		created
			? { ok: false, error: created }
			: { ok: true, data: { id: 'p1', name } },
	);
	return {
		addTrack,
		create,
		store: { addTrack, create } as unknown as PlaylistStore,
	};
}

/** The one toast, its playlist's date taken out. */
function said() {
	expect(push).toHaveBeenCalledOnce();
	const [text, options] = push.mock.calls[0];
	return {
		text: text.replace(/“Up next · [^”]+”/, '“Up next”'),
		tone: options?.tone,
	};
}

beforeEach(() => push.mockReset());

describe('saveQueueAsPlaylist', () => {
	it.each([
		{
			name: 'every track',
			entries: [video(1), upload(2)],
			answers: [null, null],
			text: 'Saved 2 tracks to “Up next”.',
		},
		{
			name: "one of somebody else's uploads",
			entries: [video(1), upload(2)],
			answers: [null, notYours],
			text: "Saved 1 track to “Up next”. 1 was somebody else's music and stayed out.",
		},
		{
			name: 'a connection that drops half way',
			entries: [video(1), video(2), upload(3)],
			answers: [null, offline, offline],
			text: 'Saved 1 track to “Up next”. 2 could not be saved: The server is not reachable.',
			tone: 'error',
		},
		{
			name: 'both at once',
			entries: [upload(1), video(2)],
			answers: [notYours, offline],
			text: "Saved 0 tracks to “Up next”. 1 was somebody else's music and stayed out. 1 could not be saved: The server is not reachable.",
			tone: 'error',
		},
	])('says what became of $name', async ({ entries, answers, text, tone }) => {
		const { store, addTrack } = shelf(answers);
		await saveQueueAsPlaylist(store, entries);
		expect(addTrack.mock.calls.map(([id]) => id)).toEqual(
			entries.map(() => 'p1'),
		);
		expect(said()).toEqual({ text, tone });
	});

	it('saves nothing when the playlist itself is refused, and says why', async () => {
		const { store, addTrack } = shelf([], offline);
		await saveQueueAsPlaylist(store, [video(1)]);
		expect(addTrack).not.toHaveBeenCalled();
		expect(said()).toEqual({ text: offline.message, tone: 'error' });
	});

	it('makes no empty playlist out of an empty queue', async () => {
		const { store, create } = shelf([]);
		await saveQueueAsPlaylist(store, []);
		expect(create).not.toHaveBeenCalled();
	});
});

describe('saveEntryTo', () => {
	const target = { id: 'p9', name: 'Climbs', kind: 'mine' as const };

	it('names a pasted playlist by its own title, not its first song', async () => {
		const { store } = shelf([null]);
		await saveEntryTo(store, target, {
			...video(1),
			playlistTitle: 'Warmup mix',
		});
		expect(said()).toEqual({
			text: 'Saved “Warmup mix” to “Climbs”.',
			tone: undefined,
		});
	});

	it('passes on why the server refused', async () => {
		const { store } = shelf([notYours]);
		await saveEntryTo(store, target, upload(1));
		expect(said()).toEqual({ text: notYours.message, tone: 'error' });
	});
});

describe('recreatePlaylist', () => {
	const saved = [
		{ id: 'a', videoId: 'video1', title: 'Song 1' },
		{ id: 'b', videoId: '', title: 'Song 2', trackId: 't2' },
		{ id: 'c', videoId: 'video3', title: 'Song 3' },
	];

	it('brings back every track without a word', async () => {
		const { store, addTrack } = shelf([null, null, null]);
		await recreatePlaylist(store, 'Climbs', saved);
		expect(addTrack).toHaveBeenCalledTimes(3);
		expect(push).not.toHaveBeenCalled();
	});

	it("keeps going past somebody else's upload, and says what is missing", async () => {
		const { store, addTrack } = shelf([null, notYours, null]);
		await recreatePlaylist(store, 'Climbs', saved);
		expect(addTrack.mock.calls.map(([, c]) => c.title)).toEqual([
			'Song 1',
			'Song 2',
			'Song 3',
		]);
		expect(said()).toEqual({
			text: '“Climbs” is back without 1 track. Only the rider who uploaded a track can save it again: 1.',
			tone: 'error',
		});
	});
});
