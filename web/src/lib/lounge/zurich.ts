/**
 * The room's own clock: the server's time as it reads in Zurich, where the
 * crews ride. The sky, the visitors and the calendar follow it, so every
 * screen in the channel sees the same window whatever its own time zone.
 * Only the wall clock keeps the viewer's hour.
 */
const ZURICH = new Intl.DateTimeFormat('en-GB', {
	timeZone: 'Europe/Zurich',
	year: 'numeric',
	month: 'numeric',
	day: 'numeric',
	hour: 'numeric',
	minute: 'numeric',
	second: 'numeric',
	hourCycle: 'h23',
});

/** A date whose day and hour are Zurich's at ms, for the room's moments.ts. */
export function zurichDate(ms: number): Date {
	const p = Object.fromEntries(
		ZURICH.formatToParts(ms).map((part) => [part.type, Number(part.value)]),
	);
	return new Date(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}
