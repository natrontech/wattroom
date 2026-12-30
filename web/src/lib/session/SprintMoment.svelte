<script lang="ts">
	import type { SprintState } from '#lib/protocol.ts';
	import type { LiveRider } from '#lib/channel/types.ts';
	import { PLACES } from '#lib/session/podium.ts';
	import { serverNow } from '#lib/server-clock.ts';
	import { wkg } from '#lib/format.ts';
	import { sprintPhase } from '#lib/session/sprint-phase.ts';

	// The sprint moment overlay (#30): klaxon countdown, the 15 s window, the
	// mini-podium. Visual only since #1412 — the klaxon, the gun and the
	// fanfare are the shell's (session-sounds), so they reach a rider on any
	// place, not only the one that draws this.
	let {
		sprint,
		myWatts,
		roster = [],
	}: {
		sprint: SprintState;
		/** Absent where the rail beside it already shows your watts. */
		myWatts?: number;
		/** The session's riders, for the live standings — absent riding alone. */
		roster?: LiveRider[];
	} = $props();

	// Ranked on w/kg, the fair ordering for mixed groups (docs/SPEC.md).
	const ranked = $derived(
		[...roster].sort((a, b) => b.watts / b.kg - a.watts / a.kg),
	);
	const leader = $derived(
		ranked.length > 0 ? ranked[0].watts / ranked[0].kg : 0,
	);

	// The server's clock, like the ERG→slope flip that reads the same window
	// (ride.svelte.ts): a laptop's wall clock is routinely seconds off, and
	// the podium used to show while the trainer was still in slope (#1411).
	let now = $state(serverNow());
	$effect(() => {
		const id = setInterval(() => (now = serverNow()), 100);
		return () => clearInterval(id);
	});

	const phase = $derived(sprintPhase(sprint, now));
	const countdown = $derived(Math.ceil((sprint.startsAtMs - now) / 1000));
	const remaining = $derived(Math.max(0, (sprint.endsAtMs - now) / 1000));
</script>

<!-- ADR-0020: the sprint takes the focus and gives it back. This was a card
     appended under the dashboard — the quietest element on screen for the
     loudest fifteen seconds in the product, which WATTROOM.md calls the one
     place the UI is allowed to go loud. `roster` absent keeps the old compact
     rendering for /dev/modes, which mounts it without a session. -->
{#if phase === 'klaxon'}
	<!-- role=status (#1593): the klaxon and the podium are state changes a
	     rider does not watch for; a screen reader hears them the way
	     ChannelStatus is heard. -->
	<!-- The status is a sibling that changes once (#1970): with the ticking
	     digit inside the region a reader re-spoke the whole klaxon every
	     second. -->
	<!-- Worded apart from the visible line: the spec finds "all out" by
	     text, and two matches are a strict-mode failure (main went red). -->
	<p class="sr-only" role="status">
		Sprint moment starting: fifteen seconds at everything you have. Your trainer
		lets go of the target
	</p>
	<div class="grid h-full place-items-center">
		<div class="text-center">
			<p class="eyebrow">Get ready</p>
			<p
				aria-hidden="true"
				class="font-display text-watt glow-text-strong text-[9rem] leading-none font-bold tabular-nums"
			>
				{Math.max(0, countdown)}
			</p>
			<p class="mt-2 text-3xl font-bold">Sprint</p>
			<p class="text-muted mt-1 text-base">15 seconds, all out</p>
		</div>
	</div>
{:else if phase === 'live'}
	<div class="grid h-full min-h-0 grid-rows-[auto_1fr] gap-4">
		<div class="flex items-end gap-6">
			{#if myWatts !== undefined}
				<div>
					<p class="eyebrow">All out</p>
					<p
						class="font-display text-watt glow-text-strong text-8xl leading-none font-bold tabular-nums"
					>
						{myWatts}
					</p>
				</div>
				<div class="ml-auto pb-2 text-right">
					<p class="eyebrow">Left</p>
					<p class="font-display text-5xl leading-none font-bold tabular-nums">
						{remaining.toFixed(1)}
					</p>
				</div>
			{:else}
				<p class="text-3xl font-bold">All out</p>
				<p
					class="font-display ml-auto text-6xl leading-none font-bold tabular-nums"
				>
					{remaining.toFixed(1)}<span
						class="text-ink/75 ml-1 text-2xl font-semibold"
					>
						s
					</span>
				</p>
			{/if}
		</div>

		{#if ranked.length > 0}
			<!-- A sprint is a contest, so the crew stops being context and becomes
			     the scoreboard. Ranked on w/kg — a 62 kg climber and a 78 kg
			     sprinter are not racing the same number (docs/SPEC.md's rule for
			     every contest here). -->
			<ol class="min-h-0 space-y-1.5 overflow-y-auto">
				{#each ranked as rider, i (rider.id)}
					<li
						class="flex items-center gap-3 rounded px-3 py-3 {rider.you
							? 'bg-surface-raised'
							: ''}"
						data-testid="sprint-standing"
					>
						<span
							class="font-display text-muted w-6 shrink-0 text-xl font-bold tabular-nums"
						>
							{i + 1}
						</span>
						<span class="flex min-w-0 flex-1 items-center gap-1.5">
							<span
								class="truncate text-lg {rider.you ? 'font-semibold' : ''}"
								data-testid="sprint-name"
							>
								{rider.name}
							</span>
						</span>
						<span
							class="bg-ink/10 hidden h-3 w-1/4 shrink-0 overflow-hidden rounded-full sm:block"
						>
							<span
								class="bg-watt block h-full transition-[width] duration-(--dur-live)"
								style="width: {leader > 0
									? Math.min(100, (rider.watts / rider.kg / leader) * 100)
									: 0}%"
							></span>
						</span>
						<span
							class="font-display w-16 shrink-0 text-right text-3xl font-bold tabular-nums {i ===
							0
								? 'text-watt glow-text'
								: ''}"
							data-testid="sprint-wkg"
						>
							{wkg(rider.watts, rider.kg)}
						</span>
						<span
							class="text-muted w-16 shrink-0 text-right text-sm tabular-nums"
						>
							{rider.watts} W
						</span>
					</li>
				{/each}
			</ol>
		{/if}
	</div>
{:else if sprint.results}
	<div class="grid h-full place-items-center" role="status">
		<div class="w-full max-w-lg text-center">
			<p class="eyebrow">Sprint podium</p>
			<ol class="mt-4 space-y-2">
				{#each sprint.results.slice(0, 3) as score, i (score.riderId)}
					{@const place = PLACES[i]}
					<li
						class="flex items-center gap-3 rounded-lg px-4 py-3 {i === 0
							? 'bg-ink/12'
							: 'bg-ink/5'}"
					>
						<place.icon
							size={28}
							class="shrink-0 {place.tone}"
							aria-label={place.label}
						/>
						<span class="flex min-w-0 flex-1 items-center gap-1.5">
							<span class="truncate text-left font-medium">{score.name}</span>
						</span>
						<span
							class="font-display text-2xl font-bold tabular-nums {i === 0
								? 'text-watt glow-text-strong'
								: ''}"
						>
							{score.wkg.toFixed(1)}
						</span>
						<span class="text-muted text-xs">w/kg</span>
					</li>
				{/each}
			</ol>
			<p class="text-muted mt-4 text-sm">Your targets return in a moment.</p>
		</div>
	</div>
{/if}
