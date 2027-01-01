<script lang="ts">
	/**
	 * One training plan: what it is for, every week of it, and the two
	 * questions starting it asks, which Monday and which days.
	 */
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { account, unchosen } from '#lib/account.svelte.ts';
	import BackLink from '#lib/components/BackLink.svelte';
	import EffortMark from '#lib/components/EffortMark.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import WorkoutShape from '#lib/components/WorkoutShape.svelte';
	import { formatDuration } from '#lib/format.ts';
	import { fetchProgression, type Progression } from '#lib/progression.ts';
	import { toasts } from '#lib/toast.svelte.ts';
	import { flatten } from '#lib/workout/engine.ts';
	import { byId } from '#lib/workout/library.ts';
	import { dayStart, localDay, myPlan } from '#lib/workout/plan.svelte.ts';
	import {
		fitOf,
		layOut,
		planRide,
		RAMP_TEST,
		startMondays,
		trainingById,
		usualDays,
		weekHours,
		weekSums,
		type PlanRide,
	} from '#lib/workout/training.ts';
	import WorkoutDetail from '../../WorkoutDetail.svelte';
	import FitMark from '../FitMark.svelte';
	import PlanBars from '../PlanBars.svelte';

	const mine = myPlan();
	void mine.fresh();
	const now = new Date();
	const ftp = $derived(account.me?.ftpWatts || 265);
	const plan = $derived(trainingById(page.params.id ?? ''));
	const sums = $derived(plan ? weekSums(plan, ftp) : []);
	const perWeek = $derived(plan?.weeks[0].rides.length ?? 0);

	let progression = $state.raw<Progression | null>(null);
	void fetchProgression().then((r) => {
		if (r.ok) progression = r.data;
	});
	const fit = $derived(fitOf(sums, progression?.load));

	// The plan the rider is on, while it still runs.
	const current = $derived.by(() => {
		const following = mine.following;
		return following && following.endDay >= localDay(now) ? following : null;
	});

	// ── Starting it ───────────────────────────────────────────────────────────
	const mondays = startMondays(now);
	let monday = $state(mondays[0]);
	let picked = $state<number[] | null>(null);
	const days = $derived(picked ?? usualDays(perWeek));
	const WEEKDAYS = Array.from({ length: 7 }, (_, i) =>
		// 2024 began on a Monday.
		new Date(2024, 0, i + 1).toLocaleDateString(undefined, {
			weekday: 'short',
		}),
	);
	const toggle = (day: number) =>
		(picked = days.includes(day)
			? days.filter((d) => d !== day)
			: [...days, day].sort((a, b) => a - b));
	const shortDate = (at: Date) =>
		at.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
	const ends = $derived.by(() => {
		const end = new Date(monday);
		end.setDate(end.getDate() + (plan?.weeks.length ?? 0) * 7 - 1);
		return end;
	});
	const off = $derived(perWeek - days.length);
	let busy = $state(false);

	async function start() {
		if (!plan || off !== 0) return;
		busy = true;
		const err = await mine.follow(layOut(plan, monday, days, ftp));
		busy = false;
		if (err) return void toasts.push(err, { tone: 'error' });
		toasts.push(`${plan.name} starts Monday, ${shortDate(monday)}.`);
		await goto(`/workouts/plan?week=${localDay(monday)}`);
	}

	let opened = $state.raw<PlanRide | null>(null);
	const PHASE_WORDS = {
		base: 'Base',
		build: 'Build',
		peak: 'Peak',
		taper: 'Taper',
		recovery: 'Easy week',
	};
</script>

<svelte:head><title>{plan?.name ?? 'Plan'} · WattRoom</title></svelte:head>

