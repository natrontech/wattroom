<script lang="ts">
	/**
	 * This phone as the remote for the rider's other screen (#3217, ADR-0025).
	 * From the top: the way out and End, what the big screen shows, the crew,
	 * the workout's clock, and under the thumb the pair pressed most, with the
	 * gear as the one big number. It draws only what works now
	 * (ride-controls.ts), and the same controls the riding screen's bar runs.
	 *
	 * It fits the screen exactly, whatever the phone: the rows take a share of
	 * its height with a 48 px floor, and the pair takes the rest. What appears
	 * and goes does so above the pair, which never moves under a thumb.
	 *
	 * Every press is a closed-set RemoteCommand the holding tab runs through
	 * its own controls. Easier and Harder tap and never hold: a lost release
	 * measured up to 5 phantom shifts. Chrome, not live data: neon, never the
	 * watt accent (ADR-0005).
	 *
	 * `link` is the way to the riding screen: a voice channel's socket, or the
	 * rider's own lane for a ride alone (#4425).
	 */
	import { onDestroy, untrack } from 'svelte';
	import Minus from '@lucide/svelte/icons/minus';
	import Plus from '@lucide/svelte/icons/plus';
	import X from '@lucide/svelte/icons/x';
	import { pulse } from '#lib/motion/transitions.ts';
	import { MaxRidePhotos } from '#lib/protocol.ts';
	import { play } from '#lib/sound/cues.ts';
	import type { RemoteLink } from '#lib/ride/remote-link.ts';
	import { gearsEnabled } from '#lib/ride/gears-enabled.ts';
	import { keepAwakeWhile } from '#lib/workout/keep-awake.svelte.ts';
	import {
		CONTROLS,
		END_ARMED_MS,
		gearReadout,
		phoneControls,
		phoneViews,
		remoteLine,
		type PhoneTile,
		type PhoneView,
		type RideControl,
	} from '#lib/ride/ride-controls.ts';

	let {
		link: live,
		where,
		cheer = false,
		onclose,
	}: {
		link: RemoteLink;
		/** The riding screen's device word: "desktop". */
		where: string;
		/** The ride is in a voice channel: Cheer has someone to reach. */
		cheer?: boolean;
		onclose: () => void;
	} = $props();

	const shown = $derived(phoneControls(live.view, live.pause));
	const views = $derived(phoneViews(live.view));
	// Without its connection the phone holds every control: a press would be
	// lost, or land once the network is back. A channel sounds its own drop
	// (ChannelShell), so only a ride alone's is sounded here.
	const down = $derived(live.down);

	/** What a press did, for a moment, where the line stands. */
	const SAID_MS = 4000;
	let said = $state<string | null>(null);
	let unsay: ReturnType<typeof setTimeout> | undefined;
	function say(words: string) {
		said = words;
		clearTimeout(unsay);
		unsay = setTimeout(() => (said = null), SAID_MS);
	}

	/** The riding screen answers every press; past this it did not hear it. */
	const ANSWER_MS = 3000;
	let silent = $state(false);
	let waiting: ReturnType<typeof setTimeout> | undefined;
	function send(action: string) {
		live.sendRemote(action);
		waiting ??= setTimeout(() => {
			waiting = undefined;
			// Once: a riding screen that is gone is not brought back by dialling.
			if (!silent) live.redial?.();
			silent = true;
			turning = false;
		}, ANSWER_MS);
	}
	$effect(() => {
		// Each answer is a new object, the same words or not.
		void [live.gear, live.pause, live.view, live.remoteRefusal];
		clearTimeout(waiting);
		waiting = undefined;
		silent = false;
	});

	// TV mode is a toggle, so it goes once until the riding screen says where it
	// stands: a second tap in between would put it back.
	let turning = false;
	$effect(() => {
		void live.view;
		turning = false;
	});
	function look(v: PhoneView) {
		const tv = v.action === 'tv';
		if (v.pressed && !tv) return;
		feel(15);
		if ((tv || live.view?.tv) && !turning) {
			turning = true;
			send('tv');
		}
		if (v.action && !tv) send(v.action);
	}

	// The shutter here too, when the riding screen says it took one (#4495).
	let taken = untrack(() => live.view?.pictures ?? 0);
	$effect(() => {
		const pictures = live.view?.pictures ?? 0;
		if (pictures > taken) {
			play('shutter');
			say(`Photo ${pictures} of ${MaxRidePhotos}, on the ride’s page after`);
		}
		taken = pictures;
	});

	// End ends a ride that cannot be resumed (#2623): the phone asks with a
	// second tap, so the riding screen ends it at once.
	let arming = $state(false);
	let disarm: ReturnType<typeof setTimeout> | undefined;
	onDestroy(() => {
		for (const timer of [disarm, unsay, waiting]) clearTimeout(timer);
	});

	// Each press is felt as well as heard (ux.md): a phone on the bars is
	// pressed without a look. Android's browsers vibrate; Safari has no
	// vibration, and there the press stays a sound and a picture.
	const feel = (pattern: number | number[]) => navigator.vibrate?.(pattern);

	function press(control: RideControl) {
		feel(15);
		if (control === 'cheer-back') say('Cheer sent');
		send(control);
	}
	function end() {
		clearTimeout(disarm);
		if (arming) {
			arming = false;
			say('Ended');
			return press('end');
		}
		// Two pulses say "tap again".
		feel([15, 80, 15]);
		arming = true;
		disarm = setTimeout(() => (arming = false), END_ARMED_MS);
	}

	const geared = gearsEnabled('phone');
	const SHIFTS = [
		{ action: 'easier', word: geared ? 'Easier' : 'Bias −', icon: Minus },
		{ action: 'harder', word: geared ? 'Harder' : 'Bias +', icon: Plus },
	] as const;
	const gear = $derived(live.gear && gearReadout(live.gear));
	// It pulses once when it changes, as the riding screen's does (ADR-0084).
	let gearNode = $state<HTMLElement>();
	let gearSeen: string | undefined;
	$effect(() => {
		const value = gear?.value;
		if (gearSeen !== undefined && value !== gearSeen) pulse(gearNode);
		gearSeen = value;
	});

	// A phone that opens late, was cut off or slept asks the holder where it
	// is: its gear, its view and its clock.
	let cut = false;
	$effect(() => {
		const lost = down;
		untrack(() => {
			if (lost) {
				clearTimeout(disarm);
				arming = false;
				if (!cheer) play('fault', { say: 'The remote lost its connection' });
			} else {
				send('sync');
				if (cut) say('Connected again');
				if (cut && !cheer) play('recover', { say: 'The remote is back' });
			}
			cut = lost;
		});
	});
	function onwake() {
		if (document.visibilityState === 'visible' && !down) send('sync');
	}
	// A remote that sleeps mid-ride is a phone to unlock with sweaty hands (#4219).
	keepAwakeWhile(() => true);

	const problem = $derived(
		down
			? 'No connection. Your ride goes on, and the remote comes back by itself.'
			: (live.remoteRefusal ??
					(silent
						? `Your ${where || 'riding screen'} is not answering. Is WattRoom still open there?`
						: null)),
	);
	const line = $derived(
		said ?? shown.hint ?? remoteLine(live.view, !!live.pause?.paused, where),
	);

	// A row's height is a share of the phone's, never under a thumb's 48 px
	// (ux.md).
	const row = 'flex h-[clamp(3.25rem,7.5dvh,4.5rem)] shrink-0 gap-2';
	const key =
		'btn min-w-0 gap-1.5 px-1 py-0 text-lg leading-6 font-semibold motion-safe:active:scale-[.98]';
