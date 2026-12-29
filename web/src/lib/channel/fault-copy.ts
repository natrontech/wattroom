import { formatClock } from '#lib/format.ts';
import type { Fault } from '#lib/channel/types.ts';

/** What a fault banner says: a title, the line under it, and the button's word. */
export interface FaultCopy {
	title: string;
	detail: string;
	action?: string;
	/** The title as slot 1's one line over the world (#3668), where it is longer than that line holds. */
	line?: string;
	/** The button's word on that line, where `action` is longer than it holds. */
	lineAction?: string;
}

/** A ride alone waiting for its trainer: that it is paused, then the way on. */
function pausedCopy(
	state: Fault['state'],
	action: string,
	lineAction: string,
): FaultCopy {
	const [title, line, detail] =
		state === 'silent'
			? [
					'Paused, your trainer sends nothing',
					'Paused, trainer sends nothing',
					'Spin the cranks to wake it, and close any other app or tab that holds the trainer.',
				]
			: state === 'reconnecting'
				? [
						'Paused, your trainer disconnected',
						'Paused, trainer reconnecting',
						'Reconnecting. Pedal once it is back, and your ride goes on where it stopped.',
					]
				: [
						'Paused, your trainer is lost',
						'Paused, trainer lost',
						'It will not reconnect by itself. Spin the cranks to wake it, then pair it again.',
					];
	return { title, line, detail, action, lineAction };
}

// What went wrong, why it matters, what happens next — never "something went wrong".
// bufferedSeconds is how much riding this device holds for the channel; absent
// when there is no ride, so a dropped channel promises nothing stored (#2855).
export function faultCopy(fault: Fault, bufferedSeconds?: number): FaultCopy {
	// A trainer's way back is the chooser, on every riding surface (ADR-0046,
	// #2881): the driver reattaches by itself for as long as the page lives
	// (#37), so a rider whose trainer never answers again has only this.
	if (fault.kind === 'trainer') {
		const action = 'Pair the trainer again';
		const lineAction = 'Pair again';
		if (fault.state === 'no-power')
			return {
				title: 'Trainer is connected but sends no power',
				line: 'Trainer sends no power',
				detail:
					'It sends no watts, so the ride cannot be scored. Pair a power meter, or a trainer that measures power.',
				// The button opens the chooser, which is what this copy asks
				// for — "Reconnect" named the one thing that will not help
				// here, since the device is connected (#2161).
				action: 'Pair another device',
				lineAction: 'Pair another',
			};
		if (fault.paused) return pausedCopy(fault.state, action, lineAction);
		if (fault.state === 'silent')
			return {
				title: 'Trainer is connected but sending nothing',
				line: 'Trainer sends nothing',
				lineAction,
				detail:
					'Spin the cranks to wake it, and close any other app or tab that holds the trainer.',
				action,
			};
		return fault.state === 'reconnecting'
			? {
					title: 'Trainer disconnected',
					line: 'Trainer reconnecting, keep pedalling',
					detail: 'Reconnecting. Keep pedalling, your ride is still recording.',
					action,
					lineAction,
				}
			: {
					title: "Trainer didn't come back",
					line: 'Trainer lost, pair it again',
					detail:
						'It will not reconnect by itself. Spin the cranks to wake it, then pair it again.',
					action,
					lineAction,
				};
	}
	if (fault.kind === 'voice') {
		return fault.state === 'reconnecting'
			? {
					title: 'Voice dropped',
					detail:
						'Reconnecting. The others may not hear you. Your ride goes on.',
				}
			: {
					// 'lost' is a join that never connected: av-session sets
					// 'failed' only there. It is not a call that dropped, and the
					// ride may not exist (#2850) — the reason rides as the note.
					title: 'Voice could not connect',
					detail: 'You are here without the call. Everything else works.',
					action: 'Try voice again',
				};
	}
	if (fault.kind === 'mic') {
		return {
			title: 'Your microphone stopped',
			detail:
				'Unplugged, or taken by another app. The call does not hear you. Plug it back in and reconnect.',
		};
	}
	const held =
		bufferedSeconds === undefined ? undefined : formatClock(bufferedSeconds);
	if (fault.state === 'offline')
		return {
			title: 'Your connection dropped',
			detail: `This device is offline. It rejoins by itself when the network is back.${held ? ` ${held} of riding is stored here until then.` : ''}`,
		};
	return fault.state === 'reconnecting'
		? {
				title: 'Lost the channel',
				detail: held
					? `Reconnecting. ${held} of riding is kept on this device and sent when you're back.`
					: 'It rejoins by itself. Nothing for you to do.',
			}
		: {
				title: "Still can't reach the channel",
				detail: `Trying every 10 seconds.${held ? ` Your ride is safe: ${held} is kept here and sent on reconnect.` : ' Voice and the session are offline.'}`,
			};
}
