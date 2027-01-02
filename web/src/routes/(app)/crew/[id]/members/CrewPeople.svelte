<script lang="ts">
	import { page } from '$app/state';
	import { withBack } from '#lib/back-link.ts';
	import { formatMonth, formatStamp } from '#lib/format.ts';
	import { agoLong } from '#lib/ago.ts';
	import { minuteClock } from '#lib/minute-clock.svelte.ts';
	import { crewLive } from '#lib/nav/crew-live.svelte.ts';
	import { statusOf, type PresenceStatus } from '#lib/status.ts';
	// The crew's people and its bans (#1150, #1208, #1212): roles from a
	// person's menu, the hand-over behind a confirm, and the unban that names
	// what it does not reach. Split from the page (#1234), and the crew's
	// Members page since #2453, with each person's medals; the page reloads on
	// `onchange`.
	import { goto } from '$app/navigation';
	import { account } from '#lib/account.svelte.ts';
	import Avatar from '#lib/components/Avatar.svelte';
	import MoreButton from '#lib/components/MoreButton.svelte';
	import { hoverCard } from '#lib/rider-card/rider-card.svelte.ts';
	import StatusMark from '#lib/status-line/StatusMark.svelte';
	import {
		contextMenu,
		MENU_HINT,
		type MenuEntry,
	} from '#lib/context-menu.svelte.ts';
	import { setCrewRole, type Crew, type CrewPerson } from '#lib/crew.ts';
	import { banFromCrewFlow, handOverCrewFlow } from '#lib/crew-flows.ts';
	import { personMenu } from '#lib/person-menu.ts';
	import { toasts } from '#lib/toast.svelte.ts';
	import Award from '@lucide/svelte/icons/award';
	import Crown from '@lucide/svelte/icons/crown';
	import Shield from '@lucide/svelte/icons/shield';
	import ShieldBan from '@lucide/svelte/icons/shield-ban';
	import ShieldOff from '@lucide/svelte/icons/shield-off';

	// The page a rider link is opened from, as its way back.
	const backTo = $derived(page.url.pathname + page.url.search);

	let { crew, onchange }: { crew: Crew; onchange: () => void } = $props();
	const administers = $derived(crew.role === 'owner' || crew.role === 'admin');
	const owner = $derived(crew.role === 'owner');
	let busy = $state(false);

	async function act(
		person: CrewPerson,
		role: 'admin' | 'member' | 'banned',
		message: string,
	) {
		busy = true;
		const res = await setCrewRole(crew.id, person.id, role);
		busy = false;
		if (!res.ok) {
			toasts.push(res.error.message, { tone: 'error' });
			return;
		}
		toasts.push(message);
		onchange();
	}

	const roleLabel = (person: CrewPerson) =>
		person.role === 'admin' ? 'Make member' : 'Make admin';
	const toggleRole = (person: CrewPerson) =>
		person.role === 'admin'
			? act(person, 'member', `${person.displayName} is a member now.`)
			: act(person, 'admin', `${person.displayName} is a crew admin now.`);

	// A confirm, not an undo (#1674): banFromCrewFlow says why.
	async function ban(person: CrewPerson) {
		if (await banFromCrewFlow(crew, person)) onchange();
	}

	const canAct = (person: CrewPerson) =>
		administers &&
		person.role !== 'owner' &&
		person.id !== account.me?.id &&
		!busy;

	// Handing the crew on (#1208) is the one thing here behind a confirm
	// rather than an undo toast: the actor cannot take it back — only the
	// new owner can hand it back to them. The ask and the call live in
	// `crew-flows.ts` beside leaving, so they cannot drift apart (#2095).
	async function handOver(person: CrewPerson) {
		busy = true;
		const done = await handOverCrewFlow(crew, person);
		busy = false;
		if (done) onchange();
	}

	/** The banned row's menu (#1934): the person, and the one lift. */
	function bannedEntries(person: CrewPerson): MenuEntry[] {
		return [
			...personMenu(person.id, goto, { you: false }),
			'separator',
			{
				label: 'Unban from the crew',
				icon: Shield,
				onSelect: () =>
					act(person, 'member', `${person.displayName} is back in the crew.`),
			},
		];
	}

	function personEntries(person: CrewPerson): MenuEntry[] {
		const entries: MenuEntry[] = personMenu(person.id, goto, {
			you: person.id === account.me?.id,
		});
		if (!canAct(person)) return entries;
		entries.push('separator', {
			label: roleLabel(person),
			icon: person.role === 'admin' ? ShieldOff : Shield,
			onSelect: () => toggleRole(person),
		});
		if (owner)
			entries.push({
				label: `Hand the crew to ${person.displayName}`,
				icon: Crown,
				onSelect: () => handOver(person),
			});
		entries.push({
			label: 'Ban from the crew',
			icon: ShieldBan,
			onSelect: () => ban(person),
			danger: true,
		});
		return entries;
	}

	// The crew is bigger than this list when the viewer shares no channel with
	// some of it (ADR-0058: visibility follows the channels two riders may
	// both enter). The header counts the crew, so without this line the page
	// contradicts itself — "3 people" over a list of two, with nothing saying
	// why (#1255). A number, never the names: who is in the private channel
	// is exactly what the rule withholds.
	// Where each of them is (#807's vocabulary): a voice channel you may enter
	// says riding or away; the roster says online, or not. You are online,
	// reading this.
	const statusFor = (person: CrewPerson): PresenceStatus =>
		statusOf(crewLive.crews, person.id) ??
		(person.online || person.id === account.me?.id ? 'online' : 'offline');
	// Who is around first, then everyone else by when they last were, the
	// longest-gone and the never-seen last (docs/spec/crew.md).
	const everyone = $derived.by(() => {
		const gone = (p: CrewPerson) => statusFor(p) === 'offline';
		return [
			...crew.people.filter((p) => !gone(p)),
			...crew.people
				.filter(gone)
				.sort((a, b) => (b.lastActive ?? 0) - (a.lastActive ?? 0)),
		];
	});
	const STATUS_WORD: Record<PresenceStatus, string> = {
		riding: 'Riding',
		online: 'Online',
		away: 'Away',
		offline: 'Offline',
	};
	/** What the row says on its right: where they are, or when they last were. */
	const seen = (person: CrewPerson) =>
		statusFor(person) === 'offline' && person.lastActive
			? agoLong(person.lastActive, minuteClock.now)
			: STATUS_WORD[statusFor(person)];

	const unseen = $derived(
		Math.max(0, (crew.members ?? 0) - crew.people.length),
	);
