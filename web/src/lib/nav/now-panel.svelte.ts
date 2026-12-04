import type { RideWho } from '#lib/session/ride-choice.ts';

/**
 * Which now-bar panel is open, and the buttons that open them. The bar sets
 * it; the voice channel's shell draws the panel, because the jukebox reads
 * the channel's context.
 */
export const nowPanel = $state<{
	open: 'music' | 'react' | null;
	music: HTMLElement | null;
	react: HTMLElement | null;
	/** The ride sheet (#4616), over whatever page asked, pre-filled by its
	 *  door. The bar draws it, so asking navigates nowhere. */
	ride: { who: RideWho | null; pick: string | null } | null;
	/** Asked of the call's shell, which draws the session picker: open it
	 *  for `intent`, on the workout `pick`. */
	picker: { intent: 'start' | 'ride'; pick: string | null } | null;
}>({
	open: null,
	music: null,
	react: null,
	ride: null,
	picker: null,
});
