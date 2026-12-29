/**
 * The Rides page's weeks: Monday to Sunday by the rider's clock, newest first.
 */
type Ridden = { startedAt: string; seconds: number };

export interface RideWeek<R> {
	/** Monday, midnight. */
	at: number;
	rides: R[];
	seconds: number;
}

/** The Monday midnight the week of `ms` starts at, `ahead` weeks on. */
export function weekStart(ms: number, ahead = 0): number {
	const d = new Date(ms);
	const back = (d.getDay() + 6) % 7;
	return new Date(
		d.getFullYear(),
		d.getMonth(),
		d.getDate() - back + ahead * 7,
	).getTime();
}

/** The list, newest first as the server sends it, in its weeks. */
export function byWeek<R extends Ridden>(rides: readonly R[]): RideWeek<R>[] {
	const weeks: RideWeek<R>[] = [];
	for (const ride of rides) {
		const at = weekStart(Date.parse(ride.startedAt));
		let week = weeks.at(-1);
		if (week?.at !== at) weeks.push((week = { at, rides: [], seconds: 0 }));
		week.rides.push(ride);
		week.seconds += ride.seconds;
	}
	return weeks;
}

/** "This week", "Last week", else "Week of 14 Dec", with the year once it is another. */
export function weekLabel(at: number, now = Date.now()): string {
	if (at === weekStart(now)) return 'This week';
	if (at === weekStart(now, -1)) return 'Last week';
	const sameYear = new Date(at).getFullYear() === new Date(now).getFullYear();
	return `Week of ${new Date(at).toLocaleDateString(undefined, {
		day: 'numeric',
		month: 'short',
		...(sameYear ? {} : { year: 'numeric' }),
	})}`;
}

/** How many weeks the bars look back, this one included. */
const BARS = 10;

/**
 * Time ridden in each of the last weeks, oldest first, the empty ones too.
 * With older rides still to load, the oldest week in the list may be cut in
 * half, so the bars start after it.
 */
export function weekBars(
	weeks: readonly RideWeek<unknown>[],
	more: boolean,
	now = Date.now(),
): { at: number; seconds: number }[] {
	const whole = more ? (weeks.at(-1)?.at ?? 0) : -Infinity;
	return Array.from({ length: BARS }, (_, i) => {
		const at = weekStart(now, i - BARS + 1);
		return { at, seconds: weeks.find((w) => w.at === at)?.seconds ?? 0 };
	}).filter((bar) => bar.at > whole);
}
