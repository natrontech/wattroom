/**
 * House radio's records: real CC0 tracks the server keeps on its own shelf,
 * in crates, one per style the channel can pick (lofi hip hop for Records,
 * then 8-bit, ambient, synthwave, acoustic). records.json is the credits
 * list, one entry per track with its title, artist, source, licence and
 * crate; scripts/house-radio.py builds the files from it. Every screen in a voice channel plays the same second:
 * the record and how far into it follow from the crew and the server clock,
 * the way the generated styles do (station.ts).
 */
import RECORDS from '#lib/lounge/records.json';
import { hashSeed, prng } from '#lib/world/rand.ts';

export const CRATES = [
	'lofi',
	'chip',
	'ambient',
	'synthwave',
	'acoustic',
] as const;
export type Crate = (typeof CRATES)[number];

export interface Record {
	file: string;
	crate: string;
	title: string;
	artist: string;
	url: string;
	licence: string;
	ms: number;
}

/** A breath between records, so one never runs straight into the next. */
const GAP_SEC = 2;

const shelves = new Map<string, readonly Record[]>();

/** The records in one crate, in records.json's order. */
export function shelfOf(crate: Crate): readonly Record[] {
	let shelf = shelves.get(crate);
	if (!shelf) {
		shelf = RECORDS.filter((r) => r.crate === crate);
		shelves.set(crate, shelf);
	}
	return shelf;
}

export const radioSrc = (file: string) => `/api/radio/${file}`;

export interface RecordPosition {
	record: Record;
	/** Seconds into the record; past its length is the gap after it. */
	at: number;
}

/**
 * The record a crew's station plays at server time `sec`. Each lap through
 * the shelf is shuffled again, seeded by crew and lap.
 */
// ponytail: a lap may open on the record the last one ended with (1 in a crate).
export function recordAt(
	station: string,
	sec: number,
	shelf: readonly Record[] = shelfOf('lofi'),
): RecordPosition {
	const lap = shelf.reduce((s, r) => s + r.ms / 1000 + GAP_SEC, 0);
	const round = Math.floor(sec / lap);
	const order = [...shelf];
	const r = prng(hashSeed(`${station}:${round}`));
	for (let i = order.length - 1; i > 0; i--) {
		const j = Math.floor(r() * (i + 1));
		[order[i], order[j]] = [order[j], order[i]];
	}
	let at = sec - round * lap;
	for (const record of order) {
		const len = record.ms / 1000 + GAP_SEC;
		if (at < len) return { record, at };
		at -= len;
	}
	return { record: order[order.length - 1], at };
}

/** The server second the record after the one playing at `sec` starts. */
export function nextRecordAt(
	station: string,
	sec: number,
	shelf: readonly Record[] = shelfOf('lofi'),
): number {
	const { record, at } = recordAt(station, sec, shelf);
	return sec - at + record.ms / 1000 + GAP_SEC;
}
