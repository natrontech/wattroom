<script lang="ts">
	// Your reaction set (#2722; the crew's until then, ADR-0013): up to
	// MaxCheers drawn icons or emoji — the first four your mid-ride buttons,
	// all of them first in the chat's picker, in every crew and DM. A crew's
	// own emoji stay in the full picker: they mean something in one crew only.
	import Plus from '@lucide/svelte/icons/plus';
	import { account } from '#lib/account.svelte.ts';
	import CheerIcon from '#lib/components/CheerIcon.svelte';
	import SettingsSection from '#lib/components/SettingsSection.svelte';
	import EmojiPicker from '#lib/emoji/EmojiPicker.svelte';
	import { CHEER_ICONS } from '#lib/icons.ts';
	import { MaxCheers } from '#lib/protocol.ts';
	import { toasts } from '#lib/toast.svelte.ts';

	let adder = $state<HTMLButtonElement | null>(null);
	let picking = $state(false);
	let busy = $state(false);

	const cheers = $derived(account.cheers);
	const full = $derived(cheers.length >= MaxCheers);
	// The curated icons, then every emoji the set holds — pressed, so a tap
	// takes one out.
	const palette = $derived([
		...Object.keys(CHEER_ICONS),
		...cheers.filter((c) => !(c in CHEER_ICONS)),
	]);

	async function save(next: string[]) {
		busy = true;
		const refusal = await account.setCheers(next);
		busy = false;
		if (refusal) toasts.push(refusal.message, { tone: 'error' });
	}

	function toggleCheer(key: string) {
		if (cheers.includes(key)) void save(cheers.filter((c) => c !== key));
		else if (!full) void save([...cheers, key]);
	}
</script>

<SettingsSection title="Reactions">
	<div class="py-4">
		<p class="text-muted text-[13px]">
			<span class="num text-ink">{cheers.length}</span> of {MaxCheers} picked. The
			first four are your buttons on a ride.
		</p>
		<div class="mt-3 flex flex-wrap items-center gap-1">
			{#each palette as key (key)}
				{@const pressed = cheers.includes(key)}
				<button
					type="button"
					aria-pressed={pressed}
					aria-label={key}
					title={pressed ? `Remove ${key}` : full ? 'The set is full' : key}
					onclick={() => toggleCheer(key)}
					disabled={busy || (!pressed && full)}
					class="icon-btn pointer-coarse:h-11 pointer-coarse:w-11 {pressed
						? 'bg-neon/25 text-ink'
						: 'text-muted hover:text-ink hover:bg-ink/8'}"
				>
					<CheerIcon cheer={key} size={20} />
				</button>
			{/each}
			<button
				type="button"
				bind:this={adder}
				onclick={() => (picking = !picking)}
				disabled={busy || full}
				aria-label="add an emoji to your reactions"
				title={full ? 'The set is full' : 'Add an emoji'}
				class="icon-btn bg-ink/8 hover:bg-ink/14 text-muted hover:text-ink pointer-coarse:h-11 pointer-coarse:w-11"
			>
				<Plus size={18} />
			</button>
			{#if picking && adder}
				<EmojiPicker
					anchor={adder}
					onPick={(key) => {
						picking = false;
						if (!cheers.includes(key)) toggleCheer(key);
					}}
					onClose={() => (picking = false)}
				/>
			{/if}
		</div>
		<button
			onclick={() => void save([])}
			disabled={busy}
			class="btn btn-ghost btn-xs mt-2 -ml-3"
		>
			Reset to the base set
		</button>
	</div>
</SettingsSection>
