import type { PickerIntent } from '#lib/channel/context.ts';

/**
 * Doors into a voice channel from outside it: an address that asks the
 * channel for one thing, once. SessionLayers does it, then takes the ask off
 * the address so a reload finds nothing to do again.
 */
const PICKER = 'picker';
const PICK = 'pick';
const ROAD = 'road';
/** The road is what the session rides, not a workout's: the picker's Roads tab. */
const OPENS = 'opens';
const INTENTS: readonly PickerIntent[] = ['start', 'plan', 'ride'];

/** What a door reads off an address: SvelteKit 3's `page.url` is read-only. */
type Address = {
	readonly href: string;
	readonly origin: string;
	readonly searchParams: { get(name: string): string | null };
};

function without(url: Address, ...params: string[]): URL {
	const rest = new URL(url.href);
	for (const param of params) rest.searchParams.delete(param);
	return rest;
}

/**
 * The editor, opened from a picker at `here` (#4082): its way back reopens
 * the picker with the same question, and on the road already chosen
 * (#4224), so a one-off workout never sends the rider looking for their
 * channel or their road again.
 */
export function buildFromPicker(
	here: Address,
	intent: PickerIntent,
	road?: string,
): string {
	const back = without(here, PICK, ROAD, OPENS);
	back.searchParams.set(PICKER, intent);
	if (road) back.searchParams.set(ROAD, road);
	return `/workouts/edit?back=${encodeURIComponent(back.pathname + back.search)}`;
}

/**
 * The picker of a voice channel, a crew's Home or its Schedule, opened on a
 * workout picked elsewhere, or on a road alone.
 */
export function pickerDoor(
	home: string,
	intent: PickerIntent,
	pick?: string,
	road?: string,
): string {
	const url = new URL(home, 'http://x');
	url.searchParams.set(PICKER, intent);
	if (pick) url.searchParams.set(PICK, pick);
	else url.searchParams.set(OPENS, 'roads');
	if (road) url.searchParams.set(ROAD, road);
	return url.pathname + url.search;
}

/**
 * A workout picked outside a voice channel, started in it (#4224): the
 * channel's picker opens on that workout and its road, so a session starts
 * the one way, in the channel, and nothing chosen is chosen again.
 */
export const startDoor = (home: string, pick: string, road?: string) =>
	pickerDoor(home, 'start', pick, road);

/** The editor's way back: a path on this site, never another origin. */
export function backFrom(url: Address): string | null {
	const raw = url.searchParams.get('back');
	if (!raw?.startsWith('/')) return null;
	const back = new URL(raw, url.href);
	return back.origin === url.origin ? back.pathname + back.search : null;
}

/** The way back, opening the picker on the workout just saved. */
export function withPick(back: string, id: string): string {
	const url = new URL(back, 'http://x');
	url.searchParams.set(PICK, id);
	return url.pathname + url.search;
}

/** The picker this address asks for, and the address without it; null for none. */
export function takePickerDoor(url: Address): {
	intent: PickerIntent;
	pick?: string;
	road?: string;
	opens?: 'roads';
	rest: URL;
} | null {
	const intent = INTENTS.find((i) => i === url.searchParams.get(PICKER));
	if (!intent) return null;
	return {
		intent,
		pick: url.searchParams.get(PICK) ?? undefined,
		road: url.searchParams.get(ROAD) ?? undefined,
		opens: url.searchParams.get(OPENS) === 'roads' ? 'roads' : undefined,
		rest: without(url, PICKER, PICK, ROAD, OPENS),
	};
}
