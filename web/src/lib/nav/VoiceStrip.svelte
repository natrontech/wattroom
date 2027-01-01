<script lang="ts">
	// Discord's voice-connected panel (#446): you are in a voice channel but
	// looking at something else — Training, Home, a message — and the people
	// with you stay bottom-left, above you. The channel's own pages already
	// show everyone — the Lounge's tiles, and on Training and the session's
	// page the crew strip and the people column — so the strip stays off all
	// of them (#2852); everywhere else this is the only place their faces
	// appear.
	import { SvelteMap } from 'svelte/reactivity';
	import { goto } from '$app/navigation';
	import { contextMenu, MENU_HINT } from '#lib/context-menu.svelte.ts';
	import { personMenu } from '#lib/person-menu.ts';
	import Avatar from '#lib/components/Avatar.svelte';
	import RidingBars from '#lib/components/RidingBars.svelte';
	import { account } from '#lib/account.svelte.ts';
	import { people } from '#lib/people.svelte.ts';
	import { presence } from '#lib/presence.svelte.ts';
	import { fetchCrew, learnCrewFaces } from '#lib/crew.ts';
	import { hoverCard } from '#lib/rider-card/rider-card.svelte.ts';
	import StatusMark from '#lib/status-line/StatusMark.svelte';
	import { channelConnection } from '#lib/channel/connection.svelte.ts';
	import {
		AWAY_MARK,
		MARK_SURFACE,
		MUTED_MARK,
		tileFrame,
		VOICE_DOT,
	} from '#lib/channel/presence-marks.ts';
	import { STRIP_MAX, orderBySpoke } from './voice-strip';
	import MicOff from '@lucide/svelte/icons/mic-off';
	import VolumeX from '@lucide/svelte/icons/volume-x';
	import { mixer } from '#lib/sound/mixer.svelte.ts';

	let { pathname }: { pathname: string } = $props();

	const conn = $derived(channelConnection.call);
	const onPlace = $derived(channelConnection.onPlacePath(pathname));
	// The heading names the place it means (#1017). "with you" alone was the
	// clearest job in the sidebar with the weakest label: three sections list
	// people, and this is the only one that means "right now, where you are
	// standing".
	const placeName = $derived(conn?.address.name ?? '');
	const others = $derived(
		(conn?.live.tick?.roster ?? []).filter((r) => r.id !== account.me?.id),
	);

	// The roster carries names and never a status line (ADR-0060); the crew's
	// people do. Only the channel's own pages read them, and the strip is up
	// exactly when you are off those pages — so it reads them itself while it
	// shows, and again on every lobby ping, which is how a changed status
	// arrives (#2732).
	// A boolean, so the effect wakes when the strip comes or goes — not on
	// every tick, which hands `others` a new array each second.
	const showing = $derived(!!conn && !onPlace && others.length > 0);
	$effect(() => {
		const crew = conn?.address.crew;
		void presence.version;
		if (!crew || !showing) return;
		void fetchCrew(crew).then((res) => {
			if (res.ok) learnCrewFaces(res.data.people);
		});
	});

	// Who spoke last, first. Stamped on the rising edge only, so someone who
	// has been talking for a minute does not keep leapfrogging the person who
	// just answered them. The map is written here and read by the derived
	// below — never both in one effect.
	const lastSpoke = new SvelteMap<string, number>();
	let wasSpeaking: Record<string, boolean> = {};
	$effect(() => {
		const speaking = conn?.av.speaking ?? {};
		const now = performance.now();
		for (const [id, on] of Object.entries(speaking))
			if (on && !wasSpeaking[id]) lastSpoke.set(id, now);
		// A snapshot, not the store's proxy — the next run compares, it does
		// not subscribe to an object the store has already replaced.
		wasSpeaking = { ...speaking };
	});
	const ordered = $derived(orderBySpoke(others, lastSpoke));
	const shown = $derived(ordered.slice(0, STRIP_MAX));
	const more = $derived(ordered.length - shown.length);
