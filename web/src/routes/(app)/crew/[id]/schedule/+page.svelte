<script lang="ts">
	// The crew's Schedule (#2452, ADR-0058): the room's Sessions place, ported
	// onto the crew — one calendar. Any member plans and answers; the owner
	// and admins move and cancel any plan, a member their own; starting one
	// opens a session of the crew's own with you as coach (docs/SESSIONS.md,
	// #2440). Owns the four states
	// (errors.md).
	import { goto } from '$app/navigation';
	import { navigating, page } from '$app/state';
	import { account } from '#lib/account.svelte.ts';
	import {
		confirmCalendarReset,
		copyCalendarLink,
		RESET_DONE,
	} from '#lib/calendar-link.ts';
	import Banner from '#lib/components/Banner.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import MoreButton from '#lib/components/MoreButton.svelte';
	import NotifyOffer from '#lib/components/NotifyOffer.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import WhenPicker from '#lib/components/WhenPicker.svelte';
	import WorkoutPreview from '#lib/components/WorkoutPreview.svelte';
	import { toLocalInput } from '#lib/components/when.ts';
	import { confirm } from '#lib/confirm.svelte.ts';
	import {
		contextMenu,
		MENU_HINT,
		type MenuEntry,
	} from '#lib/context-menu.svelte.ts';
	import { fetchCrew, type Crew } from '#lib/crew.ts';
	import {
		cancelCrewPlan,
		crewCalendarLink,
		crewTime,
		fetchCrewSchedule,
		mayRearrange,
		moveCrewPlan,
		planCrewSession,
		planDue,
		planPath,
		planPlace,
		pressAnswer,
		rotateCrewCalendar,
		startedPath,
		startCrewPlan,
		type CrewPlan,
	} from '#lib/crew-schedule.ts';
	import { device } from '#lib/device.svelte.ts';
	import { formatDuration, formatWhen } from '#lib/format.ts';
	import { presence } from '#lib/presence.svelte.ts';
	import { pingFollower } from '#lib/stale.ts';
	import RsvpRow from '#lib/session/RsvpRow.svelte';
	import SessionPicker from '#lib/session/SessionPicker.svelte';
	import {
		onPickerDoor,
		type PickerDoor,
	} from '#lib/session/picker-door.svelte.ts';
	import type { RsvpAnswer } from '#lib/session/rsvp.ts';
	import { parseSharedSegments } from '#lib/workout/shared.ts';
	import { serverNow } from '#lib/server-clock.ts';
	import { shareLink } from '#lib/share.ts';
	import { toasts } from '#lib/toast.svelte.ts';
	import { segmentsDuration } from '#lib/workout/engine.ts';
	import { customWorkouts } from '#lib/workout/custom.svelte.ts';
	import { buildShelf } from '#lib/workout/shelf.ts';
	import CalendarDays from '@lucide/svelte/icons/calendar-days';
	import History from '@lucide/svelte/icons/history';
	import Plus from '@lucide/svelte/icons/plus';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import { tick, untrack } from 'svelte';
	import type { PageData } from './$types';
	import PlanStart from '../PlanStart.svelte';
	import { planEntries, startHint } from './plan-menu';

	let { data }: { data: PageData } = $props();

	const id = $derived(page.params.id ?? '');
	let crew = $state<Crew | null>(untrack(() => data.crew));
	let plans = $state<CrewPlan[] | null>(untrack(() => data.plans));
	let error = $state<string | null>(untrack(() => data.error));
	let errorCode = $state<string | null>(untrack(() => data.errorCode));
	// The plan a link named (#2608): every surface that shows one links to
	// its row here. Scrolled by hand, as Home's #sessions is: SvelteKit's hash
	// scroll moves the window, and the shell scrolls its page column (#1199).
	const marked = $derived(
		page.url.hash.startsWith('#plan-') ? page.url.hash.slice(6) : '',
	);
	const markedListed = $derived(
		!!marked && !!plans?.some((plan) => plan.id === marked),
	);
	$effect(() => {
		// Read here, not in the microtask: a second plan made on this page moves
		// the mark while markedListed stays true.
		const row = `plan-${marked}`;
		if (!markedListed) return;
		queueMicrotask(() =>
			document.getElementById(row)?.scrollIntoView({ block: 'center' }),
		);
	});
	let busy = $state(false);

	async function reload() {
		const [c, s] = await Promise.all([fetchCrew(id), fetchCrewSchedule(id)]);
		const failed = !c.ok ? c : !s.ok ? s : null;
		if (failed && !failed.ok) {
			// Only a first load fails loudly: this also runs on every lobby
			// ping, and a hiccup must not replace the page with a sentence.
			if (!crew) {
				error = failed.error.message;
				errorCode = failed.error.error;
			}
			return;
		}
		error = null;
		if (c.ok) crew = c.data;
		if (s.ok) plans = s.data.sessions;
	}
	// Somebody else planned, moved or answered (#570): the lobby says so.
	const pinged = pingFollower(untrack(() => presence.version));
	$effect(() => {
		if (!pinged(presence.version)) return;
		if (untrack(() => crew)) void reload();
	});

	// The picker, plan-only: a calendar starts nothing (#1767). "Plan a
	// session" on the crew's Home and on yours lands here with it open
	// (#2572), so the plan is made where it will be listed.
	// The editor, opened from this picker, comes back with it open on what
	// the rider built (#4082).
	let asked = $state.raw<Partial<PickerDoor>>({});
	let picking = $state(untrack(() => page.url.searchParams.has('plan')));
	onPickerDoor((door) => {
		asked = door;
		picking = true;
	});
	/** What it opened on was for one plan: the next starts from nothing. */
	function closePicker() {
		picking = false;
		asked = {};
	}
	const custom = customWorkouts();
	const shelf = $derived(buildShelf(custom.all));

	async function plan(name: string, json: string, startsAtIso: string) {
		const from = page.url.pathname;
		busy = true;
		const res = await planCrewSession(id, {
			workoutName: name,
			workoutJson: json,
			startsAt: startsAtIso,
		});
		busy = false;
		// Closed only once the server took it (#1766): a refused time keeps
		// the workout and the time chosen, and the picker says why under the
		// field (#2613).
		if (!res.ok) return res.error.message;
		closePicker();
		toasts.push(`${name} is planned for ${formatWhen(res.data.startsAt)}.`);
		await reload();
		// Its own row, marked and scrolled to: the list runs soonest first, so a
		// plan for next week lands below the fold. Not for a rider who has left
		// the page meanwhile: it would bring them back.
		if (navigating.to || page.url.pathname !== from) return;
		await goto(planPath(id, res.data.id), { replace: true, reset: false });
	}

	const length = (json: string) =>
		formatDuration(segmentsDuration(parseSharedSegments(json)));

	const going = (entry: CrewPlan) => entry.going ?? [];
	const answer = (entry: CrewPlan) => entry.yourAnswer ?? null;
	async function choose(entry: CrewPlan, pressed: RsvpAnswer) {
		const res = await pressAnswer(id, entry, pressed);
		if (!res.ok) toasts.push(res.error.message, { tone: 'error' });
		await reload();
	}

	let movingId = $state<string | null>(null);
	let moveAt = $state('');
	// Beside the field while it still holds the refused time (#2613).
	let moveRefused = $state<{ id: string; at: string; message: string } | null>(
		null,
	);
	async function move(entry: CrewPlan) {
		busy = true;
		const res = await moveCrewPlan(
			id,
			entry.id,
			new Date(moveAt).toISOString(),
		);
		busy = false;
		if (!res.ok) {
			moveRefused = { id: entry.id, at: moveAt, message: res.error.message };
			return;
		}
		movingId = null;
		await reload();
	}

	/** No inverse exists — the answers go with it — so it asks first. */
	async function cancel(entry: CrewPlan) {
		// The others: a planner is in their own plan from the start, and is the
		// one reading this.
		const n = going(entry).filter((who) => who.id !== account.me?.id).length;
		const mailed =
			!!account.me?.mailAvailable && Date.parse(entry.startsAt) > serverNow();
		const who = n
			? `${n} other rider${n === 1 ? ' has' : 's have'} said they're in — they lose the plan`
			: 'The crew loses the plan';
		const ok = await confirm({
			title: `Cancel “${entry.workoutName}”?`,
			// Every member who gets session mail is told, not only the riders
			// who are in (#2634).
			body: `${who}.${mailed ? ' Everyone who gets session emails for it is told.' : ''} It cannot be put back.`,
			action: 'Cancel the session',
		});
		if (!ok) return;
		const res = await cancelCrewPlan(id, entry.id);
		if (!res.ok) toasts.push(res.error.message, { tone: 'error' });
		await reload();
	}

	/** Opens the plan's session with you as coach and takes you there (#2440). */
	async function start(entry: CrewPlan) {
		busy = true;
		const res = await startCrewPlan(id, entry.id);
		busy = false;
		if (!res.ok) {
			toasts.push(res.error.message, { tone: 'error' });
			return;
		}
		void goto(startedPath(id, res.data));
	}

	/** The row's menu (#2514): every button it has, plus the link. */
	const entriesOf = (entry: CrewPlan) =>
		planEntries({
			answer: answer(entry),
			choose: (word) => void choose(entry, word),
			share: () =>
				void shareLink(
					`${location.origin}${planPath(id, entry.id)}`,
					'Link copied.',
				),
			rearranges: !!crew && mayRearrange(entry, crew.role),
			move: () => {
				movingId = entry.id;
				moveAt = toLocalInput(new Date(entry.startsAt));
				// Under the row, the form can land below a phone's fold.
				void tick().then(() =>
					document
						.getElementById('move-plan')
						?.scrollIntoView({ block: 'nearest' }),
				);
			},
			cancel: () => void cancel(entry),
			startHint: startHint({
				due: planDue(entry.startsAt),
				spectator: device.spectator,
			}),
			start: () => void start(entry),
			busy,
		});

	const administers = $derived(
		crew?.role === 'owner' || crew?.role === 'admin',
	);
	/** The crew's calendar, rotated — the ask first: nothing puts the old
	 *  link back and it is the subscribers' calendars that go quiet. */
	async function resetCalendar() {
		if (!(await confirmCalendarReset('crew'))) return;
		const res = await rotateCrewCalendar(id);
		if (!res.ok) {
			toasts.push(res.error.message, { tone: 'error' });
			return;
		}
		if (crew) crew = { ...crew, icsToken: res.data.icsToken };
		toasts.push(RESET_DONE);
	}

	/** What the crew's calendar has besides its link: the reader's other crews,
	 *  and the reset for a leaked link, which 95% of crews never need (ux.md). */
	function calendarEntries(): MenuEntry[] {
		const entries: MenuEntry[] = [
			{
				label: 'All your crews in one calendar',
				icon: CalendarDays,
				onSelect: () => void goto('/settings/data'),
			},
		];
		if (administers)
			entries.push('separator', {
				label: 'Reset calendar link',
				icon: RotateCcw,
				danger: true,
				onSelect: () => void resetCalendar(),
			});
		return entries;
	}

	async function retry() {
		error = null;
		await reload();
	}
