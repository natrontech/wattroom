/**
 * The device chip's words and colours (the foot row), apart from the store
 * so a test needs no channel connection.
 */
import type { PairState } from '#lib/session/sensor-status.ts';

const SAID: Record<PairState, string> = {
	idle: 'not paired',
	connecting: 'pairing',
	reconnecting: 'reconnecting',
	connected: 'connected',
	failed: 'failed to pair',
};

/** The chip's title and label: "Trainer connected · heart rate not paired". */
export function devicesLine(trainer: PairState, heart: PairState): string {
	return `Trainer ${SAID[trainer]} · heart rate ${SAID[heart]}`;
}

/** One icon's colour: green live, amber on its way, red failed, dim idle. */
export function pairTone(state: PairState): string {
	if (state === 'connected') return 'text-ok';
	if (state === 'failed') return 'text-danger';
	if (state === 'idle') return 'text-muted-dim';
	return 'text-warn';
}
