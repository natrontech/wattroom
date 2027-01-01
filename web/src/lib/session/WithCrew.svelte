<script lang="ts">
	/**
	 * A workout or a road, taken to a crew: start it now or plan it. Both open
	 * that crew's own picker on it, so a session starts and is planned the one
	 * way, and nothing chosen is chosen again.
	 */
	import CalendarClock from '@lucide/svelte/icons/calendar-clock';
	import Radio from '@lucide/svelte/icons/radio';
	import X from '@lucide/svelte/icons/x';
	import CrewMark from '#lib/components/CrewMark.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import { device } from '#lib/device.svelte.ts';
	import { presence } from '#lib/presence.svelte.ts';
	import { pickerDoor } from './doors';

	let {
		name,
		pick,
		road,
		onclose,
	}: {
		name: string;
		/** A workout's id on the shelf, or a road's: one of the two. */
		pick?: string;
		road?: string;
		onclose: () => void;
	} = $props();
</script>

<Modal label="Ride it with a crew" {onclose}>
	<div class="flex items-start gap-3">
		<div class="min-w-0 flex-1">
			<h2 class="section-title break-words">{name} with a crew</h2>
			<p class="text-muted mt-1 text-sm">Everyone rides it at their own FTP.</p>
		</div>
		<button
			onclick={onclose}
			class="icon-btn text-muted hover:text-ink -mt-1.5 -mr-2"
			aria-label="Close"
		>
			<X size={18} />
		</button>
	</div>
	<ul class="divide-frame mt-3 divide-y">
		{#each presence.crews as crew (crew.id)}
			<li class="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
				<CrewMark
					name={crew.name}
					icon={crew.icon}
					imageUrl={crew.imageUrl}
					size={32}
				/>
				<span
					class="line-clamp-2 min-w-32 flex-1 text-[15px] leading-5 font-semibold break-words"
				>
					{crew.name}
				</span>
				<span class="flex gap-2 max-sm:w-full">
					<a
						href={pickerDoor(`/crew/${crew.id}/schedule`, 'plan', pick, road)}
						class="btn btn-secondary max-sm:flex-1"
						aria-label="Plan it with {crew.name}"
					>
						<CalendarClock size={15} /> Plan
					</a>
					<!-- A phone plans, never starts. -->
					{#if !device.spectator}
						<a
							href={pickerDoor(`/crew/${crew.id}`, 'start', pick, road)}
							class="btn btn-secondary max-sm:flex-1"
							aria-label="Start it with {crew.name}"
						>
							<Radio size={15} /> Start
						</a>
					{/if}
				</span>
			</li>
		{/each}
	</ul>
</Modal>
