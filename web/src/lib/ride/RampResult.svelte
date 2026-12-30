<script lang="ts">
	/**
	 * The ramp's number and what to do with it (#1799): the FTP, the w/kg,
	 * Save / Test again / keep the old one, and the LTHR suggestion. Lifted
	 * out of the page, which had grown past the ceiling drawing the test and
	 * its result on one sheet. Owns the two saves: the account first, this
	 * browser second (#1543, #1571).
	 */
	import type { Snippet } from 'svelte';
	import Banner from '#lib/components/Banner.svelte';
	import { formatClock } from '#lib/format.ts';
	import { pushProfile } from '#lib/profile-sync.svelte.ts';
	import { createProfileStore, PROFILE_LIMITS } from '#lib/profile.svelte.ts';
	import { ftpFromRamp, RAMP } from '#lib/workout/ramp.ts';

	let {
		watts,
		heartRates,
		elapsed,
		stepsDone,
		onRestart,
		onFtpSaved,
		children,
	}: {
		/** The ramp part's power and heart rate, never its cool-down's (#4558). */
		watts: number[];
		heartRates: number[];
		/** How long the ramp part lasted. */
		elapsed: number;
		stepsDone: number;
		onRestart: () => void;
		/**
		 * The number the rider just accepted (#1572). `theRide` owns the ride
		 * this test became, and stamps it with what the test produced — the
		 * ride was saved before this button existed, carrying the old FTP.
		 */
		onFtpSaved?: (ftp: number) => void;
		/** The ride's own line and the flags, from the ramp's screen. */
		children: Snippet;
	} = $props();

	const profile = createProfileStore();
	let saved = $state(false);
	// Keeping the number is an answer, not a way out (#2634): it used to send
	// the rider to their profile and drop this result and the LTHR below.
	let kept = $state(false);
	let lthrSaved = $state(false);
	let error = $state<string | null>(null);

	const result = $derived(ftpFromRamp(watts));
	const wkg = $derived((result.ftp / profile.current.kg).toFixed(2));

	// LTHR suggestion (ADR-0014): a maximal ramp ends near HRmax, and the
	// SPEC's field estimate is 90 % of that. Suggested, never auto-applied —
	// the same posture as FTP suggestions.
	//
	// SPEC calls this one ROUGH and the panel has to say so (#1619 wrote the
	// doc and stopped there, #1620 finished it): LT2 sits anywhere in 85–92 %
	// of HRmax, and a ramp's peak need not BE HRmax — heart rate lags power,
	// so a rider who blows on step 9 never reached the rate step 12 would have
	// produced. RESEARCH §17.2. The real measurement is the 30-minute field
	// test, which the app now reads off a ride on its own.
	const maxHr = $derived(
		heartRates.reduce((peak, bpm) => Math.max(peak, bpm), 0),
	);
	const suggestedLthr = $derived.by(() => {
		const estimate = Math.round(0.9 * maxHr);
		return estimate >= PROFILE_LIMITS.minLthr &&
			estimate <= PROFILE_LIMITS.maxLthr
			? estimate
			: 0;
	});
	// The account first, like the FTP below (#1571): the anchor used to live
	// in this browser alone, and the desktop app read "—" the same evening.
	async function saveLthr() {
		const message =
			(await pushProfile({ lthr: suggestedLthr })) ??
			profile.update({ lthr: suggestedLthr });
		if (message) error = message;
		else lthrSaved = true;
	}

	// The account first, this browser second (#1543): the other order
	// reported "Saved" on a push that never landed, and the next boot pulled
	// the old number back over the new one.
	async function saveFtp() {
		// 'ramp' is the provenance (#1484): this number was measured, so the
		// account stops labelling its FTP a starting guess even if the test
		// happens to land on the 200 W it was created with.
		const message =
			(await pushProfile({ ftpWatts: result.ftp, ftpSource: 'ramp' })) ??
			profile.update({ ftp: result.ftp, ftpMeasuredAt: Date.now() });
		if (message) error = message;
		else {
			saved = true;
			onFtpSaved?.(result.ftp);
		}
	}
</script>

<div class="panel panel-lg mt-6 max-w-3xl">
	<h2 class="section-title">Your new FTP</h2>
	<div class="mt-2 flex items-baseline gap-2">
		<span
			class="text-watt glow-text-strong font-display text-7xl leading-none font-bold tabular-nums"
		>
			{result.ftp}
		</span>
		<span class="text-muted text-xl">W</span>
	</div>
	<p class="num mt-3 text-sm">
		<span class="font-semibold">{wkg} W/kg</span>
		<span class="text-muted">at {profile.current.kg} kg</span>
	</p>
	<p class="text-muted num mt-3 max-w-prose text-sm">
		{Math.round(RAMP.ftpFraction * 100)} % of your best minute, {result.best} W. Good
		to about ±5 %. You lasted {formatClock(elapsed)}, {stepsDone} steps.
	</p>
	{@render children()}

	{#if error}
		<div class="mt-4"><Banner tone="error">{error}</Banner></div>
	{/if}

	{#if saved}
		<p class="mt-6 text-sm font-medium" role="status">
			Saved. Every workout now scales to {result.ftp} W.
		</p>
		<a href="/workouts" class="btn btn-secondary mt-3">Pick a workout</a>
	{:else if kept}
		<p class="text-muted mt-6 text-sm">
			Kept {profile.current.ftp} W. Every workout still scales to it.
		</p>
	{:else}
		<div class="mt-6 flex flex-wrap gap-2">
			<button
				onclick={saveFtp}
				disabled={result.ftp === 0}
				class="btn btn-primary btn-lg"
			>
				Save {result.ftp} W
			</button>
			<button onclick={onRestart} class="btn btn-secondary btn-lg">
				Test again
			</button>
			<!-- Never silently change FTP: it moves every workout's difficulty. -->
			<button onclick={() => (kept = true)} class="btn btn-ghost btn-lg">
				Keep {profile.current.ftp} W
			</button>
		</div>
	{/if}

	{#if suggestedLthr > 0}
		<div class="border-frame mt-6 border-t pt-5">
			{#if lthrSaved}
				<p class="text-ok text-sm" role="status">
					LTHR set to {suggestedLthr} bpm. Your heart-rate zones follow it.
				</p>
			{:else}
				<p class="text-muted num max-w-prose text-sm">
					Your heart rate peaked at {maxHr} bpm, so your threshold heart rate (LTHR)
					is roughly
					{suggestedLthr} bpm{profile.current.lthr
						? ` (now ${profile.current.lthr})`
						: ''}. For a measured one, ride 30 minutes solo, all out.
				</p>
				<button onclick={saveLthr} class="btn btn-secondary mt-3">
					Set LTHR to {suggestedLthr}
				</button>
			{/if}
		</div>
	{/if}
</div>
