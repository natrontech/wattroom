<script lang="ts">
	/**
	 * The one way into a ride from a voice channel (#4616): with whom. Every
	 * door in the channel opens it (the NowBar's Ride, a running session's
	 * line, a workout's Ride while you are in a call), pre-filled from where
	 * it was pressed. Each row acts on tap, the way a picker of rooms does:
	 * nothing waits on a Next.
	 *
	 * A door with nothing to ask never opens it: outside a voice channel a
	 * workout's Ride starts at once (the rider's call, 2026-11-16).
	 *
	 * It asks only what nothing after it asks. Alone goes to the ride card,
	 * which holds workout or free ride, the road and the games. Start a
	 * session opens the session picker, which holds Each on their own, a
	 * workout everyone rides, One road, one bunch and the games. A workout is
	 * chosen in a full picker, never from a short list here.
	 */
	import CalendarCheck from '@lucide/svelte/icons/calendar-check';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Mountain from '@lucide/svelte/icons/mountain';
	import Radio from '@lucide/svelte/icons/radio';
	import User from '@lucide/svelte/icons/user';
	import Users from '@lucide/svelte/icons/users';
	import Modal from '#lib/components/Modal.svelte';
	import type { RideWho } from './ride-choice.ts';

	let {
		channelName,
		running,
		who = null,
		pick = null,
		onAlone,
		onJoin,
		onJoinOwn,
		onJoinFree,
		onStart,
		onClose,
	}: {
		channelName: string;
		/** The session riding here, when one is: what and how many. */
		running: { workout: string; riders: number } | null;
		/** The row the door chose: lit, and where the keyboard starts. */
		who?: RideWho | null;
		/** A workout the door already chose (a card's Ride, today's plan):
		 *  what the card or the picker after this opens on. */
		pick?: string | null;
		/** Alone: onto the ride card, on the door's workout when it chose one. */
		onAlone: (workoutId: string | null) => void;
		onJoin: () => void;
		/** Your own workout beside the session: the picker chooses it. */
		onJoinOwn: (workoutId: string | null) => void;
		onJoinFree: () => void;
		/** Start a session: the picker, on the door's workout when it chose one. */
		onStart: (workoutId: string | null) => void;
		onClose: () => void;
	} = $props();

	const row = (lit: boolean) =>
		`flex w-full items-center gap-3 rounded-lg border px-4 py-3 text-left min-h-14 ${
			lit
				? 'border-neon bg-surface-raised ring-neon/50 ring-2'
				: 'border-ink/10 hover:bg-surface-raised active:bg-ink/10'
		}`;
	// The door's choice takes the focus, so Enter rides it.
	const focusIf = (on: boolean) => (node: HTMLElement) => {
		if (on) queueMicrotask(() => node.focus());
	};
</script>

{#snippet choice(
	Icon: typeof User,
	label: string,
	hint: string,
	lit: boolean,
	onclick: () => void,
)}
	<button class={row(lit)} {onclick} {@attach focusIf(lit)}>
		<Icon size={20} class="shrink-0" />
		<span class="min-w-0 flex-1">
			<span class="block font-semibold">{label}</span>
			<span class="text-muted block text-xs">{hint}</span>
		</span>
		<ChevronRight size={18} class="text-muted shrink-0" />
	</button>
{/snippet}

<Modal label="Ride" onclose={onClose} class="max-w-md">
	<p class="eyebrow">ride</p>
	{#if running}
		<p class="text-muted mt-1 text-xs">
			<span class="font-display">{running.riders}</span> riding {running.workout}
			in {channelName}
		</p>
	{/if}

	<div class="mt-4 flex flex-col gap-2">
		{@render choice(
			User,
			'Alone',
			pick
				? 'Your workout, on your own: road and mode next'
				: 'A workout or a free ride, saved to you',
			who === 'alone',
			() => onAlone(pick),
		)}
		{#if running}
			{@render choice(
				Users,
				`Join ${running.workout}`,
				'One timeline, with the coach',
				who === 'join',
				onJoin,
			)}
			<!-- Beside the session: its voice and board, your own targets. -->
			<p class="eyebrow mt-2">
				or beside them, in their voice and board, not their bunch
			</p>
			{@render choice(
				CalendarCheck,
				'My own workout, in ERG',
				'Pick it next, from your whole shelf',
				false,
				() => onJoinOwn(pick),
			)}
			{@render choice(
				Mountain,
				'Free ride',
				'Your own watts, grade or road',
				false,
				onJoinFree,
			)}
		{:else}
			{@render choice(
				Radio,
				'Start a session',
				`${channelName} rides with you, you coach. A workout, a road or a game next`,
				who === 'start',
				() => onStart(pick),
			)}
		{/if}
	</div>

	<div class="mt-5 flex justify-end">
		<button onclick={onClose} class="btn btn-ghost btn-lg">Cancel</button>
	</div>
</Modal>
