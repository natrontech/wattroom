<script lang="ts">
	// Home's This week (#3689, ADR-0020): every planned session in every crew
	// you are in, what is riding now first, then in the order they are ridden.
	// That cross-crew list is the whole reason /sessions folded in here, one
	// row per session, never one per channel (#1693). Beside them, the rides
	// of your own plan (#4615) from tomorrow on: today's leads the page.
	//
	// No RSVP here, on purpose (decided 2026-09-17). Saying you are in, and
	// who is, belong with the planning on the crew's Schedule; a row carries
	// only the count.
	import { account } from '#lib/account.svelte.ts';
	import { api } from '#lib/api.ts';
	import { presence } from '#lib/presence.svelte.ts';
	import { pingFollower } from '#lib/stale.ts';
	import { crewLive } from '#lib/nav/crew-live.svelte.ts';
	import NotifyOffer from '#lib/components/NotifyOffer.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { myPlan } from '#lib/workout/plan.svelte.ts';
	import { weekList, type Planned, type WeekEntry } from './week-list';

	let {
		planCrew,
	}: {
		/** The crew this rider plans in first, for the empty state's CTA and
		 *  the calendar link — absent in no crew, where a feed is of nothing. */
		planCrew?: string;
	} = $props();

	const plan = myPlan();
	let sessions = $state<Planned[] | null>(null);
	let sessionsError = $state<string | null>(null);
	// Two reads, one line: with one of them failed, the other's rows still show.
	const error = $derived(sessionsError ?? plan.error);
	const waiting = $derived(
		(sessions === null && !sessionsError) || !plan.loaded,
	);
	// What lies past the week is one press away, the way the list used to
	// hold the rest past its first eight.
	let all = $state(false);

	async function load() {
		const res = await api<{ sessions: Planned[] }>('/api/schedule');
		if (!res.ok) {
			// A failed read is not an empty calendar (errors.md): whatever list
			// this had stays on screen, and the line says what happened.
			sessionsError = res.error.message;
			return;
		}
		sessionsError = null;
		sessions = res.data.sessions;
	}

	function retry() {
		if (sessionsError) void load();
		if (plan.error) void plan.retry();
	}

	const pinged = pingFollower();
	$effect(() => {
		if (!account.me) return;
		// The lobby ping (#570): planning, moving and cancelling each ping
		// every socket, and those three are exactly what this list shows.
		if (pinged(presence.version)) void load();
	});

	// The clock is read again with every read the list is drawn from: a plan
	// dims, and a session's start is placed, as of the newest one.
	const now = $derived.by(() => {
		void sessions;
		void crewLive.crews;
		void plan.rides;
		return Date.now();
	});
	const lists = $derived(
		weekList(sessions ?? [], crewLive.crews, now, plan.rides),
	);
	const entries = $derived(all ? [...lists.week, ...lists.later] : lists.week);
	// Nothing this week: the first plan after it (TARGETS home 8).
	const next = $derived(lists.week.length === 0 ? lists.later.slice(0, 1) : []);
	// This week leaves today's own rides to the card above, so with one there
	// "nothing" would contradict it.
	const nothing = $derived(plan.rides.length > 0 ? 'Nothing else' : 'Nothing');
</script>

{#snippet rows(list: WeekEntry[])}
	<ul class="divide-frame mt-1 divide-y">
		{#each list as entry (entry.key)}
			<li data-testid="week-row">
				<!-- The whole row is the link (TARGETS home 7): a plan opens its
				     own row on its crew's Schedule (#2608), a session riding now
				     its own page. -->
				<a
					href={entry.href}
					class="hover:bg-ink/5 flex min-h-16 items-center gap-4 py-2.5 transition-colors {entry.past
						? 'text-muted'
						: ''}"
				>
					<span class="w-16 shrink-0">
						<span class="font-display block text-[15px] font-bold">
							{entry.day}
						</span>
						<span class="text-muted num block text-xs">
							{entry.time ? `${entry.time} ${entry.period ?? ''}` : 'any time'}
						</span>
					</span>
					<span class="min-w-0 flex-1">
						<span class="font-display block truncate text-[15px] font-bold">
							{entry.title}
						</span>
						<span class="text-muted block truncate text-xs">
							{entry.meta}
						</span>
					</span>
					{#if entry.live}
						<span class="flex shrink-0 items-center gap-1.5 text-xs">
							<span class="bg-ok size-1.5 rounded-full"></span>
							{entry.count ?? 'Riding now'}
						</span>
					{:else if entry.count}
						<span class="text-muted num shrink-0 text-xs">{entry.count}</span>
					{/if}
				</a>
			</li>
		{/each}
	</ul>
{/snippet}

<section id="sessions" data-testid="home-week">
	<h2 class="section-title">This week</h2>

	{#if error}
		<p class="text-muted mt-3 text-sm">
			{error}
			<button onclick={retry} class="btn-link ml-1">Retry</button>
		</p>
	{/if}

	{#if waiting}
		<div class="divide-frame mt-1 divide-y">
			{#each { length: 2 } as _, i (i)}
				<div class="py-3.5">
					<Skeleton class="h-4 w-44" />
					<Skeleton class="mt-1.5 h-3 w-32" />
				</div>
			{/each}
		</div>
	{:else if entries.length}
		{@render rows(entries)}
		{#if lists.later.length > 0 && lists.week.length > 0}
			<button onclick={() => (all = !all)} class="btn-link mt-2 text-xs">
				{all
					? 'Show this week only'
					: `Show ${lists.later.length} later session${lists.later.length === 1 ? '' : 's'}`}
			</button>
		{/if}
		<!-- Notifications, offered where they would matter (#1485): the rider
		     can see a session is coming, so this is the moment to say the app
		     can tell them when it starts. Once, and only where the button can
		     succeed — NotifyOffer decides. Your own plan starts nothing. -->
		{#if sessions?.length || lists.week.some((entry) => entry.live)}
			<NotifyOffer />
		{/if}
	{:else if next.length}
		<p class="text-muted mt-3 text-sm">{nothing} planned this week. Next up:</p>
		{@render rows(next)}
		<NotifyOffer />
	{:else if !error}
		<p class="text-muted mt-3 text-sm">
			{nothing} on the calendar.
			<!-- The CTAs that create the first one (ux.md), not a word in italics
			     (#1911): a ride of your own needs no crew. -->
			<a href="/workouts/plan" class="btn-link">Plan a ride for yourself</a>,
			{#if planCrew}
				or <a href="/crew/{planCrew}/schedule?plan" class="btn-link">
					one with your crew
				</a>, which shows up in everyone's calendar.
			{:else}
				or start or join a crew and plan one together on its <em>Schedule</em>.
			{/if}
		</p>
	{/if}
</section>
