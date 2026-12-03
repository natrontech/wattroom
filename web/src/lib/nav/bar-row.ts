/**
 * How the now bar lays out the ride's row (#4569). `line`: the row fits
 * beside the bar's other things. `stack`: it takes a line of its own above
 * them. `fold`: the only other thing is the navigation button, so it goes
 * under the row's More rather than sit alone on a second line.
 */
export type BarRow = 'line' | 'stack' | 'fold';

export function barRow({
	inner,
	beside,
	kept,
	extra,
	more,
	others,
	nav,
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
	/** Whether one of them is the navigation button. */
	nav: boolean;
}): BarRow {
	if (others === 0 || kept + (extra ? more : 0) <= beside) return 'line';
	// Folded, More holds the navigation, so it shows even with nothing tucked.
	return others === 1 && nav && kept + more <= inner ? 'fold' : 'stack';
}
