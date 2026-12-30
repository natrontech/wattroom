/**
 * What this screen did in the lounge today, kept in localStorage so a reload
 * keeps it and the next day forgets it: bites of the weekend breakfast and
 * the goldfish gone gold. And how many of the crew's sessions and km stone
 * plates this screen has seen, so a new one is celebrated once.
 */
const BITES = 'wattroom.lounge.bites';
const GOLD = 'wattroom.lounge.gold';
const SEEN = 'wattroom.lounge.sessions.';
const PLATES = 'wattroom.lounge.plates.v1.';

/** Taps on the bowl within this many seconds of each other that turn the fish gold. */
export const GOLD_TAPS = 5;
export const GOLD_WITHIN_SEC = 3;

function read(key: string): string {
	try {
		return localStorage.getItem(key) ?? '';
	} catch {
		return '';
	}
}

function write(key: string, value: string) {
	try {
		localStorage.setItem(key, value);
	} catch {
		// Private mode: the day's bites last until the room is closed.
	}
}

/** Bites this screen took on `day` (moments.ts Day.key). */
export function bitesOn(day: string): number {
	const [on, n] = read(BITES).split(':');
	return on === day ? Number(n) || 0 : 0;
}

export function takeBite(day: string): number {
	const n = bitesOn(day) + 1;
	write(BITES, `${day}:${n}`);
	return n;
}

export const goldOn = (day: string) => read(GOLD) === day;
export const gild = (day: string) => write(GOLD, day);

/** The taps on the bowl still counting at `at`, this one included. */
export function feed(taps: readonly number[], at: number): number[] {
	return [...taps.filter((t) => at - t < GOLD_WITHIN_SEC), at];
}

/** Whether a crew's count grew since this screen last looked: never on its first look. */
function grew(key: string, count: number): boolean {
	const seen = read(key);
	write(key, String(count));
	return seen !== '' && count > Number(seen);
}

/** Whether the crew rode a session since: a new polaroid slides in. */
export const newPolaroid = (crew: string, sessions: number) =>
	grew(SEEN + crew, sessions);

/** Whether the km stone got a plate since. */
export const newPlate = (crew: string, plates: number) =>
	grew(PLATES + crew, plates);
