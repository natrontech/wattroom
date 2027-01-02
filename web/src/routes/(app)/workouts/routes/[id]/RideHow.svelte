<script lang="ts">
	import Bike from '@lucide/svelte/icons/bike';
	import Footprints from '@lucide/svelte/icons/footprints';
	import ListOrdered from '@lucide/svelte/icons/list-ordered';
	import Dumbbell from '@lucide/svelte/icons/dumbbell';
	import Users from '@lucide/svelte/icons/users';
	import type { Component } from 'svelte';
	import { spectatorRideLine } from '#lib/device.svelte.ts';
	import { formatKm } from '#lib/format.ts';
	import { presence } from '#lib/presence.svelte.ts';
	import { classedOf, type Climb } from '#lib/road/climbs.ts';
	import WithCrew from '#lib/session/WithCrew.svelte';

	/**
	 * How to ride a route, beside its road (#3680): one row per way to ride,
	 * which stretch of it, and the one primary. A way is a row only once its
	 * flow works, so nothing here is a disabled promise. With a crew it opens
	 * that crew's picker on this road, whose own stretches it asks there. On a phone the
	 * primary comes first; on a desk it closes the column. A device that cannot
	 * reach a trainer still sees how, its primary disabled with the reason.
	 * Where the page draws the primary in a bar of its own, it hears what the
	 * primary is through `onaction`, and the column leaves its copy out there.
	 */
	let {
		id,
		length,
		climbs,
		carry,
		crew,
		spectator = false,
		onaction,
	}: {
		id: string;
		length: number;
		climbs: Climb[];
		/** Where the owner's last ride alone stopped short, or null. */
		carry: number | null;
		/** The road's name, where it may ride with a crew: one from Strava rides with its owner alone (ADR-0063). */
		crew?: string;
		/** This device cannot reach a trainer (`device.spectator`). */
		spectator?: boolean;
		/** The page's own bar draws the primary between lg and xl (Routes). */
		onaction?: (a: { id: string; href: string; label: string }) => void;
	} = $props();

	type Way = {
		key: string;
		icon: Component;
		label: string;
		line: string;
		/** The primary's words, when they are not the row's. */
		primary?: string;
		/** Whether Which stretch applies: Terrain Match picks its own start. */
		stretch: boolean;
		/** It needs no trainer, so any device may. */
		anywhere?: boolean;
		href: (fromM: number) => string;
	};
	const WAYS: Way[] = [
		{
			key: 'ride',
			icon: Bike,
			label: 'Ride it',
			line: 'The road’s own grade, SIM',
			stretch: true,
			href: (fromM) =>
				`/ride?road=${encodeURIComponent(id)}${fromM > 0 ? `&from=${Math.round(fromM)}` : ''}`,
		},
		{
			key: 'legs',
			icon: ListOrdered,
			label: 'Ride its workout',
			line: 'ERG by the road, at your FTP',
			stretch: false,
			href: () => `/ride?road=${encodeURIComponent(id)}&leg=1`,
		},
		{
			key: 'workout',
			icon: Dumbbell,
			label: 'Workout on it',
			line: 'Pick a workout; Terrain Match picks the start',
			primary: 'Pick a workout',
			stretch: false,
			href: () => `/workouts?on=${encodeURIComponent(id)}`,
		},
		{
			key: 'scout',
			icon: Footprints,
			label: 'Scout it',
			line: 'No trainer: look it over, cut and fix it',
			stretch: false,
			anywhere: true,
			href: () => `/workouts/routes/${encodeURIComponent(id)}/scout`,
		},
	];
	let asking = $state(false);
	let way = $state('ride');
	const chosen = $derived(WAYS.find((w) => w.key === way) ?? WAYS[0]);

	const classed = $derived(classedOf(climbs));
	let stretch = $state<'whole' | 'carry' | 'climb'>('whole');
	let climbAt = $state(0);
	const climb = $derived(classed[Math.min(climbAt, classed.length - 1)]);
	const fromM = $derived(
		stretch === 'carry' && carry !== null
			? carry
			: stretch === 'climb' && climb
				? climb.startM
				: 0,
	);
	const said = $derived(
		stretch === 'carry' && carry !== null
			? `Where you left off, to the end.`
			: stretch === 'climb' && climb
				? `Km ${formatKm(climb.startM)} to the top at km ${formatKm(climb.topM)}.`
				: `All ${formatKm(length)} km.`,
	);
	$effect(() =>
		onaction?.({
			id,
			href: chosen.href(fromM),
			label: chosen.primary ?? chosen.label,
		}),
	);
	const chip = (on: boolean) =>
		`rounded px-3 py-1.5 text-sm font-medium pointer-coarse:min-h-11 ${on ? 'bg-ink/10 text-ink' : 'text-muted hover:bg-ink/5 hover:text-ink'}`;
