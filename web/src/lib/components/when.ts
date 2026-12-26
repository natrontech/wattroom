/**
 * The value format WhenPicker speaks: datetime-local, YYYY-MM-DDTHH:MM, in
 * the rider's own zone. The picker's default and the card's move field both
 * speak it (the cross-room /sessions retired with ADR-0020), and each was
 * doing the timezone-offset shuffle by hand.
 */
export function toLocalInput(when: Date): string {
	// toISOString is UTC; shifting by the offset first makes the slice read
	// as local wall-clock, which is what the input expects. In milliseconds:
	// shifting local minutes lost an hour across a clock change.
	return new Date(when.getTime() - when.getTimezoneOffset() * 60_000)
		.toISOString()
		.slice(0, 16);
}

/** When a crew rides that has shown no hour of its own yet. */
export const USUAL_TIME = '19:00';

function nextHour(now: Date): string {
	const t = new Date(now.getTime() + 60 * 60 * 1000);
	t.setMinutes(0, 0, 0);
	return toLocalInput(t);
}

/** What a plan defaults to: the next full hour. In the last hour of a day
 *  that is midnight, so the usual time tomorrow. */
export function nextHourInput(usual = USUAL_TIME, now = new Date()): string {
	const next = nextHour(now);
	const day = next.slice(0, 10);
	return day === toLocalInput(now).slice(0, 10) ? next : `${day}T${usual}`;
}

/**
 * The value a day chip gives. A time the rider set stays. Unset, today starts
 * on the next full hour and any other day on the usual time: the hour it is
 * now says nothing about Wednesday.
 */
export function pickDay(
	date: string,
	{ setTime, usual = USUAL_TIME }: { setTime?: string; usual?: string },
	now = new Date(),
): string {
	if (setTime) return `${date}T${setTime}`;
	if (date !== toLocalInput(now).slice(0, 10)) return `${date}T${usual}`;
	const next = nextHour(now);
	// Past 23:00 the next hour is tomorrow's, and the rider asked for today.
	return next.startsWith(date) ? next : `${date}T23:59`;
}
