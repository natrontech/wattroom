<script lang="ts">
	// Your own calendar link (ADR-0021): every session in every crew you are
	// in (#2441), one subscription for good — joining or leaving one changes the
	// feed, not the link. The ADR made this the feed the UI offers first, and
	// then nothing offered it: the Sessions place had the room's, so a rider
	// in four rooms subscribed four times (#1374).
	//
	// It sat on Home under "What's next" — the only account-level secret not
	// under Your data, because the decision predates the settings tree (#1860).
	// A bearer URL that says what you plan to ride and which crews you are in
	// belongs with the export and the API tokens; Home keeps the pointer, where
	// a rider is already looking at the list this mirrors.
	import { api } from '#lib/api.ts';
	import {
		confirmCalendarReset,
		copyCalendarLink,
		RESET_DONE,
	} from '#lib/calendar-link.ts';
	import SettingRow from '#lib/components/SettingRow.svelte';
	import SettingsSection from '#lib/components/SettingsSection.svelte';
	import { toasts } from '#lib/toast.svelte.ts';
	import Copy from '@lucide/svelte/icons/copy';
	import { onMount } from 'svelte';

	let token = $state<string | null>(null);
	let error = $state<string | null>(null);

	async function load() {
		const res = await api<{ icsToken: string }>('/api/schedule');
		if (!res.ok) {
			error = res.error.message;
			return;
		}
		error = null;
		token = res.data.icsToken;
	}
	onMount(() => void load());

	const link = $derived(
		token ? `${location.origin}/api/calendar/${token}.ics` : '',
	);

	// The escape hatch for a leaked link, which 95% of riders never need
	// (ux.md) — and it asks first: nothing puts the old link back, and it is
	// other people's calendars that go quiet (errors.md, #1493).
	async function rotate() {
		if (!(await confirmCalendarReset('yours'))) return;
		const res = await api<{ icsToken: string }>('/api/calendar/rotate', {
			method: 'POST',
		});
		if (!res.ok) {
			toasts.push(res.error.message, { tone: 'error' });
			return;
		}
		token = res.data.icsToken;
		toasts.push(RESET_DONE);
	}
</script>

<SettingsSection title="Calendar link">
	<!-- The warning on the page, not buried (ADR-0021): this link says more than
	     a crew's does. The reset is folded, because needing it is rare. -->
	<SettingRow
		label="Your crews' sessions, in your calendar app"
		hint="Anyone with the link sees what you plan to ride and your crews."
		{error}
		stack
	>
		{#if error}
			<button
				onclick={() => void load()}
				class="btn btn-secondary btn-xs shrink-0"
			>
				Retry
			</button>
		{:else}
			<button
				onclick={() => void copyCalendarLink(link)}
				disabled={!token}
				class="btn btn-secondary btn-xs shrink-0"
			>
				<Copy size={14} /> Copy calendar link
			</button>
		{/if}
	</SettingRow>
	<details>
		<summary class="cursor-pointer py-3.5 text-sm font-medium">
			Reset the link
		</summary>
		<div class="pb-4 pl-5">
			<p class="text-muted text-[13px]">
				If it leaked: every calendar with the old one stops updating.
			</p>
			<button
				onclick={() => void rotate()}
				disabled={!token}
				class="btn btn-secondary btn-xs mt-2"
			>
				Reset calendar link
			</button>
		</div>
	</details>
</SettingsSection>
