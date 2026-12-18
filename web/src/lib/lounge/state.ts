/**
 * The lounge's shared lamp, weather, stove, mood and radio as the client
 * reads them (ADR-0094).
 */
import type { LoungeState } from '#lib/protocol.ts';
import type { Sky } from '#lib/lounge/palette.ts';
import {
	nextRecordAt,
	recordAt,
	shelfOf,
	type Crate,
} from '#lib/lounge/records.ts';
import { SLOT_SEC, type Style } from '#lib/lounge/station.ts';

/** The hub's LoungeWeathers, read side by side in protocol/lounge_test.go. */
export const WEATHERS = ['rain', 'clear', 'snow'] as const;
export type Weather = (typeof WEATHERS)[number];

/** What the window shows; a tick with no lounge is the scene as it opens. */
export function weatherOf(state: LoungeState | undefined): Weather {
	const w = state?.weather;
	return WEATHERS.find((known) => known === w) ?? 'rain';
}

export function nextWeather(now: Weather): Weather {
	return WEATHERS[(WEATHERS.indexOf(now) + 1) % WEATHERS.length];
}

/**
 * What a channel can pick: a crate of records ('' is Records, lofi hip hop),
 * or 'mix', the station generated in the browser (Synth). The hub's
 * LoungeRadioStyles and ''. A word this build does not know, such as the
 * generated 'lofi' of old, plays Records.
 */
export const RADIO_PICKS = [
	'',
	'chip',
	'ambient',
	'synthwave',
	'acoustic',
	'mix',
] as const;
export type RadioPick = (typeof RADIO_PICKS)[number];

/** The crate a pick plays, or null for Synth. */
export const crateOf = (pick: RadioPick): Crate | null =>
	pick === 'mix' ? null : pick === '' ? 'lofi' : pick;

/** The style the channel picked; a word this build does not know plays records. */
export function radioPickOf(state: LoungeState | undefined): RadioPick {
	return RADIO_PICKS.find((known) => known === state?.radioStyle) ?? '';
}

/**
 * What the generated station plays for a pick: Synth's mix, or the style
 * nearest a crate when this server has no records to play.
 */
export function stationPick(pick: RadioPick): Style | '' {
	return pick === 'chip' || pick === 'ambient' ? pick : '';
}

/** How long a skip waits for the next start: time for the tick to reach every screen. */
const SKIP_LEAD_MS = 1000;

/**
 * House radio's Next: the shift that starts the next record, or the next
 * tune of `pick`, a second from now on every screen. Always more than
 * `shiftMs`, as the hub requires.
 */
export function skipShift(
	station: string,
	pick: RadioPick,
	shiftMs: number,
	nowMs: number,
): number {
	// A hair on, so a clock that sits on a record's first sample after the
	// last skip moves to the next one instead of landing where it is.
	const at = (nowMs + shiftMs + SKIP_LEAD_MS) / 1000 + 0.002;
	const crate = crateOf(pick);
	const next = crate
		? nextRecordAt(station, at, shelfOf(crate))
		: (Math.floor(at / SLOT_SEC) + 1) * SLOT_SEC;
	return Math.round(next * 1000 - SKIP_LEAD_MS - nowMs);
}

/**
 * A name for what house radio plays at server time `sec`: it changes when a
 * record ends (the gap after it is not the record) and when a tune does.
 * A queued song takes the deck at that change (#4708).
 */
export function radioSongAt(
	station: string,
	pick: RadioPick,
	sec: number,
): string {
	const crate = crateOf(pick);
	if (!crate) return `tune:${Math.floor(sec / SLOT_SEC)}`;
	const { record, at } = recordAt(station, sec, shelfOf(crate));
	return at * 1000 >= record.ms ? `${record.file}:after` : record.file;
}

/**
 * The hub's LoungeMoods and what each sets for everyone in one tap: the sky
 * and its weather, the lamp and the stove. Never the radio: the room's light
 * and its music are two choices. The lamp, the stove and the weather can
 * still be turned by hand under a mood, which keeps its sky.
 */
export const MOODS = {
	rainy: {
		name: 'Rainy night',
		weather: 'rain',
		lampOff: false,
		fire: true,
		sky: 'night',
	},
	snow: {
		name: 'Snow day',
		weather: 'snow',
		lampOff: false,
		fire: true,
		sky: 'day',
	},
	sunny: {
		name: 'Sunny afternoon',
		weather: 'clear',
		lampOff: true,
		fire: false,
		sky: 'day',
	},
	arcade: {
		name: 'Neon night',
		weather: 'clear',
		lampOff: true,
		fire: false,
		sky: 'night',
	},
} as const satisfies Record<
	string,
	{
		name: string;
		weather: Weather;
		lampOff: boolean;
		fire: boolean;
		sky: Sky;
	}
>;
export type Mood = keyof typeof MOODS;

/** No mood: the window at Zurich's hour, the lamp on, the stove out. The weather stays. */
export const PLAIN = { mood: '', lampOff: false, fire: false } as const;

/** The mood the channel picked; one this build does not know is none. */
export function moodOf(state: LoungeState | undefined): Mood | '' {
	const m = state?.mood;
	return m && m in MOODS ? (m as Mood) : '';
}
