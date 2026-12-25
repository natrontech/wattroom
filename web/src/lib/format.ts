/**
 * Display formatting, one home (#230). These were retyped per surface — the
 * w/kg one four times without the divide-by-zero guard.
 */

/** m:ss, minutes unbounded ("90:00"). The workout editor round-trips this
 * shape ("m:ss — a bare number is minutes") — never add an hours segment. */
export function formatClock(seconds: number): string {
	const minutes = Math.floor(seconds / 60);
	return `${minutes}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

/** h:mm:ss above an hour, m:ss below — media positions (jukebox seek bar). */
export function formatClockLong(sec: number): string {
	const s = Math.max(0, Math.floor(sec));
	const m = Math.floor(s / 60) % 60;
	const h = Math.floor(s / 3600);
	const two = (n: number) => String(n).padStart(2, '0');
	return h > 0 ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

/** Ride-length prose: "48 min" under an hour, "9 h 40" past it. */
export function formatDuration(seconds: number): string {
	const minutes = Math.max(0, Math.round(seconds / 60));
	if (minutes < 60) return `${minutes} min`;
	return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
}

/**
 * Session times: "Today 18:30", "Tomorrow 18:30", else "Thu 18:30" — with
 * day/month when the date matters, and always a week or more away, where a
 * bare weekday names the wrong one. The picker teaches Today and Tomorrow,
 * so the row that follows says them back rather than "Tue 09/09".
 */
export function formatWhen(
	iso: string,
	withDate = false,
	now = Date.now(),
): string {
	const then = new Date(iso);
	const time = then.toLocaleTimeString(undefined, {
		hour: '2-digit',
		minute: '2-digit',
	});
	const daysAway = calendarDaysApart(new Date(now), then);
	if (daysAway === 0) return `Today ${time}`;
	if (daysAway === 1) return `Tomorrow ${time}`;
	return then.toLocaleString(undefined, {
		weekday: 'short',
		...(withDate || Math.abs(daysAway) > 6
			? { day: '2-digit', month: '2-digit' }
			: {}),
		hour: '2-digit',
		minute: '2-digit',
	});
}

/** Whole calendar days from `from` to `to` in local time; negative for the past. */
function calendarDaysApart(from: Date, to: Date): number {
	const a = new Date(from.getFullYear(), from.getMonth(), from.getDate());
	const b = new Date(to.getFullYear(), to.getMonth(), to.getDate());
	return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

/**
 * When someone joined, to the month: "Sept 2026". The rows that say "since"
 * (a crew's people and its ban list) all use it, so they cannot drift apart.
 */
export function formatMonth(iso: string): string {
	return new Date(iso).toLocaleDateString(undefined, {
		month: 'short',
		year: 'numeric',
	});
}

/**
 * A past day, short: "Tue 16 Sep". What a card in a list says it was from —
 * a ridden workout's last evening, a session's recap (#2625).
 */
export function formatShortDate(ms: number): string {
	return new Date(ms).toLocaleDateString(undefined, {
		weekday: 'short',
		day: 'numeric',
		month: 'short',
	});
}

/** A message's wall-clock time, "23:33" — the stamp beside every chat line. */
export function formatTime(ms: number): string {
	return new Date(ms).toLocaleTimeString(undefined, {
		hour: '2-digit',
		minute: '2-digit',
	});
}

/**
 * The day a chat line was written, for the divider above a day's first line:
 * "Today", "Yesterday", else "Monday 21 September" — the year only once it is
 * not this one. `formatTime` beside the line says the rest. Short, "Mon 21
 * Sep", for a row with more to say than its day.
 */
export function formatDay(
	ms: number,
	now = Date.now(),
	width: 'long' | 'short' = 'long',
): string {
	const then = new Date(ms);
	const ago = -calendarDaysApart(new Date(now), then);
	if (ago === 0) return 'Today';
	if (ago === 1) return 'Yesterday';
	return then.toLocaleDateString(undefined, {
		weekday: width,
		day: 'numeric',
		month: width,
		...(then.getFullYear() === new Date(now).getFullYear()
			? {}
			: { year: 'numeric' }),
	});
}

/** Whether two instants fall on one local calendar day. */
export function sameDay(a: number, b: number): boolean {
	return calendarDaysApart(new Date(a), new Date(b)) === 0;
}

/**
 * What a temporary line has left (#2644): "45 min", "23 h", "6 d" — rounded
 * up, so a line never claims less time than it has, and "1 min" at the end.
 */
export function formatLeft(ms: number): string {
	const minutes = Math.max(1, Math.ceil(ms / 60_000));
	if (minutes < 60) return `${minutes} min`;
	const hours = Math.ceil(minutes / 60);
	if (hours < 24) return `${hours} h`;
	return `${Math.ceil(hours / 24)} d`;
}

/** A line's stamp spelled out, for its tooltip: date and time together. */
export function formatStamp(ms: number): string {
	return new Date(ms).toLocaleString(undefined, {
		dateStyle: 'full',
		timeStyle: 'short',
	});
}

/** One decimal, or an en dash while weight is unknown — never `Infinity`. */
export function wkg(watts: number, kg: number | null | undefined): string {
	return kg && kg > 0 ? (watts / kg).toFixed(1) : '–';
}

/** Metres as kilometres to one decimal, the way a road's readouts give them. */
export function formatKm(m: number): string {
	return (m / 1000).toFixed(1);
}
