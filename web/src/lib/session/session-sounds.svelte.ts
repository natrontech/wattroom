import { cancelledOnThisScreen } from '#lib/session/cancel.ts';
import type { GameState, StartLine } from '#lib/protocol.ts';
import { gameCues, golfMoment } from '#lib/session/game-cues.ts';
import { lineCue } from '#lib/session/start-line.ts';
import { serverNow } from '#lib/server-clock.ts';
import { changes } from '#lib/sound/changes.ts';
import type { CueId } from '#lib/sound/cue-catalogue.ts';
import { PAN_LIMIT, play, playCountdownTick } from '#lib/sound/cues.ts';
import type { RaceReadout } from '#lib/race/race-view.ts';
import { passes } from '#lib/race/wheel.ts';
import { toasts } from '#lib/toast.svelte.ts';
import {
	createRideSounds,
	type RideSoundDeps,
} from '#lib/ride/ride-sounds.svelte.ts';

/**
 * What the session says out loud (#834, #686). Riders are on a bike three metres
 * from the screen and are not watching it, so every state change that asks the
 * legs for something different announces itself.
 *
 * Lifted out of ChannelShell (code-quality.md's ceiling); behaviour unchanged.
 * It is three effects reading four things, and it was the clearest seam in a
 * file where the sheet, the seat offering, the stage and the panel all meet.
 *
 * Ducking and the music-aware gate threshold are NOT here: they belong to the
 * voice channel's connection (#216), because they have to work on every page
 * rather than only the one holding this component.
 */
export interface SoundDeps extends RideSoundDeps {
	/** The shared timeline's phase, and how much countdown is left. */
	phase: () => string | undefined;
	countdownRemaining: () => number | undefined;
	/** The running game, from the tick — null or undefined when none. */
	game: () => GameState | null | undefined;
	/** Your own rider id, for the cues a game addresses to you. */
	me: () => string | undefined;
	/** The open session's coach (`coachOf`), undefined while none is. */
	coach: () => string | undefined;
	/** Your race, while you race one (#3174), its wheel heard (#3265). */
	race: () => RaceReadout | null;
	/** The session's start line (#3228), from the tick; absent off it. */
	startLine: () => StartLine | null | undefined;
}

/** What the start line's sounds say under it, for a caption. */
const LINE_SAYS: Partial<Record<CueId, string>> = {
	invite: 'The start line is open',
	join: 'A rider is at the start line',
	leave: 'A rider left the start line',
	equip: 'A trainer is ready',
};

