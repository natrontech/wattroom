import type { JukeboxCommand, JukeboxEntry } from '#lib/protocol.ts';
import {
	commandFromEntry,
	commandFromSavedTrack,
	type PlaylistStore,
	type SavedTrack,
	type SaveTarget,
} from '#lib/channel/playlists.svelte.ts';
import { toasts } from '#lib/toast.svelte.ts';

/**
 * Putting what everyone is hearing onto a shelf (#1427, #1517). A saved
 * playlist is a saved queue (ADR-0045), so the saving itself is one POST per
 * entry — what these add is the half a rider notices: being told what
 * happened, in one line, whether one row went or a whole queue did.
 *
 * They live here rather than in the deck's markup because the Music page
 * saves the same way from its own rows, and a save that says nothing reads
 * as a save that did not happen.
 */

/** One add command onto one shelf, and a word about it either way. */
export async function saveToPlaylist(
	store: PlaylistStore,
	target: { id: string; name: string },
	command: JukeboxCommand,
	label: string,
): Promise<void> {
	const res = await store.addTrack(target.id, command);
	toasts.push(
		res.ok ? `Saved “${label}” to “${target.name}”.` : res.error.message,
		res.ok ? undefined : { tone: 'error' },
	);
}

/** One live queue entry onto one of the shelves the deck offers. */
export function saveEntryTo(
	store: PlaylistStore,
	target: SaveTarget,
	entry: JukeboxEntry,
): Promise<void> {
	return saveToPlaylist(
		store,
		target,
		commandFromEntry(entry),
		entry.playlistTitle ?? entry.title,
	);
}

const songs = (n: number) => `${n} track${n === 1 ? '' : 's'}`;

/**
 * Add commands onto one shelf, in order. One the server refuses does not keep
 * the rest out: `theirs` counts somebody else's library tracks, `failed` the
 * others, with the last reason.
 */
async function saveAll(
	store: PlaylistStore,
	id: string,
	commands: JukeboxCommand[],
) {
	const done = { saved: 0, theirs: 0, failed: 0, refusal: '' };
	for (const command of commands) {
		const res = await store.addTrack(id, command);
		if (res.ok) done.saved++;
		// The server's one answer for a library track that is not yours.
		else if (command.trackId && res.error.error === 'validation_error')
			done.theirs++;
		else {
			done.failed++;
			done.refusal = res.error.message;
		}
	}
	return done;
}

/** Several tracks onto a shelf, and one line about what became of them. */
export async function saveAllToPlaylist(
	store: PlaylistStore,
	target: { id: string; name: string },
	commands: JukeboxCommand[],
): Promise<void> {
	const { saved, theirs, failed, refusal } = await saveAll(
		store,
		target.id,
		commands,
	);
	toasts.push(
		`Saved ${songs(saved)} to “${target.name}”.` +
			(theirs
				? ` ${theirs} ${theirs === 1 ? 'was' : 'were'} somebody else's music and stayed out.`
				: '') +
			(failed ? ` ${failed} could not be saved: ${refusal}` : ''),
		failed ? { tone: 'error' } : undefined,
	);
}

/**
 * Undo of a deleted playlist: made again under a new id with its tracks in
 * order, and no longer any channel's active playlist — neither is a client's
 * to restore. Says only what did not come back.
 */
export async function recreatePlaylist(
	store: PlaylistStore,
	name: string,
	tracks: SavedTrack[],
): Promise<void> {
	const created = await store.create(name);
	if (!created.ok) {
		toasts.push(created.error.message, { tone: 'error' });
		return;
	}
	const { theirs, failed, refusal } = await saveAll(
		store,
		created.data!.id,
		tracks.map(commandFromSavedTrack),
	);
	if (!theirs && !failed) return;
	toasts.push(
		`“${name}” is back without ${songs(theirs + failed)}.` +
			(theirs
				? ` Only the rider who uploaded a track can save it again: ${theirs}.`
				: '') +
			(failed ? ` ${failed} could not be saved: ${refusal}` : ''),
		{ tone: 'error' },
	);
}

/** What everyone is hearing tonight, kept as a crew playlist named for today. */
function todaysName(): string {
	const day = new Date().toLocaleDateString(undefined, {
		day: 'numeric',
		month: 'short',
	});
	return `Up next · ${day}`;
}

/**
 * The deck and everything behind it, as a new playlist. Entries the server
 * refuses — somebody else's library track — are counted and said, not
 * silently dropped, and so is one that failed, with the reason.
 */
export async function saveQueueAsPlaylist(
	store: PlaylistStore,
	entries: JukeboxEntry[],
): Promise<void> {
	if (!entries.length) return;
	const name = todaysName();
	const created = await store.create(name);
	if (!created.ok) {
		toasts.push(created.error.message, { tone: 'error' });
		return;
	}
	await saveAllToPlaylist(
		store,
		{ id: created.data!.id, name },
		entries.map(commandFromEntry),
	);
}