</script>

<svelte:document onvisibilitychange={onwake} />

{#snippet tile(t: PhoneTile, cls: string)}
	{@const c = CONTROLS[t.control]}
	<button
		type="button"
		class="{key} {cls} {t.pressed ? 'btn-primary' : 'btn-secondary'}"
		disabled={down || t.disabled}
		aria-pressed={t.pressed}
		aria-label={c.label}
		onclick={() => press(t.control)}
	>
		<c.icon size={24} class="shrink-0" aria-hidden="true" />
		<span class="truncate">{c.word}</span>
	</button>
{/snippet}

<div
	class="bg-surface safe-p-3 fixed inset-0 z-50 flex touch-manipulation flex-col gap-3 overflow-y-auto overscroll-contain text-left select-none"
	role="dialog"
	aria-label="Phone remote"
	data-testid="phone-remote"
>
	<div class="flex shrink-0 items-center gap-3">
		<button
			type="button"
			class="icon-btn bg-ink/8 active:bg-ink/20 size-12"
			aria-label="Close the remote"
			onclick={onclose}
		>
			<X size={24} aria-hidden="true" />
		</button>
		<h2 class="min-w-0 flex-1 truncate text-2xl font-semibold tracking-tight">
			Remote
		</h2>
		{#if shown.end}
			<button
				type="button"
				class="{key} min-h-12 w-28 {arming ? 'btn-danger-solid' : 'btn-danger'}"
				disabled={down}
				aria-label="End ride"
				onclick={end}
			>
				{arming ? 'Tap again' : 'End ride'}
			</button>
		{/if}
	</div>

	<!-- The one line: what is wrong, else what a press did, else where it is. -->
	<div class="flex min-h-6 shrink-0 items-start gap-2 text-lg leading-6">
		<span
			class="mt-2 size-2 shrink-0 rounded-full {problem
				? 'bg-danger'
				: live.view
					? 'bg-ok'
					: 'bg-warn'}"
			aria-hidden="true"
		></span>
		{#if problem}
			<p class="text-danger min-w-0" role="alert">{problem}</p>
		{:else}
			<p
				class="text-muted min-w-0 truncate"
				aria-live="polite"
				data-testid="remote-view"
			>
				{line ?? 'Waiting for your riding screen…'}
			</p>
		{/if}
	</div>

	{#if views.length}
		<!-- What the big screen shows: its view switch, and TV mode. -->
		<div
			class="bg-ink/6 flex h-[clamp(3.5rem,7dvh,4rem)] shrink-0 gap-1 rounded-lg p-1"
			role="group"
			aria-label="View"
		>
			{#each views as v (v.word)}
				<button
					type="button"
					class="flex-auto rounded-[calc(var(--radius-lg)-0.25rem)] text-lg font-semibold disabled:opacity-40 {v.pressed
						? 'bg-ink/15'
						: 'text-muted active:bg-ink/10'}"
					disabled={down}
					aria-label={v.label}
					aria-pressed={v.pressed}
					onclick={() => look(v)}
				>
					{v.word}
				</button>
			{/each}
		</div>
	{/if}

	{#if shown.picture.length}
		<div class={row}>
			{#each shown.picture as t (t.control)}
				{@render tile(t, 'flex-1')}
			{/each}
		</div>
	{/if}

	{#if cheer}
		<div class={row}>
			{@render tile({ control: 'cheer-back' }, 'flex-1')}
		</div>
	{/if}

	{#if shown.clock.length}
		<div class={row}>
			{#each shown.clock as t (t.control)}
				{@render tile(
					t,
					t.control === 'pause' || t.control === 'resume'
						? 'flex-[1.4] text-xl'
						: 'flex-1',
				)}
			{/each}
		</div>
	{/if}

	<!-- The pair pressed most, last: under the thumb, each half of the card a
	     button from edge to edge (#3334), the gear over both. -->
	<div
		class="border-frame bg-surface-raised relative grid min-h-36 flex-1 grid-cols-2 overflow-hidden rounded-xl border [--key:clamp(3rem,16dvh,9rem)]"
	>
		<div
			class="pointer-events-none absolute inset-x-0 top-0 bottom-[calc(var(--key)+2.5rem)] flex flex-col items-center justify-center"
			aria-live="polite"
			data-testid="remote-gear"
		>
			<p class="text-muted text-lg leading-6 font-medium">
				{gear?.name ?? 'Gear'}{live.gear?.atEnd ? ' · end' : ''}
			</p>
			<p
				bind:this={gearNode}
				class="num text-neon text-[clamp(2rem,min(13dvh,26vw),7rem)] leading-none font-bold"
			>
				{gear?.value ?? '–'}{#if gear?.unit}<span class="ml-1 text-[0.45em]">
						{gear.unit}
					</span>{/if}
			</p>
		</div>
		{#each SHIFTS as s (s.action)}
			<button
				type="button"
				class="group flex min-w-0 flex-col items-center justify-end gap-1 pb-3 text-2xl leading-8 font-semibold disabled:opacity-40"
				disabled={down}
				onclick={() => {
					feel(15);
					send(s.action);
				}}
			>
				<span
					class="bg-ink/8 group-active:bg-ink/20 grid size-(--key) place-items-center rounded-full motion-safe:transition-transform motion-safe:duration-(--dur-press) motion-safe:group-active:scale-95"
				>
					<s.icon size={36} strokeWidth={2.5} aria-hidden="true" />
				</span>
				{s.word}
			</button>
		{/each}
	</div>
</div>
