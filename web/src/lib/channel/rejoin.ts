/**
 * A reload puts you back where you were (#480): in the channel, in its voice,
 * away if you were away, from whatever page you reloaded. Besides a click on
 * the channel in the sidebar (voice-intent.ts, #2702), nothing else joins voice.
 *
 * The page dies with its connections, so a reload starts from nothing and the
 * rider is gone without noticing. The fix is a per-tab note of the place the
 * tab is in, kept warm while it is in it and torn up the moment the rider
 * leaves (keep-note.svelte.ts).
 *
 * The decision is deliberately a pure function: joining LiveKit cannot be
 * exercised without LiveKit, but *whether* to join is the part that has to be
 * right, and it is the part a test can pin down.
 */

/** One tab's note of a place. Keyed by tab id — a device runs several. */
export interface VoiceNote {
	/** The place's address key (`PlaceAddress.key`). */
	key: string;
	/** Its crew and name, to open it again from any page. */
	crew?: string;
	name?: string;
	/** Last heartbeat, `Date.now()` — not the join, so a long ride still counts. */
	at: number;
	/** In its voice. Absent in a note an older build wrote, which only voice did. */
	voice?: boolean;
	/** Was the mic open? A rider who was muted comes back muted. */
	mic: boolean;
	/** Stepped out: why, and whether coming back opens the mic. */
	away?: { reason: string; mic: boolean };
	/** Sitting out the music (listening.svelte.ts). */
	music?: { mode: 'skip' | 'stop'; on: string | null };
	/** The page said goodbye: the tab reloaded or closed, and holds no mic. */
	left?: boolean;
}

/** Every tab's note on this device, keyed by tab id. */
export type VoiceNotes = Record<string, VoiceNote>;

/**
 * Older than this and it is not a refresh, it is coming back after lunch —
 * SPEC.md "Voice channel audio defaults", recorded there by the ADR-0010
 * amendment.
 */
export const REJOIN_WINDOW_MS = 60_000;

/** How often a live tab restamps its note. Three beats fit the window. */
export const REJOIN_HEARTBEAT_MS = 20_000;

/** What the rejoin restores. The camera is never in here — see below. */
export interface Rejoin {
	/** Open the mic on arrival, or come back listening only. */
	mic: boolean;
}

export interface RejoinInput {
	/** Every tab's note as read from storage — missing or junk is fine. */
	notes: VoiceNotes | null | undefined;
	/** This tab's id, stable across a reload and unique per tab. */
	tab: string;
	/** The key of the place being opened. */
	key: string;
	/** `voiceUp(account.me)` — no AV, or AV down, no rejoin (#2850). */
	avEnabled: boolean;
	now: number;
}

function fresh(note: VoiceNote, now: number): boolean {
	const age = now - note.at;
	// A stamp from the future means the clock moved under us; that is not
	// evidence of a refresh, so it does not buy one.
	return age >= 0 && age <= REJOIN_WINDOW_MS;
}

function isNote(value: unknown): value is VoiceNote {
	if (typeof value !== 'object' || value === null) return false;
	const note = value as Partial<VoiceNote>;
	return (
		typeof note.key === 'string' &&
		typeof note.at === 'number' &&
		Number.isFinite(note.at) &&
		typeof note.mic === 'boolean'
	);
}

/**
 * Should this tab walk straight back into voice, and with the mic open?
 *
 * `null` means stay off — the rider presses Join voice, exactly as today.
 * Every unknown answers `null`: a cleared, corrupt or older-version store
 * just does not rejoin, which is the pre-#480 behaviour and harmless.
 *
 * The mic held by another tab is the one veto that is not about this tab at
 * all. Joining is what moves the mic between tabs (#293: newest wins), so an
 * automatic rejoin would silently steal the mic from the tab the rider is
 * actually talking into. It yields instead, whatever channel that tab is in —
 * there is one microphone on the machine, and it is in use.
 */
export function shouldRejoinVoice(input: RejoinInput): Rejoin | null {
	const { notes, tab, key, avEnabled, now } = input;
	if (!avEnabled) return null;
	if (typeof notes !== 'object' || notes === null) return null;

	const mine = notes[tab];
	if (!isNote(mine)) return null;
	if (mine.key !== key || mine.voice === false) return null;
	if (!fresh(mine, now)) return null;

	for (const [id, note] of Object.entries(notes)) {
		if (id === tab || !isNote(note)) continue;
		if (note.mic && !note.left && fresh(note, now)) return null;
	}
	return { mic: mine.away ? mine.away.mic : mine.mic };
}

// ── The edges: storage in, storage out ──────────────────────────────────────
// Same shape and versioning as `wattroom.voice.v1` / `wattroom.devices.v1`:
// one JSON object under one versioned key, and every failure is silent
// because none of this is worth breaking a call over.

const NOTES_KEY = 'wattroom.voice.rejoin.v1';
/** Per TAB, not per device: sessionStorage survives F5 and dies with the tab. */
const TAB_KEY = 'wattroom.tab.v1';

/** This tab's identity across reloads. Reload-stable is the whole point. */
export function tabId(): string {
	try {
		const seen = sessionStorage.getItem(TAB_KEY);
		if (seen) return seen;
		const fresh = crypto.randomUUID();
		sessionStorage.setItem(TAB_KEY, fresh);
		return fresh;
	} catch {
		// Storage blocked: a per-load id never matches a note, so no rejoin.
		return 'no-storage';
	}
}

export function readNotes(): VoiceNotes | null {
	try {
		const raw = JSON.parse(localStorage.getItem(NOTES_KEY) ?? 'null');
		return typeof raw === 'object' && raw !== null ? (raw as VoiceNotes) : null;
	} catch {
		return null;
	}
}

/**
 * Restamp this tab's note, dropping every note nothing can act on any more —
 * a crashed tab's leftovers stop vetoing the mic once they go stale.
 */
export function writeNote(tab: string, note: VoiceNote): void {
	try {
		const notes = readNotes() ?? {};
		const kept: VoiceNotes = {};
		for (const [id, other] of Object.entries(notes))
			if (id !== tab && isNote(other) && fresh(other, note.at))
				kept[id] = other;
		kept[tab] = note;
		localStorage.setItem(NOTES_KEY, JSON.stringify(kept));
	} catch {
		// per-device convenience only
	}
}

/** Leaving is the rider saying so: leaving then reloading stays out. */
export function clearNote(tab: string): void {
	try {
		const notes = readNotes();
		if (!notes) return;
		delete notes[tab];
		localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
	} catch {
		// per-device convenience only
	}
}

/** Where the note of a crew session goes, beside the tab's note of its call. */
export const sessionNote = () => `${tabId()}/session`;

/**
 * The note the page before this one left, when this is that tab come back: it
 * said goodbye, or it crashed and was reloaded. Never a duplicated tab's: it
 * copies its twin's id, and the twin is still in the call.
 */
export function leftBehind(tab: string): VoiceNote | null {
	const note = readNotes()?.[tab];
	if (!isNote(note) || !fresh(note, Date.now())) return null;
	const [page] = performance.getEntriesByType(
		'navigation',
	) as PerformanceNavigationTiming[];
	return note.left || page?.type === 'reload' ? note : null;
}
