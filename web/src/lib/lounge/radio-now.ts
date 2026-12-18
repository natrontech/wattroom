/**
 * What house radio plays right now and its Next, worked out from the crew,
 * the style and the server clock: the lounge's Radio panel and the jukebox's
 * deck say and do the same (#4713).
 */
import type { LoungeOp, LoungeState } from '#lib/protocol.ts';
import { recordAt, shelfOf } from '#lib/lounge/records.ts';
import {
	crateOf,
	radioPickOf,
	skipShift,
	stationPick,
	type RadioPick,
} from '#lib/lounge/state.ts';
import { KEY_NAMES, STYLE_NAMES, positionAt } from '#lib/lounge/station.ts';

export interface RadioNow {
	/** The record or tune. */
	title: string;
	/** Who made the record, or the tune's style, key and tempo. */
	by: string;
}

export function radioNow(
	station: string,
	pick: RadioPick,
	shiftMs: number,
	nowMs: number,
): RadioNow {
	const at = (nowMs + shiftMs) / 1000;
	const crate = crateOf(pick);
	if (crate) {
		const { record } = recordAt(station, at, shelfOf(crate));
		return { title: record.title, by: record.artist };
	}
	const { tune } = positionAt(station, at, stationPick(pick));
	return {
		title: tune.name,
		by: `${STYLE_NAMES[tune.style]} · ${KEY_NAMES[tune.key]} · ${tune.bpm} BPM`,
	};
}

/**
 * The change that starts `style` from the top of a record or tune on every
 * screen at once. The style that already plays is its Next.
 */
export function radioRetune(
	station: string,
	lounge: LoungeState | undefined,
	style: RadioPick,
	nowMs: number,
): LoungeOp {
	return {
		radioStyle: style,
		radioShiftMs: skipShift(station, style, lounge?.radioShiftMs ?? 0, nowMs),
	};
}

/** Next record or tune, for everyone. */
export const radioNext = (
	station: string,
	lounge: LoungeState | undefined,
	nowMs: number,
) => radioRetune(station, lounge, radioPickOf(lounge), nowMs);
