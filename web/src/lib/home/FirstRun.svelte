<script lang="ts">
	// The setup steps that decide whether a rider ever rides (#1333, #1484):
	// set the two numbers every target scales from, take a first ride, name
	// the crew, invite someone. Each row is a link to where the step is done —
	// or, for the one step that is a question, the question itself — and
	// retires itself once it is done; the card goes when the last one does. The first step is everyone's (#1857): it used
	// to be gated with the crew steps on OWNING a crew, so a brand-new
	// account — no crew yet — and a rider who joined someone else's saw no
	// card at all, and the one instruction that makes a watt appear went
	// down with the two that are the owner's alone.
	import { account, unchosen } from '#lib/account.svelte.ts';
	import { fetchCrew } from '#lib/crew.ts';
	import { presence } from '#lib/presence.svelte.ts';
	import { pingFollower } from '#lib/stale.ts';
	import { canSimulate } from '#lib/ble/can-simulate.ts';
	import { INTRO_ROAD_ID } from '#lib/ride/roads.ts';
	import FtpAsk from '#lib/home/FtpAsk.svelte';
	import { theRide } from '#lib/ride/the-ride.svelte.ts';
	import { myDevices } from '#lib/session/my-devices.svelte.ts';
	import type { CrewRef } from '#lib/crew-types.ts';
	import Check from '@lucide/svelte/icons/check';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';

	/** A row: a link to where the step is done, or the one step that is a
	 *  question and is answered in place (#1484). */
	type Step = {
		done: boolean;
		label: string;
		/** The small grey line under a link row; the ask writes its own. */
		hint?: string;
		href?: string;
		ask?: boolean;
	};

	let {
		crew,
		ridden,
	}: {
		/** The rider's own crew — null until the crew list has landed. */
		crew: CrewRef | null;
		/** Any ride on the account: the trainer was paired, or simulated. */
		ridden: boolean;
	} = $props();

	// How many are in the crew is not on the crew list; one read, once per
	// crew, and the card stays quiet until it knows.
	let people = $state<number | null>(null);
	// Again on a lobby ping, which is how someone joining reaches the card.
	// By the crew's id, not the row: every read of the crew list hands this
	// a new row for the same crew, and each one used to ask again (#4565).
	const crewId = $derived(crew?.id);
	const pinged = pingFollower();
	let readFor: string | undefined;
	$effect(() => {
		const id = crewId;
		const ping = pinged(presence.version);
		if (id !== readFor) people = null;
		else if (!ping) return;
		readFor = id;
		if (!id) return;
		void fetchCrew(id).then((res) => {
			if (res.ok && res.data.id === id) people = res.data.people.length;
		});
	});

	// The server's word (#1151): comparing the name to the owner's display
	// name retired the step when the OWNER renamed themselves (audit 2026-09-09).
	const named = $derived(!!crew?.named);
	const invited = $derived(people !== null && people > 1);
	// Labelled for what it tests (#1857): a finished ride, on the intro road
	// in the world (#3218). The simulated trainer rides it where one exists
	// (#123); elsewhere it is the rider's own trainer.
	const first: Step = $derived({
		done: ridden,
		label: 'Ride your first road',
		hint: canSimulate()
			? 'A short climb, on your trainer or a simulated one'
			: 'A short climb in 3D',
		href: `/ride?road=${INTRO_ROAD_ID}`,
	});
	// Its own step: pairing was a word inside the ride step's
	// hint, and Devices three clicks behind a cog. Paired now, or any ride
	// on the account, retires it; nothing remembers a trainer across a
	// reload, so a ride is the lasting proof. A screen that cannot pair
	// (an iPhone) is not asked to.
	const pair: Step[] = $derived(
		myDevices.canPair
			? [
					{
						// Riding is paired, also while the trainer drops out: Devices
						// pairs none mid-ride.
						done: ridden || theRide.live || myDevices.trainer === 'connected',
						label: 'Pair your trainer',
						hint: 'Over Bluetooth, on the Devices page',
						href: '/settings/equipment',
					},
				]
			: [],
	);
	// Above the trainer step, because it is above it in consequence (#1484):
	// an account is created holding 200 W and 75 kg that nobody chose, and
	// every target, the execution score, the XP bonus, the category and the
	// load scale from them. Answered in place rather than behind a link — the
	// one step that is a question should not send the rider to a settings page
	// to answer it — and never a gate: skipping it still rides, and Home
	// labels the number a starting guess until it is answered. Signed out
	// there is no account to ask about, so the step stays away.
	const numbers: Step[] = $derived(
		account.me
			? [
					{
						done: !unchosen(account.me.ftpSource),
						label: 'Set your FTP and weight',
						ask: true,
					},
				]
			: [],
	);
	const steps: Step[] = $derived(
		crew && people !== null
			? [
					...numbers,
					...pair,
					first,
					{
						done: named,
						label: 'Name your crew',
						hint: `It is “${crew.name}” until you do`,
						href: `/crew/${crew.id}/settings`,
					},
					{
						done: invited,
						label: 'Invite someone',
						hint: 'Send them the crew’s link',
						href: `/crew/${crew.id}`,
					},
				]
			: [...numbers, ...pair, first],
	);
	const left = $derived(steps.filter((s) => !s.done).length);
</script>

{#if steps.length > 0 && left > 0}
	<section class="panel panel-lg mt-6">
		<div class="flex flex-wrap items-baseline justify-between gap-x-4">
			<h2 class="section-title">Finish getting set up</h2>
			<p class="text-muted text-sm">{left} of {steps.length} left</p>
		</div>
		<ul class="divide-frame mt-2 -mb-3 divide-y">
			{#each steps as step (step.label)}
				<li>
					{#if step.done}
						<p class="text-muted flex items-center gap-3 py-3 text-sm">
							<Check size={16} class="text-ok shrink-0" />
							<span class="line-through">{step.label}</span>
						</p>
					{:else if step.ask}
						<FtpAsk label={step.label} />
					{:else}
						<a
							href={step.href}
							class="hover:bg-ink/4 -mx-2 flex items-center gap-3 rounded px-2 py-3 text-sm transition-colors"
						>
							<span
								class="border-muted/40 h-4 w-4 shrink-0 rounded-full border"
								aria-hidden="true"
							></span>
							<span class="min-w-0 flex-1">
								<span class="block font-medium">{step.label}</span>
								<span class="text-muted block break-words">{step.hint}</span>
							</span>
							<ChevronRight size={16} class="text-muted shrink-0" />
						</a>
					{/if}
				</li>
			{/each}
		</ul>
	</section>
{/if}