</script>

<div class="flex flex-col gap-5">
	<div>
		<h2 class="section-title">How</h2>
		<div class="mt-2 grid gap-1" role="group" aria-label="how to ride it">
			{#each WAYS as w (w.key)}
				<button
					type="button"
					onclick={() => (way = w.key)}
					aria-pressed={way === w.key}
					class="flex w-full items-start gap-3 rounded-lg px-3 py-2 text-left transition-colors {way ===
					w.key
						? 'bg-ink/10'
						: 'hover:bg-ink/5'}"
				>
					<w.icon
						size={18}
						class="mt-0.5 shrink-0 {way === w.key ? '' : 'text-muted'}"
					/>
					<span class="min-w-0">
						<span class="text-ink block text-sm font-semibold">{w.label}</span>
						<span class="text-muted block text-[13px]">{w.line}</span>
					</span>
				</button>
			{/each}
		</div>
	</div>

	{#if chosen.stretch}<div>
			<p class="eyebrow">Which stretch</p>
			<div
				class="mt-2 flex flex-wrap gap-1"
				role="group"
				aria-label="which stretch"
			>
				<button
					onclick={() => (stretch = 'whole')}
					aria-pressed={stretch === 'whole'}
					class={chip(stretch === 'whole')}
				>
					Whole road
				</button>
				{#if carry !== null}
					<button
						onclick={() => (stretch = 'carry')}
						aria-pressed={stretch === 'carry'}
						class={chip(stretch === 'carry')}
					>
						From km {formatKm(carry)}
					</button>
				{/if}
				<!-- A climb from km 0 is the whole road, as /ride says (#4235). -->
				{#if classed.some((c) => c.startM > 0)}
					<button
						onclick={() => (stretch = 'climb')}
						aria-pressed={stretch === 'climb'}
						class={chip(stretch === 'climb')}
					>
						One climb
					</button>
				{/if}
			</div>
			{#if stretch === 'climb' && classed.length > 1}
				<div
					class="mt-2 flex flex-wrap gap-1"
					role="group"
					aria-label="which climb"
				>
					{#each classed as c, i (c.startM)}
						<button
							onclick={() => (climbAt = i)}
							aria-pressed={climb === c}
							class={chip(climb === c)}
						>
							Climb {i + 1} · {c.cls}
						</button>
					{/each}
				</div>
			{/if}
			<p class="text-muted mt-2 text-[13px]">{said}</p>
		</div>{/if}

	<div class="order-first lg:order-none {onaction ? 'lg:max-xl:hidden' : ''}">
		{#if spectator && !chosen.anywhere}
			<button type="button" disabled class="btn btn-primary btn-lg w-full">
				{chosen.primary ?? chosen.label}
			</button>
			<p class="text-muted mt-2 text-[13px]">{spectatorRideLine}</p>
		{:else}
			<a href={chosen.href(fromM)} class="btn btn-primary btn-lg w-full">
				{chosen.primary ?? chosen.label}
			</a>
		{/if}
	</div>
	{#if crew && presence.crews.length > 0}
		<button
			onclick={() => (asking = true)}
			class="btn btn-secondary -mt-3 w-full max-lg:order-first {onaction
				? 'lg:max-xl:mt-0'
				: ''}"
		>
			<Users size={15} /> Ride it with a crew
		</button>
	{/if}
</div>

{#if asking && crew}
	<WithCrew name={crew} road={id} onclose={() => (asking = false)} />
{/if}
