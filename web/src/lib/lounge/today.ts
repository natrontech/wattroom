/**
 * What this screen did in the lounge today, kept in localStorage so a reload
 * keeps it and the next day forgets it: bites of the weekend breakfast and
 * the goldfish gone gold. And how many of the crew's sessions this screen has
 * seen, so a new polaroid slides onto the corkboard once.
 */
const BITES = 'wattroom.lounge.bites';
const GOLD = 'wattroom.lounge.gold';
const SEEN = 'wattroom.lounge.sessions.';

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

/**
 * Whether the crew rode a session since this screen last looked: never on a
 * screen's first look, so a new room does not greet anyone with a slide.
 */
export function newPolaroid(crew: string, sessions: number): boolean {
	const seen = read(SEEN + crew);
	write(SEEN + crew, String(sessions));
	return seen !== '' && sessions > Number(seen);
}