export function createSessionSounds(deps: SoundDeps) {
	// Pause and resume are the one phase change that tells the legs to do
	// something different, and they were the silent one (#834).
	const heardPause = changes<boolean>((paused) =>
		play(paused ? 'pause' : 'resume', {
			say: paused ? 'Session paused' : 'Session resumed',
		}),
	);
	$effect(() => heardPause(deps.phase() === 'paused'));

	// The session ending is the phase change nobody announced (audit
	// 2026-09-09): the instrument vanishes, and a rider mid-interval read
	// that as a crash rather than the coach stopping it.
	const heardEnd = changes<string>((phase, previous) => {
		if (phase === 'done' && (previous === 'running' || previous === 'paused'))
			play('finish', { say: 'Session finished' });
	});
	$effect(() => heardEnd(deps.phase() ?? 'idle'));

	// The session becoming yours (#2636): handed to you, or passed to you
	// when its coach left. Only from somebody else — opening one yourself is
	// your own tap, and says nothing back. The controls appearing are the
	// visual half; a toast says why they did.
	const heardCoach = changes<string>((coach, previous) => {
		if (!coach || coach !== deps.me() || !previous) return;
		play('handoff', { say: 'You are coaching now' });
		toasts.push("You're coaching the session now.");
	});
	$effect(() => heardCoach(deps.coach() ?? ''));

	// A session cancelled before its count-in finished (#4562): the pick,
	// the start line or the countdown is gone, for everyone who saw it. One
	// that ran and ended passes through `done` and has its finish above.
	// A cancel pressed on this screen has its own toast, with the Undo; the
	// coach whose session somebody else cancelled hears it like everyone.
	const heardOpen = changes<string>((coach, previous) => {
		if (coach || !previous || deps.phase() === 'done') return;
		play('pause', { say: 'Session cancelled' });
		if (!cancelledOnThisScreen()) toasts.push('The session was cancelled.');
	});
	$effect(() => heardOpen(deps.coach() ?? ''));

	// The rider's own cues — block, guard, spiral, fault, the sprint and now
	// the count-in — are the ride's, not the session's (#1792, #1800): a rider
	// alone hears them too. The shared countdown is fed in as seconds left,
	// `0` once the timeline is running so the `go` lands, and undefined
	// otherwise — a countdown the coach cancelled goes back to idle and must
	// stay silent.
	createRideSounds({
		...deps,
		countdown: () =>
			deps.phase() === 'countdown'
				? Math.max(1, deps.countdownRemaining() ?? 0)
				: deps.phase() === 'running'
					? 0
					: undefined,
	});

	// The start line's (#3228): it opening, a rider stepping on or off, a
	// trainer on it coming ready. Silent on the first look — a rider walking
	// into a channel whose line is already open has not just seen it open.
	let seenLine: StartLine | null | undefined;
	$effect(() => {
		const line = deps.startLine() ?? null;
		const before = seenLine;
		seenLine = line;
		if (before === undefined) return;
		const cue = lineCue(before, line);
		if (cue) play(cue, { say: LINE_SAYS[cue] });
	});

	// A game's cues from here, like the sprint's (#1412 for sprints, audit
	// 2026-09-09 for games): they lived in GamePanel, which only the Training
	// place draws, so Team Relay handing you the front, your last life
	// burning or Watt Golf's hole opening was silent on the Lounge.
	createGameSounds(deps);
	// The wheel (#3265): in and out of shelter is a state change the legs
	// feel before the eyes find the RACE page, and a rider going by close
	// is heard on the side they went by — passed on the left, as on a road.
	const heardWheel = changes<boolean>((inWheel) => {
		// Over the line the wheel lets go by itself: the finish says enough.
		if (seenRace?.phase !== 'finished')
			play(inWheel ? 'wheel-in' : 'wheel-out');
	});
	let seenRace: RaceReadout | null = null;
	$effect(() => {
		const race = deps.race();
		const before = seenRace;
		seenRace = race;
		if (!race) return;
		heardWheel(!!race.inWheel);
		if (before && before.at !== race.at)
			for (const side of passes(before, race))
				play('pass', { pan: side * PAN_LIMIT });
	});
}

/**
 * A game's cues, wherever its state comes from: a session's tick, or the
 * rider's own lane on a game alone (#4539). Called during component init.
 */
export function createGameSounds(deps: Pick<SoundDeps, 'game' | 'me'>): void {
	let seenGame: GameState | null = null;
	$effect(() => {
		const game = deps.game() ?? null;
		const before = seenGame;
		seenGame = game;
		if (!game) return;
		for (const cue of gameCues(before, game, deps.me())) play(cue);
	});

	// Watt Golf's run-in is a clock, not a state change: which second was
	// last spoken is all that is kept, so a re-render stays quiet.
	// Server time (#1588): Watt Golf's hole is a server timestamp, and the
	// rider is blind by design — a fast laptop counted the wrong second in.
	let gameNow = $state(serverNow());
	$effect(() => {
		if (!deps.game()) return;
		const id = setInterval(() => (gameNow = serverNow()), 500);
		return () => clearInterval(id);
	});
	let heardGolfSecond = -1;
	$effect(() => {
		const game = deps.game();
		const moment = game ? golfMoment(game, gameNow) : null;
		if (!moment) {
			heardGolfSecond = -1;
			return;
		}
		const second = 'go' in moment ? 0 : moment.tick;
		if (second === heardGolfSecond) return;
		heardGolfSecond = second;
		if ('go' in moment) play('go');
		else playCountdownTick(moment.tick);
	});
}
