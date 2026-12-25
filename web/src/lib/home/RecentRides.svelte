<script lang="ts">
	// Home's last three rides (#1333 split it out for size): each opens the
	// ride's own page (#1331), and the list links to the rest.
	import { contextMenu, MENU_HINT } from '#lib/context-menu.svelte.ts';
	import { formatDay, formatDuration, formatTime } from '#lib/format.ts';
	import { NO_RIDES_YET, rideTitle, type ServerRide } from '#lib/ride/list.ts';
	import { rideRowMenu } from '#lib/ride/row-menu.ts';

	let {
		rides,
		ondelete,
	}: {
		rides: ServerRide[];
		/** Home's list forgets the ride the menu deleted. */
		ondelete?: (ride: ServerRide) => void;
	} = $props();
	const recent = $derived(rides);
</script>

{#if recent.length === 0}
	<!-- Empty states teach (ux.md, #1862): the section used to vanish
	     whole, and a fresh account was never told the app keeps a ride log. -->
	<section>
		<h2 class="eyebrow">Recent rides</h2>
		<p class="text-muted mt-2 text-sm">
			{NO_RIDES_YET}
		</p>
	</section>
{:else}
	<section>
		<div class="flex items-baseline gap-3">
			<h2 class="eyebrow">Recent rides</h2>
			<a
				href="/history"
				class="btn-link link-standalone ml-auto text-xs pointer-coarse:-my-2.5 pointer-coarse:min-h-11"
			>
				All rides →
			</a>
		</div>
		<ul class="panel panel-flush divide-ink/5 mt-3 divide-y">
			<!-- The same ride carries Share and Delete on /history (#2171): the
			     row has a menu wherever it is drawn, and nothing lives only in
			     a menu — the list page keeps both as controls. -->
			{#each recent as ride (ride.id)}
				<li
					title={MENU_HINT}
					{@attach contextMenu(() => rideRowMenu(ride, ondelete))}
				>
					<a
						href="/history/{ride.id}"
						class="hover:bg-surface flex flex-wrap items-center gap-x-3 px-4 py-2.5 text-sm transition-colors sm:flex-nowrap"
					>
						<span class="text-muted shrink-0 text-xs sm:w-36">
							{formatDay(Date.parse(ride.startedAt), undefined, 'short')}, {formatTime(
								Date.parse(ride.startedAt),
							)}
						</span>
						<!-- On a phone the name has the line to itself: beside the day
						     and the numbers a dozen letters of it were left. -->
						<span
							class="font-display min-w-0 flex-1 truncate font-bold max-sm:-order-1 max-sm:basis-full"
						>
							{rideTitle(ride)}
						</span>
						<span class="text-muted ml-auto shrink-0 text-xs tabular-nums">
							{formatDuration(ride.seconds)} · {Math.round(
								ride.kj,
							).toLocaleString()} kJ
						</span>
					</a>
				</li>
			{/each}
		</ul>
	</section>
{/if}
