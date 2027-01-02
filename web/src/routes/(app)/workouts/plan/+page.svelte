<script lang="ts">
	/**
	 * Your plan (#4706): the training plan you follow and how far you are, the
	 * calendar week you planned for yourself, and the plans there are to follow.
	 */
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import ListChecks from '@lucide/svelte/icons/list-checks';
	import Plus from '@lucide/svelte/icons/plus';
	import Square from '@lucide/svelte/icons/square';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { account } from '#lib/account.svelte.ts';
	import { api } from '#lib/api.ts';
	import Banner from '#lib/components/Banner.svelte';
	import MoreButton from '#lib/components/MoreButton.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import Stat from '#lib/components/Stat.svelte';
	import { confirm } from '#lib/confirm.svelte.ts';
	import { formatDuration } from '#lib/format.ts';
	import { todayRows } from '#lib/home/today.ts';
	import { fetchProgression, type Progression } from '#lib/progression.ts';
	import type { ServerRide } from '#lib/ride/list.ts';
	import { toasts } from '#lib/toast.svelte.ts';
	import EasierToday from '#lib/workout/EasierToday.svelte';
	import { customWorkouts } from '#lib/workout/custom.svelte.ts';
	import { effortOf } from '#lib/workout/effort.ts';
	import { library } from '#lib/workout/library.ts';
	import {
		dayStart,
		localDay,
		mondayOf,
		myPlan,
		PLAN_AHEAD_DAYS,
		weekFrom,
		type PlannedRide,
	} from '#lib/workout/plan.svelte.ts';
	import { plannedWorkout } from '#lib/workout/planned.ts';
	import { suggestWorkouts } from '#lib/workout/suggest.ts';
	import {
		fitOf,
		planRide,
		progressOf,
		trainingById,
		trainingPlans,
		weekHours,
		weekSums,
	} from '#lib/workout/training.ts';
	import PlannedRow from '../PlannedRow.svelte';
	import FitMark from './FitMark.svelte';
	import PlanBars from './PlanBars.svelte';

	const plan = myPlan();
	void plan.fresh();
	const shelf = customWorkouts();
	const now = new Date();
	const today = localDay(now);
	const ftp = $derived(account.me?.ftpWatts || 265);

	let progression = $state.raw<Progression | null>(null);
	void fetchProgression().then((r) => {
		if (r.ok) progression = r.data;
	});
	// What is ridden, to check the plan off. Unread, nothing reads as missed
	// or done: the rows wait.
	// shortcut: the newest 100 rides; page further when a plan can hold more.
	let rides = $state.raw<ServerRide[] | null>(null);
	let ridesError = $state<string | null>(null);
	async function loadRides() {
		const res = await api<{ rides: ServerRide[] }>('/api/rides');
		if (res.ok) rides = res.data.rides;
		ridesError = res.ok ? null : res.error.message;
	}
	void loadRides();

	// ── The plan being followed ───────────────────────────────────────────────
	const following = $derived(plan.following);
	const followed = $derived(following && trainingById(following.plan));
	// The plan's own list starts this Monday; the weeks before it are read once.
	let past = $state.raw<PlannedRide[]>([]);
	const thisMonday = localDay(mondayOf(now));
	async function loadPast() {
		const from = following?.startDay;
		if (!from || from >= thisMonday) {
			past = [];
			return;
		}
		const to = new Date(dayStart(thisMonday));
		to.setDate(to.getDate() - 1);
		const res = await api<{ plans: PlannedRide[] }>(
			`/api/plan?from=${from}&to=${localDay(to)}`,
		);
		if (res.ok) past = res.data.plans;
		else toasts.push(res.error.message, { tone: 'error' });
	}
	$effect(() => {
		void following?.id;
		void loadPast();
	});
	const all = $derived([...past, ...plan.all]);
	const progress = $derived(
		following && followed
			? progressOf(following, all, rides ?? [], ftp, now)
			: null,
	);
	const sums = $derived(followed ? weekSums(followed, ftp) : []);
	const over = $derived(!!progress && progress.week > sums.length);
	// Over for two weeks, it has been said long enough.
	const shownPlan = $derived.by(() => {
		if (!following || !followed) return null;
		const end = dayStart(following.endDay);
		end.setDate(end.getDate() + 14);
		return now <= end ? followed : null;
	});
	const ftpNow = $derived(account.me?.ftpWatts ?? 0);

	async function stop() {
		if (!following || !followed || !progress) return;
		// Read now: it is null once the plan is gone.
		const { name } = followed;
		const left = all.filter(
			(r) => r.trainingId === following.id && r.day >= today,
		).length;
		const sure = await confirm({
			title: `Stop ${name}?`,
			body: `${left === 1 ? 'The ride' : `The ${left} rides`} still ahead ${left === 1 ? 'leaves' : 'leave'} your plan. What you rode stays.`,
			action: 'Stop the plan',
		});
		if (!sure) return;
		const err = await plan.stop(following.id);
		toasts.push(err ?? `Stopped ${name}.`, {
			tone: err ? 'error' : undefined,
		});
	}

	// ── The week on the page ──────────────────────────────────────────────────
	const asked = page.url.searchParams.get('week');
	let monday = $state(
		asked && /^\d{4}-\d{2}-\d{2}$/.test(asked)
			? localDay(mondayOf(dayStart(asked)))
			: thisMonday,
	);
	const lastMonday = localDay(
		mondayOf(dayStart(weekFrom(now, PLAN_AHEAD_DAYS).at(-1)!)),
	);
	const firstMonday = $derived(
		following && shownPlan && following.startDay < thisMonday
			? following.startDay
			: thisMonday,
	);
	function turn(weeks: number) {
		const to = dayStart(monday);
		to.setDate(to.getDate() + weeks * 7);
		monday = localDay(to);
	}
	const days = $derived(weekFrom(dayStart(monday)));
	// A free day that is over has nothing left to say.
	const rows = $derived(
		days
			.map((day) => ({ day, rides: todayRows(all, rides ?? [], day) }))
			.filter((row) => row.day >= today || row.rides.length > 0),
	);
	const weekRides = $derived(rows.flatMap((r) => r.rides.map((x) => x.plan)));
	const shortDate = (day: string) =>
		dayStart(day).toLocaleDateString(undefined, {
			day: 'numeric',
			month: 'short',
		});
	const weekName = $derived.by(() => {
		if (monday === thisMonday) return 'This week';
		const next = dayStart(thisMonday);
		next.setDate(next.getDate() + 7);
		return monday === localDay(next)
			? 'Next week'
			: `Week of ${shortDate(monday)}`;
	});
	/** The plan's week on the page, from 1; 0 outside it. */
	const planWeek = $derived.by(() => {
		if (!following || !shownPlan) return 0;
		const week =
			Math.round(
				(+dayStart(monday) - +dayStart(following.startDay)) / 86_400_000 / 7,
			) + 1;
		return week >= 1 && week <= sums.length ? week : 0;
	});
	function showWeek(week: number) {
		if (!following) return;
		const to = dayStart(following.startDay);
		to.setDate(to.getDate() + (week - 1) * 7);
		monday = localDay(to);
	}
	const weekMeta = $derived(
		[
			planWeek &&
				`Week ${planWeek}, ${sums[planWeek - 1].phase === 'recovery' ? 'easy' : sums[planWeek - 1].phase}`,
			weekRides.length > 0 &&
				`${weekRides.length} ${weekRides.length === 1 ? 'ride' : 'rides'}`,
			weekRides.some((r) => r.minutes) &&
				formatDuration(
					weekRides.reduce((sum, r) => sum + (r.minutes ?? 0), 0) * 60,
				),
		]
			.filter(Boolean)
			.join(' · '),
	);
	const dayName = (day: string) =>
		day === today
			? 'Today'
			: dayStart(day).toLocaleDateString(undefined, {
					weekday: 'short',
					day: 'numeric',
				});

	// A free day with no plan to follow: what today's form suggests. Inside a
	// plan a free day is meant to be one.
	const suggested = $derived(
		progression && !(shownPlan && !over)
			? suggestWorkouts(
					library,
					progression.load?.suggestion,
					progression.rides,
					ftp,
					1,
					now,
				)[0]
			: undefined,
	);

	// Of what is still to ride today, the one to ask about.
	const hardest = $derived(
		todayRows(all, rides ?? [], today)
			.filter((row) => !row.ridden)
			.flatMap(({ plan: ride }) => {
				const { workout } = plannedWorkout(ride, shelf, ftp);
				return workout ? [{ ride, workout }] : [];
			})
			.sort(
				(a, b) =>
					(effortOf(b.workout, ftp) ?? 0) - (effortOf(a.workout, ftp) ?? 0),
			)[0],
	);

	async function addToday(id: string) {
		const { name, minutes } = planRide(id, ftp);
		const err = await plan.plan({ libraryId: id, name, minutes }, today);
		if (err) toasts.push(err, { tone: 'error' });
	}

	// ── The plans there are ───────────────────────────────────────────────────
	const ORDER = { fits: 0, more: 1, less: 2 };
	const catalogue = $derived(
		trainingPlans
			.map((p) => {
				const sums = weekSums(p, ftp);
				return { plan: p, sums, fit: fitOf(sums, progression?.load) };
			})
			.sort((a, b) => ORDER[a.fit ?? 'more'] - ORDER[b.fit ?? 'more']),
	);
