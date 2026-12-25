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

/** What a plan defaults to: the next full hour. */
export function nextHourInput(): string {
	const t = new Date(Date.now() + 60 * 60 * 1000);
	t.setMinutes(0, 0, 0);
	return toLocalInput(t);
}