</script>

{#snippet face(person: CrewPerson, status?: PresenceStatus)}
	<a
		href={withBack(`/u/${person.id}`, backTo)}
		class="-m-1.5 shrink-0 p-1.5"
		{@attach hoverCard(() => person.id)}
	>
		<Avatar
			name={person.displayName}
			avatarUrl={person.avatarUrl}
			xp={person.totalXp}
			{status}
			size={36}
		/>
	</a>
{/snippet}

{#snippet name(person: CrewPerson)}
	<a
		href={withBack(`/u/${person.id}`, backTo)}
		{@attach hoverCard(() => person.id)}
		class="truncate font-medium hover:underline"
		title={person.displayName}
	>
		{person.displayName}
	</a>
{/snippet}

<ul class="divide-frame @container divide-y">
	{#each everyone as person (person.id)}
		<li
			class="flex min-h-16 items-center gap-3 py-2.5"
			title={MENU_HINT}
			{@attach contextMenu(() => personEntries(person))}
		>
			{@render face(person, statusFor(person))}
			<div class="min-w-0 flex-1">
				<p class="flex items-center gap-1.5">
					{@render name(person)}
					<StatusMark line={person.statusLine} size={13} />
				</p>
				<!-- In a narrow row the last active comes under the name: beside it,
				     it left the name a word. -->
				<p class="text-muted truncate text-[13px]">
					{#if person.role === 'owner'}
						Owner ·
					{:else if person.role === 'admin'}
						Admin ·
					{/if}
					{person.role === 'member' ? 'Since' : 'since'}
					{formatMonth(person.since)}
					<span class="@lg:hidden">· {seen(person).toLowerCase()}</span>
				</p>
			</div>
			{#if person.medals}
				<!-- The crew's sessions awarded them, lifetime (#1371, #2442).
				     `relative` keeps the sr-only word from stretching the page (#2735). -->
				<span
					class="text-muted relative flex shrink-0 items-center gap-1 text-[13px]"
					title={person.medals === 1 ? '1 medal' : `${person.medals} medals`}
				>
					<Award size={14} class="text-neon" />
					<span class="num">{person.medals}</span>
					<span class="sr-only">
						{person.medals === 1 ? 'medal' : 'medals'}
					</span>
				</span>
			{/if}
			<!-- When they last had WattRoom open (docs/spec/crew.md). -->
			<span
				class="text-muted hidden w-28 shrink-0 text-right text-[13px] first-letter:uppercase @lg:block"
				title={person.lastActive
					? `Last active ${formatStamp(person.lastActive)}`
					: undefined}
			>
				{seen(person)}
			</span>
			{#if canAct(person)}
				<!-- Role, hand over and ban: the menu the right-click opens, with a
				     visible way in (#2154). -->
				<MoreButton
					label="more actions for {person.displayName}"
					items={() => personEntries(person)}
					disabled={busy}
					class="-mr-2"
				/>
			{:else if administers}
				<!-- Holds the column, so the times above and below stay in line. -->
				<span class="-mr-2 w-10 shrink-0"></span>
			{/if}
		</li>
	{/each}
</ul>
{#if unseen > 0}
	<p class="text-muted text-sm">
		And {unseen} more you share no channel with.
	</p>
{/if}

{#if administers && crew.banned?.length}
	<section>
		<h2 class="section-title">Banned</h2>
		<p class="text-muted mt-1 text-[13px]">
			Unban lets them back into the open channels, not the private ones.
		</p>
		<ul class="divide-frame mt-1 divide-y">
			{#each crew.banned as person (person.id)}
				<!-- The same links and menu as a person's row (#1934): an admin
				     checks whom they banned before lifting it. -->
				<li
					class="flex min-h-16 items-center gap-3 py-2.5"
					title={MENU_HINT}
					{@attach contextMenu(() => bannedEntries(person))}
				>
					{@render face(person)}
					<div class="min-w-0 flex-1">
						<p class="flex">{@render name(person)}</p>
						<p class="text-muted text-[13px]">
							Since {formatMonth(person.since)}
						</p>
					</div>
					<!-- What lifting it does not reach is said once, above (#1150). -->
					<button
						onclick={() =>
							act(
								person,
								'member',
								`${person.displayName} is back in the crew.`,
							)}
						disabled={busy}
						class="btn btn-secondary btn-xs shrink-0"
						aria-label="Unban {person.displayName} from the crew"
					>
						Unban
					</button>
				</li>
			{/each}
		</ul>
	</section>
{/if}
