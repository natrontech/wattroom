<script lang="ts">
	// Who is in one voice channel, under its sidebar row (#438, #2702): one
	// line of names while folded, one rider per line with their status and
	// states while unfolded (#2745). Names are also what an admin drags to
	// move a rider (#2730), so arrivals and departures glide rather than jump.
	import RidingBars from '#lib/components/RidingBars.svelte';
	import { goto } from '$app/navigation';
	import { account } from '#lib/account.svelte.ts';
	import {
		contextMenu,
		MENU_HINT,
		type MenuEntry,
	} from '#lib/context-menu.svelte.ts';
	import type { LiveChannel, LiveOccupant } from '#lib/crews-live.ts';
	import { personMenu } from '#lib/person-menu.ts';
	import StatusMark from '#lib/status-line/StatusMark.svelte';
	import { AWAY_STATES } from '#lib/away.ts';
	import Headphones from '@lucide/svelte/icons/headphones';
	import LogOut from '@lucide/svelte/icons/log-out';
	import Video from '@lucide/svelte/icons/video';
	import { railPeople } from './rail-people';
	import type { VoiceMover } from './voice-mover.svelte';
	import { enter, exit, reorder } from '#lib/motion/transitions.ts';
	import { agoLong, agoShort } from '#lib/ago.ts';
	import { formatTime } from '#lib/format.ts';
	import { minuteClock } from '#lib/minute-clock.svelte.ts';

	let {
		channel,
		open,
		mover,
	}: { channel: LiveChannel; open: boolean; mover: VoiceMover } = $props();

	/** The person's own menu, and under it where an admin can move them. */
	function menuOf(o: LiveOccupant): MenuEntry[] {
		const moves = mover.menu(channel, o);
		return [
			...personMenu(o.id, goto, { you: o.id === account.me?.id }),
			...(moves.length ? ['separator' as const, ...moves] : []),
		];
	}

	const list = $derived(mover.occupants(channel));
	const people = $derived(railPeople(list.map((o) => o.name)));
	const inVoice = $derived(list.some((o) => o.voice));
	const Away = AWAY_STATES[''].icon;
	// Who was here and went, under who is (docs/spec/voice.md): the last three
	// of the day, and only while fewer than three are in. A busy channel's
	// list is long enough without them.
	const left = $derived(
		list.length < 3 ? (channel.left ?? []).slice(0, 3) : [],
	);
	const stay = (from: number | undefined, to: number) =>
		from ? `${formatTime(from)}–${formatTime(to)}` : `left ${formatTime(to)}`;
</script>