</script>

{#if conn && !onPlace && others.length > 0}
	{@const av = conn.av}
	<div class="border-frame border-t px-3 pt-2.5 pb-1.5">
		<div
			class="text-muted flex min-w-0 items-center gap-1.5 pb-1.5 text-[13px]"
		>
			<!-- The people column's words for standing in a channel (#2854), and
			     its count: everyone there, you included. -->
			<span class="text-ink min-w-0 truncate" title={placeName}>
				{placeName}
			</span>
			<span class="num ml-auto shrink-0">
				{others.length + 1}
			</span>
		</div>
		<!-- One tile a row on a ride: a name at 24 px needs the column's width. -->
		<div class="grid grid-cols-2 gap-1.5">
			{#each shown as rider (rider.id)}
				{@const video = av.videoOf[rider.id]}
				<!-- The voice channel's word, not this strip's reading of the current
				     sample (#1016): a coast holds the mark here too. -->
				{@const riding = !!rider.riding}
				<!-- A tile is the way back to the Lounge — and at the sidebar's
				     width it is already a thumb-sized target (ux.md). The marks
				     are the Lounge tile's own (presence-marks.ts, #505): one way
				     to say speaking, in voice, muted and riding, at half the
				     size. -->
				<!-- The click stays the Lounge: mid-ride, away from it, that is
				     what a tile is for. The rider behind the tile is the menu's
				     job (#702) — a shortcut, never the only way, because the
				     people column offers the same page on click. -->
				<a
					href={conn.address.home}
					{@attach hoverCard(() => rider.id)}
					title="{rider.name} · back to {conn.address.name} · {MENU_HINT}"
					{@attach contextMenu(() => personMenu(rider.id, goto))}
					class="bg-surface-raised relative block aspect-[16/10] overflow-hidden rounded {tileFrame(
						!!av.speaking[rider.id],
						!!rider.away,
					)}"
				>
					{#if video}
						{#key video}
							<div
								class="absolute inset-0"
								{@attach (node) => av.attach(rider.id, node)}
							></div>
						{/key}
					{:else}
						<!-- The tick's roster carries no face (channel/types.ts) — the strip asks
						     the face cache the same way the chat log does. -->
						{@const face = people.face(rider.id)}
						<div class="absolute inset-0 grid place-items-center pb-3">
							<Avatar
								name={rider.name}
								avatarUrl={face?.avatarUrl}
								xp={rider.totalXp}
								size={28}
							/>
						</div>
					{/if}
					<span
						class="{MARK_SURFACE} absolute inset-x-0 bottom-0 flex items-center gap-1 px-1.5 py-0.5 text-xs"
					>
						<span class="truncate">{rider.name}</span>
						<StatusMark line={people.face(rider.id)?.statusLine} size={10} />
						{#if av.voice[rider.id] && mixer.riderGain(rider.id) === 0}
							<VolumeX
								size={10}
								class={MUTED_MARK}
								aria-label="muted for you"
							/>
						{/if}
						{#if av.voice[rider.id] === 'muted'}
							<MicOff size={10} class={MUTED_MARK} />
						{:else if av.voice[rider.id] === 'live'}
							<span
								class="{VOICE_DOT} ml-auto"
								title="in voice"
								aria-label="in voice"
							></span>
						{/if}
					</span>
					{#if riding}
						<!-- Riding is motion, never a dot (ADR-0020). -->
						<span
							class="{MARK_SURFACE} absolute top-1 right-1 rounded-full px-1 py-0.5"
						>
							<RidingBars size={8} />
						</span>
					{/if}
					{#if rider.away}
						<span class="{AWAY_MARK} absolute top-1 right-1">Away</span>
					{/if}
				</a>
			{/each}
		</div>
		{#if more > 0}
			<p class="text-muted pt-1 text-xs">+{more} more</p>
		{/if}
	</div>
{/if}
