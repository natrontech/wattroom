<script lang="ts">
	import { awayState } from '#lib/away.ts';
	import {
		METAL_BG,
		levelFromXp,
		levelProgress,
		metalOf,
		titleOf,
	} from '#lib/level.ts';
	import RidingBars from '#lib/components/RidingBars.svelte';
	import type { PresenceStatus } from '#lib/status.ts';

	// One avatar everywhere (#253): the picture → initial. The initial sits
	// on a quiet disc — chrome, not data (ADR-0005). With xp set, a progress ring
	// wraps the disc and a level chip sits on the rim, both in the level's metal;
	// chips need ~28px to stay legible, below that the ring alone carries the
	// level, so a face that should say it is never drawn smaller.
	//
	// And with `status` set, where they are (#807). The badge lives HERE and
	// not at the call site, which is the whole point: four surfaces had each
	// drawn their own dot in their own corner, and every other surface had
	// none. Bottom-left, because bottom-right is the level chip's.
	let {
		name,
		avatarUrl = null,
		xp = null,
		status = null,
		awayReason = '',
		size = 40,
		ring = 'var(--color-surface)',
	}: {
		name: string;
		avatarUrl?: string | null;
		xp?: number | null;
		/** Where they are ($lib/status.ts); null draws no badge at all. */
		status?: PresenceStatus | null;
		/**
		 * Which away, from the voice channel's tick ($lib/away). Its surfaces
		 * pass it; the presence rail and everywhere outside a voice channel
		 * leave it unset and get the plain cup, which is the whole of what
		 * they showed before.
		 */
		awayReason?: string;
		size?: number;
		/** What the badge punches its hole in — the surface behind the face. */
		ring?: string;
	} = $props();

	// The glyph the away mark wears. One lookup, so the tile, the menu item
	// and the timeline line cannot drift apart.
	const away = $derived(awayState(awayReason));

	// A picture that will not load falls back to the initial rather than to an
	// empty disc (AGENTS.md: a defined fallback, never a broken
	// <img>). Held as the URL that failed, not as a boolean, so a new address
	// — a fresh upload, or the copy #2078 makes of a provider's picture —
	// gets its own try without an effect to reset anything.
	let failed = $state<string | null>(null);
	const picture = $derived(
		avatarUrl && avatarUrl !== failed ? avatarUrl : null,
	);

	const level = $derived(xp == null ? null : levelFromXp(xp));
	const metal = $derived(metalOf(level ?? 0));
	const stroke = $derived(Math.max(2, Math.round(size / 20)));
	const radius = $derived((size - stroke) / 2);
	const circumference = $derived(2 * Math.PI * radius);
	const dash = $derived(circumference * (xp == null ? 0 : levelProgress(xp)));
	const inset = $derived(xp == null ? 0 : stroke + 2);
	// Floored so the digit is 10 px, not the 7 px a 14 px chip gave (#2859).
	const chip = $derived(Math.max(16, Math.round(size * 0.26)));
	const showChip = $derived(level !== null && size >= 28);
	// A dot is a dot; a mark that holds a glyph needs space around it.
	const mark = $derived(Math.max(10, Math.round(size * 0.34)));
	const dot = $derived(Math.max(7, Math.round(size * 0.26)));
	const STATUS_WORD: Record<PresenceStatus, string> = {
		riding: 'riding now',
		online: 'online',
		away: 'away',
		offline: 'offline',
	};
	const label = $derived(
		[
			name,
			level === null ? '' : `level ${level} · ${titleOf(level)}`,
			status ? STATUS_WORD[status] : '',
		]
			.filter(Boolean)
			.join(' · '),
	);
	// An offline initial dims to muted-dim rather than fading (#2888): at
	// opacity-50 the letter was 2.2:1. A picture still fades — it is no text.
	const disc = $derived(
		`background:var(--color-surface-raised);` +
			`border:1px solid color-mix(in oklab, var(--color-muted) 30%, transparent);` +
			`color:var(--color-${status === 'offline' ? 'muted-dim' : 'muted'})`,
	);
</script>

<span
	data-avatar
	class="relative inline-block shrink-0 align-middle"
	style="width:{size}px;height:{size}px"
	title={label}
>
	<!-- A reader hears the name and the state; a title on a span is not reliably read (#1966). -->
	<span class="sr-only">{label}</span>
	<span
		class="absolute flex items-center justify-center overflow-hidden rounded-full {status ===
			'offline' && picture
			? 'opacity-50'
			: ''}"
		style="inset:{inset}px;{picture ? '' : disc}"
	>
		{#if picture}
			<img
				src={picture}
				alt={name}
				referrerpolicy="no-referrer"
				onerror={() => (failed = picture)}
				class="h-full w-full object-cover"
			/>
		{:else}
			<span
				class="cap-box font-semibold select-none"
				style="font-size:{Math.round(size * 0.38)}px"
			>
				{name.charAt(0).toUpperCase()}
			</span>
		{/if}
	</span>
	{#if xp != null}
		<svg
			viewBox="0 0 {size} {size}"
			class="absolute inset-0 -rotate-90"
			aria-hidden="true"
		>
			<circle
				cx={size / 2}
				cy={size / 2}
				r={radius}
				fill="none"
				stroke="color-mix(in oklab, var(--color-muted) 22%, transparent)"
				stroke-width={stroke}
			/>
			{#if dash > 0}
				<circle
					cx={size / 2}
					cy={size / 2}
					r={radius}
					fill="none"
					stroke="var(--color-{metal})"
					stroke-width={stroke}
					stroke-linecap="round"
					stroke-dasharray="{dash} {circumference}"
				/>
			{/if}
		</svg>
	{/if}
	{#if showChip}
		<span
			class="font-display absolute -right-0.5 -bottom-0.5 flex items-center justify-center rounded-full font-bold tabular-nums {METAL_BG[
				metal
			]}"
			style="border:2px solid var(--color-surface);min-width:{chip}px;height:{chip}px;font-size:{Math.max(
				10,
				Math.round(chip * 0.52),
			)}px;padding:0 3px"
		>
			<span class="cap-box">{level}</span>
		</span>
	{/if}
	{#if status === 'riding' || status === 'away'}
		<!-- Riding is motion, never a dot (ADR-0020); away is the Lounge button's
		     own glyph, quiet chrome like every other mark — and the glyph says
		     WHICH away, so a voice channel can tell a shower from a snack without
		     reading the timeline. -->
		<span
			class="absolute -bottom-0.5 -left-0.5 grid place-items-center rounded-full"
			style="width:{mark}px;height:{mark}px;background:{ring};outline:2px solid {ring}"
			role="img"
			aria-label={status === 'away' ? away.label : STATUS_WORD[status]}
		>
			{#if status === 'riding'}
				<RidingBars size={Math.round(mark * 0.6)} />
			{:else}
				<away.icon size={Math.round(mark * 0.7)} class="text-muted" />
			{/if}
		</span>
	{:else if status}
		<span
			class="absolute -bottom-0.5 -left-0.5 rounded-full"
			style="width:{dot}px;height:{dot}px;outline:2px solid {ring};background:{status ===
			'online'
				? 'var(--color-z4)'
				: 'color-mix(in oklab, var(--color-muted) 45%, transparent)'}"
			role="img"
			aria-label={STATUS_WORD[status]}
		></span>
	{/if}
</span>
