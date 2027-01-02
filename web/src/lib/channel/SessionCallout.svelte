<script module lang="ts">
	// Heard once per tab, not once per mount of the lounge.
	const heard = new Set<string>();
</script>

<script lang="ts">
	// A session someone in this call rides (docs/SESSIONS.md): one line with
	// Join, from its start to its end, and the join cue the first time it is
	// seen. Read off the crew's live list and the call's roster; nothing is
	// stored.
	import Radio from '@lucide/svelte/icons/radio';
	import { untrack } from 'svelte';
	import { account } from '#lib/account.svelte.ts';
	import { joinSessionPath } from '#lib/channel/address.ts';
	import { channelConnection } from '#lib/channel/connection.svelte.ts';
	import {
		calledOut,
		calloutLine,
		firstHeard,
	} from '#lib/channel/session-callout.ts';
	import { crewLive } from '#lib/nav/crew-live.svelte.ts';
	import { play } from '#lib/sound/cues.ts';

	const call = $derived(channelConnection.call);
	const here = $derived(
		new Set((call?.live.tick?.roster ?? []).map((r) => r.id)),
	);
	const sessions = $derived(
		calledOut(
			crewLive.crews.find((c) => c.id === call?.address.crew)?.sessions ?? [],
			here,
			account.me?.id ?? '',
		),
	);

	$effect(() => {
		const fresh = firstHeard(sessions, heard);
		if (fresh.length === 0) return;
		untrack(() =>
			play('invite', { say: fresh.map((s) => calloutLine(s)).join(', ') }),
		);
	});
</script>

{#if call}
	{#each sessions as session (session.id)}
		<div
			class="panel flex items-center gap-3 py-2 pr-2 pl-3 text-sm"
			data-testid="session-callout"
		>
			<Radio size={16} class="text-muted shrink-0" />
			<span class="line-clamp-2 min-w-0 flex-1 break-words">
				{calloutLine(session)}
			</span>
			<a
				href={joinSessionPath(call.address.crew, session.id)}
				class="btn btn-accent btn-sm"
			>
				Join
			</a>
		</div>
	{/each}
{/if}
