<script lang="ts">
	/**
	 * The one way into a ride from a voice channel (#4616): with whom. Every
	 * door in the channel opens it (the NowBar's Ride, a running session's
	 * line, a workout's Ride while you are in a call), pre-filled from where
	 * it was pressed, over that page. Each row acts on tap, the way a picker
	 * of rooms does: nothing waits on a Next.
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
	import { goto } from '$app/navigation';
	import { account } from '#lib/account.svelte.ts';
	import { joinSessionPath } from '#lib/channel/address.ts';
	import { channelConnection } from '#lib/channel/connection.svelte.ts';
	import Modal from '#lib/components/Modal.svelte';
	import { askPicker } from '#lib/nav/ask-ride.ts';
	import { crewLive } from '#lib/nav/crew-live.svelte.ts';
	import { nowPanel } from '#lib/nav/now-panel.svelte.ts';
	import { sessionToJoin } from './ride-choice.ts';

	// Drawn by the now bar over any page (#4616): it asks first, and only an
	// answer leaves the page the door was pressed on.
	const call = $derived(channelConnection.call);
	const ask = $derived(call ? nowPanel.ride : null);
	// The session riding here, or the crew's that someone in this call
	// started: what the sheet offers to join.
	const running = $derived(
		call
			? sessionToJoin(
					{
						state: call.live.tick?.state,
						roster: call.live.tick?.roster ?? [],
					},
					crewLive.crew(call.address.crew)?.sessions ?? [],
					account.me?.id ?? '',
				)
			: null,
	);
	// Opened, the crew's list is read again: a session started a moment ago
	// is offered without waiting for the next lobby ping.
	$effect(() => {
		if (ask) void crewLive.reload();
	});
	// A sheet asked for a call that has since gone asks nothing.
	$effect(() => {
		if (!call && nowPanel.ride) nowPanel.ride = null;
	});

	const pick = $derived(ask?.pick ?? null);
	const who = $derived(ask?.who ?? null);
	const close = () => (nowPanel.ride = null);
	// Leaves for where the answer rides; the call stays.
	function go(to: string, opts?: { reset: boolean }) {
		close();
		void goto(to, opts);
	}

	// The lit row is the door's own choice; the ground says so, no frame.
	const row = (lit: boolean) =>
		`flex w-full items-center gap-3.5 px-3 py-3 text-left min-h-16 transition-colors ${
			lit ? 'bg-ink/10' : 'hover:bg-ink/5 active:bg-ink/10'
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
		<Icon size={20} class="text-muted shrink-0" />
		<span class="min-w-0 flex-1">
			<span class="line-clamp-2 font-semibold break-words">{label}</span>
			<span class="text-muted block truncate text-[13px]">{hint}</span>
		</span>
		<ChevronRight size={18} class="text-muted shrink-0" />
	</button>
{/snippet}

{#if call && ask}
	{@const channelName = call.address.name}
	<Modal label="Ride" onclose={close} class="max-w-md">
		<h2 class="section-title">Ride</h2>
		{#if running}
			<p class="text-muted mt-1 text-sm break-words">
				<span class="num">{running.riders}</span> riding {running.workout}
				in {channelName}
			</p>
		{/if}

		<div class="divide-frame -mx-3 mt-3 flex flex-col divide-y">
			{@render choice(
				User,
				'Alone',
				pick ? 'Your workout, road and mode next' : 'A workout or a free ride',
				who === 'alone',
				() => go(pick ? `/ride?w=${encodeURIComponent(pick)}` : '/ride?alone'),
			)}
			{#if running}
				{@const join = running}
				{@render choice(
					Users,
					`Join ${join.workout}`,
					'One timeline, with the coach',
					who === 'join',
					() =>
						go(joinSessionPath(call.address.crew, join.id), { reset: false }),
				)}
				<!-- Beside the session: its voice and board, your own targets. -->
				<p class="text-muted px-3 pt-4 pb-1.5 text-[13px]">
					Beside them, on your own targets
				</p>
				{@render choice(
					CalendarCheck,
					'My own workout, in ERG',
					'Pick it next',
					false,
					// Chosen in the full picker, then ridden beside the session (#2329).
					() => (close(), askPicker('ride', pick)),
				)}
				{@render choice(
					Mountain,
					'Free ride',
					'Your own watts, grade or road',
					false,
					() => go(call.address.training),
				)}
			{:else}
				{@render choice(
					Radio,
					'Start a session',
					`You coach, ${channelName} rides with you`,
					who === 'start',
					// The picker holds every way to start, Each on their own at its top.
					() => (close(), askPicker('start', pick)),
				)}
			{/if}
		</div>

		<div class="mt-4 flex justify-end">
			<button onclick={close} class="btn btn-ghost btn-lg">Cancel</button>
		</div>
	</Modal>
{/if}