</script>

<svelte:head><title>Plan · WattRoom</title></svelte:head>

<main class="page">
	<div class="page-header">
		<div>
			<h1 class="page-title">Plan</h1>
			<p class="page-sub">Only you see it.</p>
		</div>
		<a href="/workouts?day={today}" class="btn btn-secondary">
			<Plus size={16} /> Plan a ride
		</a>
	</div>

	{#if plan.error ?? ridesError}
		<div class="mt-6">
			<Banner tone="error">
				{plan.error ?? ridesError}
				{#snippet action()}
					<button
						onclick={() => {
							if (plan.error) void plan.retry();
							if (ridesError) void loadRides();
						}}
						class="btn-link text-xs"
					>
						Retry
					</button>
				{/snippet}
			</Banner>
		</div>
	{/if}

	{#if shownPlan && following && progress}
		<section class="lead-card mt-6" data-testid="training-plan">
			<div class="px-4 pt-5 sm:px-6 sm:pt-6">
				<div class="flex items-start gap-3">
					<div class="min-w-0 flex-1">
						<p class="text-muted num text-sm">
							{#if over}
								Finished {shortDate(following.endDay)}
							{:else if progress.week === 0}
								Starts Monday, {shortDate(following.startDay)}
							{:else}
								Week {progress.week} of {sums.length}
							{/if}
						</p>
						<h2 class="lead-title sm:text-4xl">{shownPlan.name}</h2>
						<p class="text-muted mt-2 text-sm">{shownPlan.goal}</p>
					</div>
					<MoreButton
						label="More for {shownPlan.name}"
						items={() => [
							{
								label: 'See the whole plan',
								icon: ListChecks,
								onSelect: () => void goto(`/workouts/plan/${shownPlan.id}`),
							},
							...(over
								? []
								: [
										{
											label: 'Stop the plan',
											icon: Square,
											danger: true,
											onSelect: () => void stop(),
										},
									]),
						]}
						class="-mt-1 -mr-2 pointer-coarse:h-11 pointer-coarse:w-11"
					/>
				</div>
				<dl class="mt-5 flex flex-wrap gap-x-10 gap-y-4">
					<Stat
						label="Rides ridden"
						value={rides ? String(progress.done) : '–'}
						unit="of {progress.total}"
					/>
					<Stat
						label="FTP at the start"
						value={String(following.ftp)}
						unit="W"
					/>
					{#if ftpNow && ftpNow !== following.ftp}
						<Stat
							label="FTP now"
							value={String(ftpNow)}
							unit="W, {ftpNow > following.ftp ? '+' : '−'}{Math.abs(
								ftpNow - following.ftp,
							)}"
						/>
					{/if}
				</dl>
			</div>
			<div class="mt-4 px-3 pb-3 sm:px-5 sm:pb-4">
				<PlanBars
					{sums}
					done={progress.weeks}
					week={progress.week}
					shown={planWeek}
					onpick={showWeek}
					class="h-14"
				/>
			</div>
			{#if over}
				<p class="border-frame border-t px-4 py-4 text-sm sm:px-6">
					Pick the next one below, or ride easy for a week first.
				</p>
			{/if}
		</section>
	{/if}

	<section class="mt-10" data-testid="plan-week">
		<div class="flex items-center gap-1">
			<div class="min-w-0 flex-1">
				<h2 class="section-title">{weekName}</h2>
				<p class="text-muted num min-h-5 text-[13px]">
					{weekMeta || (plan.loaded && !plan.error ? 'Nothing planned' : '')}
				</p>
			</div>
			<button
				onclick={() => turn(-1)}
				disabled={monday <= firstMonday}
				class="icon-btn icon-btn-lg"
				aria-label="The week before"
			>
				<ChevronLeft size={18} />
			</button>
			<button
				onclick={() => turn(1)}
				disabled={monday >= lastMonday}
				class="icon-btn icon-btn-lg -mr-2"
				aria-label="The week after"
			>
				<ChevronRight size={18} />
			</button>
		</div>
		{#if plan.loaded && (rides || ridesError)}
			<ol class="divide-frame border-frame mt-3 divide-y border-y">
				{#each rows as { day, rides: planned } (day)}
					{@const gone = day < today}
					<li
						class="flex min-w-0 gap-4 py-3 sm:items-center sm:gap-6 {planned.length
							? 'max-sm:flex-col max-sm:gap-1.5'
							: 'items-center'}"
					>
						<h3
							class="w-20 shrink-0 text-sm {day === today
								? 'font-semibold'
								: 'text-muted font-medium'}"
						>
							{dayName(day)}
						</h3>
						<div class="flex min-w-0 flex-1 flex-col gap-3">
							{#each planned as { plan: ride, ridden } (ride.id)}
								<PlannedRow
									{ride}
									{ridden}
									past={gone}
									leads={day === today}
									onchange={() => void loadPast()}
								/>
								{#if ride === hardest?.ride}<EasierToday {...hardest} />{/if}
							{:else}
								<div class="flex min-h-9 items-center gap-3">
									{#if day === today && suggested && progression?.load?.suggestion}
										<p class="text-muted min-w-0 flex-1 text-sm">
											<span
												class="text-ink inline-block first-letter:uppercase"
											>
												{progression.load.suggestion.why}.
											</span>
											{suggested.workout.name} would suit you.
										</p>
										<button
											onclick={() => void addToday(suggested.id)}
											class="btn btn-secondary btn-xs shrink-0 pointer-coarse:min-h-11"
										>
											<Plus size={14} /> Add it
										</button>
									{:else}
										<p class="text-muted-dim min-w-0 flex-1 text-sm">Free</p>
										{#if !gone}
											<a
												href="/workouts?day={day}"
												class="btn btn-ghost btn-xs text-muted hover:text-ink -mr-3 shrink-0 pointer-coarse:min-h-11"
												aria-label="Plan a ride for {dayName(day)}"
											>
												<Plus size={14} /> Plan
											</a>
										{/if}
									{/if}
								</div>
							{/each}
						</div>
					</li>
				{:else}
					<li class="text-muted py-4 text-sm">Nothing was planned.</li>
				{/each}
			</ol>
		{:else}
			<div class="mt-3 space-y-3">
				<Skeleton class="h-12 w-full" rows={7} />
			</div>
		{/if}
	</section>

	<section class="mt-12" data-testid="training-plans">
		<h2 class="section-title">Training plans</h2>
		<p class="text-muted mt-1 text-sm">
			A goal and a few rides a week. Every target follows your FTP, and a ride
			moves when your week does.
		</p>
		<ul class="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
			{#each catalogue as { plan: p, sums, fit } (p.id)}
				<li class="min-w-0">
					<a
						href="/workouts/plan/{p.id}"
						class="panel hover:bg-ink/5 flex h-full flex-col p-4 transition-colors"
					>
						<span class="flex items-start justify-between gap-3">
							<span class="min-w-0 text-[15px] font-semibold break-words">
								{p.name}
							</span>
							{#if following?.plan === p.id && !over}
								<span class="text-muted shrink-0 text-xs">Following</span>
							{/if}
						</span>
						<span class="text-muted mt-1 text-[13px]">{p.goal}</span>
						<span class="text-muted num mt-3 text-[13px]">
							{p.weeks.length} weeks · {p.weeks[0].rides.length} rides, {weekHours(
								sums,
							)} a week
						</span>
						<span class="mt-auto block pt-4">
							<PlanBars {sums} />
						</span>
						<FitMark {fit} class="mt-3" />
					</a>
				</li>
			{/each}
		</ul>
	</section>
</main>