{#if open}
	<!-- Labelled only while it lists somebody: the last rider out glides away
	     in a list that is still here, and an empty one reads as nothing. -->
	<ul
		aria-label={list.length ? `Who is in ${channel.name}` : undefined}
		class={list.length && !left.length ? 'pb-1' : ''}
	>
		{#each list as o (o.id)}
			{@const grab = mover.grab(channel, o)}
			<li
				{...grab}
				title={MENU_HINT}
				{@attach contextMenu(() => menuOf(o))}
				in:enter={{ axis: 'y' }}
				out:exit={{ axis: 'y' }}
				animate:reorder
				class:landed={mover.landed(channel, o)}
				class:opacity-40={mover.dragging?.rider === o.id}
				class:opacity-60={mover.inFlight(o.id)}
				class="text-muted flex items-center gap-1.5 rounded px-2 py-0.5 pl-8 text-[13px] transition-opacity duration-(--dur-quick) motion-reduce:transition-none {grab.draggable
					? 'cursor-grab active:cursor-grabbing'
					: ''}"
			>
				<!-- Away is the glyph's to say; the name stays readable (#2888). -->
				<span class="min-w-0 shrink truncate {o.away ? 'text-muted-dim' : ''}">
					{o.name}
				</span>
				<span class="text-muted-dim min-w-0 flex-1 truncate">
					<StatusMark line={o.statusLine} size={11} text />
				</span>
				{#if o.away}<Away size={11} class="shrink-0" aria-label="away" />{/if}
				{#if o.riding}<RidingBars size={9} />{/if}
				{#if o.camera}<Video
						size={11}
						class="shrink-0"
						aria-label="camera on"
					/>{/if}
				{#if o.voice}<Headphones
						size={11}
						class="shrink-0"
						aria-label="in voice"
					/>{/if}
				{#if o.since}
					<span
						class="num text-muted-dim w-7 shrink-0 text-right text-xs"
						title="Joined {agoLong(
							o.since,
							minuteClock.now,
							true,
						)}, at {formatTime(o.since)}"
					>
						{agoShort(o.since, minuteClock.now)}
					</span>
				{/if}
			</li>
		{/each}
	</ul>
	{#if left.length}
		<ul aria-label="Who left {channel.name}" class="pb-1">
			{#each left as d (d.id)}
				{@const ago = agoShort(d.left, minuteClock.now)}
				<!-- Gone, so it must not read as present: a way-out glyph in the
				     gutter (the name stays aligned), smaller and dimmer. -->
				<li
					in:enter={{ axis: 'y' }}
					class="text-muted-dim flex items-center gap-1.5 px-2 py-0.5 pl-8 text-xs opacity-70"
					title="{d.name} was here {stay(d.joined, d.left)}"
				>
					<LogOut size={10} class="-ml-4 shrink-0" aria-hidden="true" />
					<span class="min-w-0 flex-1 truncate">{d.name}</span>
					{#if ago === 'now'}
						<span class="shrink-0 text-xs">just left</span>
					{:else}
						<span class="shrink-0 text-xs">left</span>
						<span class="num w-7 shrink-0 text-right text-xs">
							{ago}
						</span>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
{:else}
	<!-- Who is in there, without going in (#438): one line of names, each
	     with its status emoji (ADR-0060) — the emoji's title holds the words,
	     the line's the whole list. Drawn even while empty, so the last name
	     out can still glide away. -->
	<p
		class="text-muted-dim flex items-center gap-1 truncate px-2 pl-8 text-xs {list.length
			? 'pb-1'
			: ''}"
	>
		{#if inVoice}<Headphones size={9} class="shrink-0" />{/if}
		<!-- On a ride the names wrap, a name a line, rather than each cut to
		     a few letters of 24 px. -->
		<span class="flex min-w-0 items-center truncate" title={people.label}>
			{#each list.slice(0, people.shown.length) as o, i (o.id)}
				<span
					in:enter={{ axis: 'x' }}
					out:exit={{ axis: 'x' }}
					animate:reorder
					class:landed={mover.landed(channel, o)}
					class:opacity-40={mover.dragging?.rider === o.id}
					class:opacity-60={mover.inFlight(o.id)}
					class="flex min-w-0 items-center rounded transition-opacity duration-(--dur-quick) motion-reduce:transition-none"
				>
					<span
						{...mover.grab(channel, o)}
						{@attach contextMenu(() => menuOf(o))}
						class="truncate"
					>
						{o.name}
					</span>
					<StatusMark line={o.statusLine} size={9} />
					<!-- The comma trails its own name, so a wrapped line never opens with one. -->
					{#if i < people.shown.length - 1}<span class="shrink-0">
							,&nbsp;
						</span>{:else if people.more > 0}<span class="shrink-0">
							,
						</span>{/if}
				</span>
			{/each}
			{#if people.more > 0}<span class="shrink-0">
					&nbsp;+{people.more}
				</span>{/if}
		</span>
	</p>
{/if}

<style>
	/* Where a dropped name came down: chrome, so neon, and a wash that fades
	   rather than a glow (ADR-0005 — only live data glows). */
	.landed {
		animation: landed 1.4s ease-out;
	}
	@keyframes landed {
		from {
			background-color: color-mix(in srgb, var(--color-neon) 28%, transparent);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.landed {
			animation: none;
		}
	}
</style>
