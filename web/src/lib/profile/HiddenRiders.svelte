<script lang="ts">
	// The riders you hid (#3202), and the way back for each. Hiding happens
	// from a rider — their card or their menu — so this list is the one place
	// the whole of it is seen, and the undo that outlives the toast.
	import Avatar from '#lib/components/Avatar.svelte';
	import Banner from '#lib/components/Banner.svelte';
	import SettingsSection from '#lib/components/SettingsSection.svelte';
	import { hiddenRiders } from '#lib/hidden-riders.svelte.ts';

	void hiddenRiders.load();
</script>

<SettingsSection
	title="Hidden riders"
	hint="They cannot message, poke, cheer or befriend you, nor you them. They are not told. You still ride together in a crew you share."
	testid="hidden-riders"
>
	{#if hiddenRiders.error}
		<div class="py-3.5">
			<Banner tone="error">
				{hiddenRiders.error}
				{#snippet action()}
					<button
						onclick={() => void hiddenRiders.load()}
						class="btn-link text-xs"
					>
						Retry
					</button>
				{/snippet}
			</Banner>
		</div>
	{:else if hiddenRiders.list === null}
		<p class="text-muted py-3.5 text-[13px]">Loading…</p>
	{:else if hiddenRiders.list.length === 0}
		<p class="text-muted py-3.5 text-sm">
			Nobody. You hide a rider from the menu on their name.
		</p>
	{:else}
		{#each hiddenRiders.list as rider (rider.id)}
			<div class="setting-row">
				<div class="flex min-w-0 items-center gap-3">
					<Avatar name={rider.name} avatarUrl={rider.avatarUrl} size={32} />
					<div class="min-w-0">
						<p class="truncate text-sm font-medium" title={rider.name}>
							{rider.name}
						</p>
						<p class="text-muted text-[13px]">
							Hidden {new Date(rider.since).toLocaleDateString()}
						</p>
					</div>
				</div>
				<button
					onclick={() => void hiddenRiders.show(rider.id, rider.name)}
					class="btn btn-secondary btn-xs shrink-0"
					aria-label="Show {rider.name} again"
				>
					Show again
				</button>
			</div>
		{/each}
	{/if}
</SettingsSection>