<main class="page">
	<BackLink back={{ href: '/workouts/plan', label: 'Plan' }} />
	{#if !plan}
		<div class="mt-6">
			<EmptyState>
				There is no such training plan.
				{#snippet cta()}
					<a href="/workouts/plan" class="btn btn-secondary">See them all</a>
				{/snippet}
			</EmptyState>
		</div>
	{:else}
		<div class="mt-3 max-w-2xl">
			<h1 class="page-title">{plan.name}</h1>
			<p class="mt-2 text-lg leading-snug font-medium">{plan.goal}</p>
			<p class="text-muted mt-2 text-sm">{plan.about}</p>
		</div>

		<div
			class="mt-8 grid gap-x-10 gap-y-10 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start"
		>
			<aside
				class="panel p-5 lg:sticky lg:top-6 lg:order-last"
				data-testid="start-plan"
			>
				{#if current}
					<h2 class="section-title">
						{current.plan === plan.id
							? 'You are on this plan'
							: `You follow ${trainingById(current.plan)?.name ?? 'another plan'}`}
					</h2>
					<p class="text-muted mt-1 text-sm">
						Until {shortDate(dayStart(current.endDay))}.
						{current.plan === plan.id
							? ''
							: 'One plan at a time: stop it to start this one.'}
					</p>
					<a href="/workouts/plan" class="btn btn-secondary mt-4 w-full">
						Open your plan
					</a>
				{:else}
					<h2 class="section-title">Start it</h2>
					<fieldset class="mt-4">
						<legend class="text-muted text-[13px]">From Monday</legend>
						<div class="mt-2 grid grid-cols-2 gap-1.5">
							{#each mondays as at (+at)}
								<button
									type="button"
									onclick={() => (monday = at)}
									aria-pressed={+monday === +at}
									class="btn btn-secondary num px-2 {+monday === +at
										? 'ring-ink/35 bg-ink/14 ring-1'
										: 'text-muted hover:text-ink'}"
								>
									{shortDate(at)}
								</button>
							{/each}
						</div>
					</fieldset>
					<fieldset class="mt-5">
						<legend class="text-muted text-[13px]">
							{perWeek} days a week
						</legend>
						<div class="mt-2 grid grid-cols-7 gap-1">
							{#each WEEKDAYS as word, day (day)}
								<button
									type="button"
									onclick={() => toggle(day)}
									aria-pressed={days.includes(day)}
									class="btn min-w-0 px-0 text-[13px] {days.includes(day)
										? 'bg-ink text-paper'
										: 'bg-ink/6 text-muted hover:bg-ink/12 hover:text-ink'}"
								>
									{word}
								</button>
							{/each}
						</div>
						<p class="text-muted mt-2 min-h-5 text-[13px]" role="status">
							{#if off > 0}
								Pick {off} more.
							{:else if off < 0}
								{-off} too many.
							{:else}
								A day between rides is worth keeping.
							{/if}
						</p>
					</fieldset>
					<button
						onclick={() => void start()}
						disabled={busy || off !== 0 || !mine.loaded}
						class="btn btn-primary btn-lg mt-3 w-full"
					>
						Start the plan
					</button>
					<p class="text-muted num mt-3 text-center text-[13px]">
						Ends {shortDate(ends)}. Stop or move rides any time.
					</p>
				{/if}
				{#if account.me && unchosen(account.me.ftpSource) && plan.weeks[0].rides[0] !== RAMP_TEST.id}
					<p class="border-frame mt-4 border-t pt-4 text-[13px]">
						Your FTP is still a guess, and every target follows it.
						<a href="/ramp" class="btn-link">Ride a ramp test first</a>
					</p>
				{/if}
			</aside>

			<div class="min-w-0">
				<dl class="grid grid-cols-3 gap-4 sm:flex sm:gap-x-12">
					{#each [['Weeks', plan.weeks.length], ['Rides a week', perWeek], ['A week', weekHours(sums)]] as [label, value] (label)}
						<div class="flex flex-col-reverse gap-1">
							<dt class="text-muted text-[13px]">{label}</dt>
							<dd class="num text-2xl leading-none font-bold whitespace-nowrap">
								{value}
							</dd>
						</div>
					{/each}
				</dl>
				<div class="mt-6">
					<PlanBars {sums} numbered class="h-20" />
					<p class="text-muted num mt-2 text-[13px]">
						Load by week, {Math.max(...sums.map((s) => s.load))} at its most.
						{#if fit && progression?.load}
							You ride about {Math.round(progression.load.fitness * 7)} a week now.
						{/if}
					</p>
					<FitMark {fit} class="mt-1" />
				</div>

				<ol class="mt-10 space-y-8">
					{#each plan.weeks as { phase, rides }, w (w)}
						<li>
							<div class="flex flex-wrap items-baseline gap-x-3">
								<h2 class="text-base font-semibold">Week {w + 1}</h2>
								<p class="text-muted num text-[13px]">
									{PHASE_WORDS[phase]} · {formatDuration(sums[w].minutes * 60)} ·
									Load {sums[w].load}
								</p>
							</div>
							<ul
								class="max-sm:divide-frame mt-2 grid max-sm:divide-y sm:mt-3 sm:gap-3 {perWeek ===
								4
									? 'sm:grid-cols-2 xl:grid-cols-4'
									: 'sm:grid-cols-3'}"
							>
								{#each rides as id, i (i)}
									{@const ride = planRide(id, ftp)}
									{@const segments = flatten(ride.workout)}
									<li class="min-w-0">
										<button
											onclick={() => (opened = ride)}
											class="sm:panel sm:panel-flush sm:hover:bg-ink/5 flex h-full w-full min-w-0 text-left max-sm:items-center max-sm:gap-4 max-sm:py-2.5 sm:flex-col sm:justify-between sm:overflow-hidden"
										>
											<span class="min-w-0 max-sm:flex-1 sm:px-4 sm:pt-3">
												<span
													class="line-clamp-2 text-[15px] leading-5 font-semibold break-words"
												>
													{ride.name}
												</span>
												<span
													class="text-muted num mt-0.5 flex flex-wrap gap-x-2.5 text-[13px]"
												>
													{formatDuration(ride.minutes * 60)}
													{#if ride.effort}
														<EffortMark workout={ride.workout} {ftp} />
													{/if}
												</span>
											</span>
											<WorkoutShape
												{segments}
												{ftp}
												class="shrink-0 max-sm:order-first max-sm:h-10 max-sm:w-16 sm:mt-4 sm:h-12 sm:w-full"
											/>
										</button>
									</li>
								{/each}
							</ul>
						</li>
					{/each}
				</ol>
			</div>
		</div>
	{/if}
</main>

{#if opened}
	{@const entry = byId(opened.id)}
	<WorkoutDetail
		workout={opened.workout}
		{ftp}
		focus={entry?.focus ?? 'Finds your FTP'}
		summary={entry?.summary}
		items={[]}
		onclose={() => (opened = null)}
	>
		{#snippet ride()}
			<a
				href={opened?.id === RAMP_TEST.id ? '/ramp' : `/ride?w=${opened?.id}`}
				class="btn btn-secondary btn-lg"
			>
				Ride it now
			</a>
		{/snippet}
	</WorkoutDetail>
{/if}