</script>

<svelte:head>
	<title>Schedule · {crew?.name ?? 'Crew'} · WattRoom</title>
</svelte:head>

<!-- The page's filled button, until a plan is due and its start is. -->
{#snippet planButton(label: string)}
	<button
		onclick={() => (picking = true)}
		class="btn {plans?.some((plan) => planDue(plan.startsAt))
			? 'btn-secondary'
			: 'btn-primary'}"
	>
		<Plus size={15} />
		{label}
	</button>
{/snippet}

<!-- Share, move and cancel: the right-click's menu. -->
{#snippet more(entry: CrewPlan, cls: string)}
	<MoreButton
		label="More for {entry.workoutName}, {formatWhen(entry.startsAt, true)}"
		items={() => entriesOf(entry)}
		class={cls}
	/>
{/snippet}

{#snippet meta(entry: CrewPlan)}
	{[
		length(entry.workoutJson),
		planPlace(entry),
		`planned by ${entry.createdBy}`,
	]
		.filter(Boolean)
		.join(' · ')}
{/snippet}

{#snippet moveForm(entry: CrewPlan)}
	{#if movingId === entry.id}
		<div id="move-plan" class="mt-4 scroll-mb-4">
			<WhenPicker bind:value={moveAt} timeSet />
			{#if moveRefused?.id === entry.id && moveRefused.at === moveAt}
				<p class="text-danger mt-2 text-sm" role="alert">
					{moveRefused.message}
				</p>
			{/if}
			<div class="mt-3 flex flex-wrap gap-2">
				<button
					onclick={() => void move(entry)}
					disabled={busy || !moveAt}
					class="btn btn-primary"
				>
					Move to this time
				</button>
				<button onclick={() => (movingId = null)} class="btn btn-ghost">
					Keep the time
				</button>
			</div>
		</div>
	{/if}
{/snippet}

<main class="page">
	{#if error && !crew}
		<div class="mt-4">
			<Banner tone="error">
				{error}
				{#snippet action()}
					{#if errorCode !== 'not_found'}
						<button onclick={() => void retry()} class="btn-link text-xs">
							Retry
						</button>
					{/if}
				{/snippet}
			</Banner>
		</div>
	{:else if !crew || !plans}
		<Skeleton class="h-9 w-40" />
		<Skeleton class="mt-6 h-56" />
	{:else}
		<header class="page-header">
			<h1 class="page-title">Schedule</h1>
			<div class="flex flex-wrap items-center gap-2">
				<a href="/crew/{crew.id}/workouts" class="btn btn-ghost max-sm:order-1">
					<History size={15} /> Ridden together
				</a>
				{#if plans.length > 0}{@render planButton('Plan a session')}{/if}
			</div>
		</header>

		{#if plans.length === 0}
			<div class="mt-6">
				<EmptyState>
					Plan a session and it shows here, on everyone's Home and in their
					calendar.
					{#snippet cta()}{@render planButton('Plan the first session')}
					{/snippet}
				</EmptyState>
			</div>
		{:else}
			<ul class="@container mt-6">
				{#each plans as entry, i (entry.id)}
					<!-- The next one leads with its picture; the ones after it are rows. -->
					{#if i === 0}
						<li
							id="plan-{entry.id}"
							aria-current={entry.id === marked ? 'true' : undefined}
							class="lead-card {entry.id === marked
								? 'ring-neon ring-2 ring-inset'
								: ''}"
							title={MENU_HINT}
							{@attach contextMenu(() => entriesOf(entry))}
						>
							<div class="px-4 pt-5 sm:px-6">
								<div class="flex items-start gap-3">
									<div class="min-w-0 flex-1">
										<p class="text-sm font-medium tabular-nums">
											{formatWhen(entry.startsAt, true)}
										</p>
										<h2
											class="mt-1 line-clamp-2 text-2xl leading-tight font-semibold tracking-tight break-words"
											title={entry.workoutName}
										>
											{entry.workoutName}
										</h2>
										<p class="text-muted mt-1 text-sm break-words">
											{@render meta(entry)}
										</p>
									</div>
									{@render more(entry, '-mt-2 -mr-2')}
								</div>
								<div class="mt-4 flex flex-wrap items-start gap-x-6 gap-y-3">
									<div class="min-w-0 flex-1 basis-72">
										<RsvpRow
											plan={entry}
											onChoose={(word) => void choose(entry, word)}
										/>
									</div>
									<PlanStart
										plan={entry}
										{busy}
										onstart={() => void start(entry)}
									/>
								</div>
								{@render moveForm(entry)}
							</div>
							<div class="mt-5">
								<WorkoutPreview
									segments={parseSharedSegments(entry.workoutJson)}
									ftp={account.me?.ftpWatts ?? 200}
									names={false}
									legendClass="mb-1.5 px-4 sm:px-6"
								/>
							</div>
						</li>
					{:else}
						<li
							id="plan-{entry.id}"
							aria-current={entry.id === marked ? 'true' : undefined}
							class="-mx-3 px-3 {entry.id === marked
								? 'ring-neon rounded-lg ring-2'
								: ''}"
							title={MENU_HINT}
							{@attach contextMenu(() => entriesOf(entry))}
						>
							<div class="py-4 {i > 1 ? 'border-frame border-t' : ''}">
								<div
									class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 @4xl:grid-cols-[8.5rem_minmax(0,1fr)_minmax(0,24rem)_auto]"
								>
									<div class="min-w-0 @4xl:contents">
										<p class="text-sm font-medium tabular-nums">
											{formatWhen(entry.startsAt, true)}
										</p>
										<div class="min-w-0">
											<h3
												class="line-clamp-2 leading-6 font-semibold break-words"
												title={entry.workoutName}
											>
												{entry.workoutName}
											</h3>
											<p class="text-muted text-sm break-words">
												{@render meta(entry)}
											</p>
										</div>
									</div>
									{@render more(entry, '-mr-2 self-start @4xl:order-last')}
									<div class="col-span-2 min-w-0 @4xl:col-span-1">
										<RsvpRow
											plan={entry}
											onChoose={(word) => void choose(entry, word)}
										/>
									</div>
								</div>
								<PlanStart
									plan={entry}
									{busy}
									onstart={() => void start(entry)}
									class="mt-3"
								/>
								{@render moveForm(entry)}
							</div>
						</li>
					{/if}
				{/each}
			</ul>
			<!-- Beside the plans that make it worth having (ADR-0042, #2612):
			     NotifyOffer decides whether it can succeed here. -->
			<NotifyOffer />
		{/if}

		{#if crew.icsToken}
			<!-- The crew's calendar (ADR-0021, #2441): shareable with people who
			     are not in it, and it leaves out a private channel's plans. -->
			<div
				class="border-frame mt-8 flex flex-wrap items-center gap-x-3 gap-y-1 border-t pt-4"
			>
				<button
					onclick={() =>
						void copyCalendarLink(
							crewCalendarLink(
								location.origin,
								crew?.id ?? id,
								crew?.icsToken ?? '',
							),
						)}
					class="btn btn-secondary btn-xs"
				>
					<CalendarDays size={13} /> Copy calendar link
				</button>
				<MoreButton
					label="More for the calendar link"
					items={calendarEntries}
				/>
				<p class="text-muted min-w-0 flex-1 basis-56 text-[13px]">
					Anyone with the link sees this schedule.
				</p>
			</div>
		{/if}
	{/if}
</main>

{#if picking}
	<SessionPicker
		{shelf}
		pick={asked.pick}
		road={asked.road}
		opens={asked.opens}
		shelfError={custom.error}
		onRetryShelf={() => void custom.retry()}
		intent="plan"
		ftp={account.me?.ftpWatts ?? 200}
		{busy}
		usual={crewTime(plans ?? [])}
		onPlan={plan}
		onClose={closePicker}
	/>
{/if}
