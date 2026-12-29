<script lang="ts">
	// A rider's personal tokens as rows, each with its Revoke (ADR-0017): the
	// list Coach access keeps, and the one "Sign out everywhere else" shows
	// for the tokens it leaves standing (#2902). One component so the two can
	// never disagree about what a revoke asks or does.
	import { api } from '#lib/api.ts';
	import SettingRow from '#lib/components/SettingRow.svelte';
	import { confirm } from '#lib/confirm.svelte.ts';
	import { toasts } from '#lib/toast.svelte.ts';
	import type { ApiToken } from '../../routes/(app)/settings/data/+page';

	let {
		tokens = $bindable(),
		onError,
	}: { tokens: ApiToken[]; onError: (message: string | null) => void } =
		$props();

	// A confirm, not an undo (errors.md): the row is deleted and the secret
	// cannot be reissued, and whatever the rider connected with it stops
	// working — one click used to do that in silence (#1759).
	async function revoke(entry: ApiToken) {
		const sure = await confirm(
			entry.app
				? {
						title: `Disconnect ${entry.name}?`,
						body: `${entry.name} stops reading your training at once. To use it again, connect it again from ${entry.name}.`,
						action: 'Disconnect',
					}
				: {
						title: `Revoke “${entry.name}”?`,
						body: 'Whatever you connected with it stops working, and the token cannot be shown again — you would create a new one.',
						action: 'Revoke',
					},
		);
		if (!sure) return;
		const res = await api<undefined>(`/api/tokens/${entry.id}`, {
			method: 'DELETE',
		});
		if (!res.ok) {
			onError(res.error.message);
			return;
		}
		onError(null);
		tokens = tokens.filter((t) => t.id !== entry.id);
		toasts.push(
			entry.app ? `Disconnected ${entry.name}.` : `Revoked “${entry.name}”.`,
		);
	}
</script>

{#if tokens.length > 0}
	<ul class="divide-frame divide-y">
		{#each tokens as entry (entry.id)}
			<li>
				<SettingRow label={entry.name}>
					{#snippet hint()}
						{[
							entry.app ? 'Connected app' : 'Token',
							entry.write && 'plans workouts',
							`created ${new Date(entry.createdAt).toLocaleDateString()}`,
							entry.lastUsedAt
								? `last used ${new Date(entry.lastUsedAt).toLocaleDateString()}`
								: 'never used',
						]
							.filter(Boolean)
							.join(' · ')}
					{/snippet}
					<button
						onclick={() => void revoke(entry)}
						class="btn btn-ghost btn-xs shrink-0"
						aria-label="{entry.app ? 'Disconnect' : 'Revoke'} {entry.name}"
					>
						{entry.app ? 'Disconnect' : 'Revoke'}
					</button>
				</SettingRow>
			</li>
		{/each}
	</ul>
{/if}
