/**
 * How the now bar lays out the ride's row (#4569). `line`: the row fits
 * beside the bar's other things. `fold`: it does not, so those go under the
 * row's More as its first rows and the row takes the whole bar, one line:
 * the navigation button on a ride alone, the call's voice, Away and Leave
 * too in a voice channel. `stack`: even the kept controls and More outgrow
 * the bar, so the row takes a line of its own above the rest.
 */
export type BarRow = 'line' | 'stack' | 'fold';

export function barRow({
	inner,
	beside,
	kept,
	extra,
	more,
	others,
}: {
	/** The bar's width inside its padding. */
	inner: number;
	/** What the bar's other things leave for the row on one line. */
	beside: number;
	/** The kept controls and the gaps between them. */
	kept: number;
	/** Whether controls beyond the kept ones ride in the row. */
	extra: boolean;
	/** More's width with its gap. */
	more: number;
	/** How many other things the bar shows, the navigation button included. */
	others: number;
}): BarRow {
	if (others === 0 || kept + (extra ? more : 0) <= beside) return 'line';
	// Folded, More holds what went, so it shows even with nothing tucked.
	return kept + more <= inner ? 'fold' : 'stack';
}
