<script lang="ts">
	/**
	 * The ride's own status, persistent, never a toast (errors.md): your
	 * guard — paused, counting back in, released — and the trainer going
	 * quiet, with the one big button back (#1847). Lifted out of RidingScreen
	 * so /ramp draws the same (#1799, ADR-0046). The card reads the SESSION's
	 * trainer: the pairing slot let go of it at Start, and a card wired to
	 * the slot read "Not connected — Pair" for a trainer that was connected
	 * and reattaching, and paired a second one the ride never heard.
	 */
	import Banner from '#lib/components/Banner.svelte';
	import FaultBanner from '#lib/channel/FaultBanner.svelte';
	import { createPairAgain } from '#lib/ble/pair-again.svelte.ts';
	import {
		quietTrainer,
		statusLine,
		trainerLine,
	} from '#lib/ride/status-lines.ts';
	import type { createRideSession } from '#lib/workout/session.svelte.ts';

	let {
		session,
		signalLost,
		noCrashSafety = false,
		note,
		line = false,
	}: {
		session: ReturnType<typeof createRideSession>;
		signalLost: boolean;
		/**
		 * The ride buffer would not open, so nothing is writing this ride
		 * down (#1466 finding 4). Status rather than silence because it is
		 * known before the first pedal stroke, and the rider can still act
		 * on it then — ADR-0052 rule 3.
		 */
		noCrashSafety?: boolean;
		/** What this ride adds while the trainer is quiet — the ramp's promise. */
		note?: string;
		/**
		 * Slot 1's one line over the world (TARGETS G3, #3668): the state
		 * that matters most, in words at the riding floor, with at most one
		 * ≥ 44 px recovery button — never a paragraph that pushes the band
		 * into the road.
		 */
		line?: boolean;
	} = $props();

	// The line reads from the bike like the numbers under it: sized here in vh,
	// since the desk's scale (app.css) shrinks every text-* and spacing utility.
	const WORDS = 'text-[min(clamp(1.25rem,3vh,2.5rem),5.5vw)] leading-tight';
	const BUTTON =
		'btn btn-ride shrink-0 !min-h-[max(44px,6vh)] !px-[max(16px,2vh)] !text-[clamp(1.125rem,2.6vh,2rem)]';

	const pair = createPairAgain((next) => session.repair(next));
	const paused = $derived(session.state === 'autopaused');
	const trainer = $derived(
		signalLost
			? trainerLine(quietTrainer(session.trainerStatus), paused)
			: null,
	);
	// Ride-critical first (errors.md), then the guard, then the missing copy.
	const held = $derived(
		trainer
			? {
					text: pair.error ?? trainer.text,
					alert: true,
					recover: trainer.action,
					recoverName: trainer.name,
					// The driver is already on it: the way back by hand waits its turn.
					healing: session.trainerStatus === 'connecting',
				}
			: session.held
				? { text: 'Paused', resume: true }
				: session.state === 'autopaused'
					? { text: 'Paused, you stopped pedalling' }
					: session.state === 'resuming'
						? { text: `Picking back up in ${session.resumeIn}, ease in` }
						: session.hrHoldLost
							? { text: 'No heart rate, so the hold waits' }
							: session.spiralActive
								? { text: statusLine('guard-released').text }
								: noCrashSafety
									? { text: statusLine('no-crash-copy').text }
									: null,
	);
</script>

{#if line}
	{#if held}
		<div
			data-status-line
			class="flex min-w-0 items-center gap-4"
			role={'alert' in held ? 'alert' : 'status'}
		>
			<span
				class="size-2.5 shrink-0 rounded-full {'alert' in held
					? 'bg-danger'
					: 'bg-z5'}"
			></span>
			<p class="min-w-0 {WORDS}">{held.text}</p>
			{#if 'resume' in held}
				<button onclick={() => session.resume()} class="{BUTTON} btn-primary">
					Resume
				</button>
			{/if}
			{#if 'recover' in held}
				<button
					onclick={() => void pair.run()}
					disabled={pair.busy}
					aria-label={held.recoverName}
					title={held.recoverName}
					class="{BUTTON} {held.healing ? 'btn-secondary' : 'btn-primary'}"
				>
					{pair.busy ? 'Pairing…' : held.recover}
				</button>
			{/if}
		</div>
	{/if}
{:else}
	{#if session.held}
		<div
			class="bg-z5/10 mt-4 flex items-center gap-4 rounded-lg px-5 py-3"
			role="status"
		>
			<p class="min-w-0 flex-1 text-base font-medium">Paused</p>
			<button class="btn btn-primary btn-ride" onclick={() => session.resume()}>
				Resume
			</button>
		</div>
	{:else if paused && !signalLost && !session.trainerGone}
		<div class="bg-z5/10 mt-4 rounded-lg px-5 py-3">
			<p class="text-base font-medium">Paused, you stopped pedalling</p>
			<p class="text-muted text-sm">
				Pedal to pick up where you left off. This time does not count.
			</p>
		</div>
	{:else if session.state === 'resuming'}
		<div
			class="bg-surface-raised mt-4 flex items-center gap-4 rounded-lg px-5 py-3"
		>
			<span
				class="text-watt glow-text-strong font-display text-3xl font-bold tabular-nums"
			>
				{session.resumeIn}
			</span>
			<p class="text-base">Picking back up. Ease in.</p>
		</div>
	{:else if session.hrHoldLost}
		<div class="bg-z5/10 mt-4 rounded-lg px-5 py-3">
			<p class="text-base font-medium">No heart rate, so the hold waits</p>
			<p class="text-muted text-sm">
				Your watts stay as they are until your strap reads again.
			</p>
		</div>
	{:else if session.spiralActive}
		<div class="bg-surface-raised mt-4 rounded-lg px-5 py-3">
			<p class="text-base font-medium">
				Cadence too low, so the target is off for a moment
			</p>
			<p class="text-muted text-sm">Spin up and it returns by itself.</p>
		</div>
	{/if}

	{#if signalLost}
		<!-- The session's banner, words and way back alike (#2881, ADR-0046):
	     manual recovery is one big button (errors.md), and picking the
	     trainer again carries the ride on with it. -->
		<div class="mt-4">
			<FaultBanner
				fault={{
					kind: 'trainer',
					state: quietTrainer(session.trainerStatus),
					paused,
				}}
				onRecover={() => void pair.run()}
				busy={pair.busy}
				note={[session.trainerName, note].filter(Boolean).join('. ')}
			/>
			{#if pair.error}
				<p class="text-danger mt-2 text-sm">{pair.error}</p>
			{/if}
		</div>
	{/if}

	<!-- No button: the rider cannot open the browser's storage from here, and
     naming what causes it is the whole of the way back. Warn rather than
     error — the ride itself records and saves; what is missing is the copy
     that survives a crash. -->
	{#if noCrashSafety}
		<div class="mt-4">
			<Banner tone="warn">
				<p>
					<span class="font-medium">
						This browser is not keeping its own copy of this ride.
					</span>
					<span class="text-muted">
						It still saves when you finish. But if the browser closes before the
						end, it is lost. A private window or blocked site data causes this.
					</span>
				</p>
			</Banner>
		</div>
	{/if}
{/if}
