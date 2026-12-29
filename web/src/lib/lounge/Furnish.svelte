<script lang="ts">
	// Furnishing the room: anyone in the crew pays from their own Batzen and it
	// goes up for everyone. What the crew owns stays free to swap.
	import Banner from '#lib/components/Banner.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import { api } from '#lib/api.ts';
	import { ITEM_NAMES, SLOTS, type ShopItem } from '#lib/lounge/furnish.ts';

	let {
		crew,
		owned,
		picks,
		shop,
		togetherSec = 0,
		onclose,
		onchange,
	}: {
		crew: string;
		owned: string[];
		picks: Record<string, string>;
		shop: Record<string, ShopItem>;
		/** The crew's time together in voice, which unlocks some things. */
		togetherSec?: number;
		onclose: () => void;
		onchange: () => void;
	} = $props();

	let balance = $state<number | null>(null);
	let error = $state('');
	let busy = $state(false);

	async function loadBalance() {
		const res = await api<{ balance: number }>('/api/me/wallet');
		if (res.ok) balance = res.data.balance;
	}
	void loadBalance();

	const items = (slot: string) =>
		Object.keys(shop)
			.filter((id) => shop[id].slot === slot)
			.sort();

	async function done(res: {
		ok: boolean;
		error?: { message: string };
	}): Promise<void> {
		busy = false;
		error = res.ok ? '' : (res.error?.message ?? '');
		if (res.ok) {
			onchange();
			void loadBalance();
		}
	}

	async function buy(id: string) {
		busy = true;
		await done(
			await api(`/api/crews/${crew}/room/items/${id}`, { method: 'POST' }),
		);
	}

	async function pick(slot: string, item: string) {
		busy = true;
		await done(
			await api(`/api/crews/${crew}/room/picks`, {
				method: 'PUT',
				json: { slot, item },
			}),
		);
	}

	const option =
		'flex min-h-14 flex-col items-start justify-center gap-0.5 rounded-lg px-3 py-2 text-left transition-colors disabled:opacity-50';
</script>

{#snippet tile(name: string, note: string)}
	<span class="block text-sm leading-tight font-medium break-words">
		{name}
	</span>
	<span class="text-muted num block text-xs">{note}</span>
{/snippet}

<Modal label="Furnish the lounge" {onclose} class="max-w-xl">
	<div class="flex flex-wrap items-baseline justify-between gap-x-4">
		<h2 class="section-title">Furnish the lounge</h2>
		{#if balance !== null}
			<p class="text-muted text-sm">
				<span class="num text-ink font-semibold">{balance}</span> Batzen
			</p>
		{/if}
	</div>
	<p class="text-muted mt-1 text-[13px]">
		You pay, your whole crew gets it. Hours together in voice unlock some for
		free: <span class="num">{Math.floor(togetherSec / 3600)} h</span> so far.
	</p>
	<div class="mt-5 grid gap-5">
		{#each SLOTS as { slot, name } (slot)}
			<section>
				<h3 class="mb-2 text-sm font-semibold">{name}</h3>
				<div class="grid grid-cols-2 gap-2 sm:grid-cols-5">
					<button
						type="button"
						disabled={busy}
						onclick={() => void pick(slot, '')}
						aria-pressed={!picks[slot]}
						class="{option} {picks[slot]
							? 'bg-ink/5 hover:bg-ink/10'
							: 'bg-ink/20'}"
					>
						{@render tile('As it came', picks[slot] ? 'Yours' : 'In place')}
					</button>
					{#each items(slot) as id (id)}
						{#if owned.includes(id)}
							<button
								type="button"
								disabled={busy}
								onclick={() => void pick(slot, id)}
								aria-pressed={picks[slot] === id}
								class="{option} {picks[slot] === id
									? 'bg-ink/20'
									: 'bg-ink/5 hover:bg-ink/10'}"
							>
								{@render tile(
									ITEM_NAMES[id],
									picks[slot] === id ? 'In place' : 'Yours',
								)}
							</button>
						{:else if shop[id].hours}
							<span
								class="{option} opacity-60"
								title="Unlocks with time together in voice, for free"
							>
								{@render tile(ITEM_NAMES[id], `${shop[id].hours} h together`)}
							</span>
						{:else}
							<button
								type="button"
								disabled={busy}
								onclick={() => void buy(id)}
								class="{option} bg-ink/5 hover:bg-ink/10"
							>
								{@render tile(ITEM_NAMES[id], `${shop[id].price} Batzen`)}
							</button>
						{/if}
					{/each}
				</div>
			</section>
		{/each}
	</div>
	{#if error}
		<div class="mt-4"><Banner tone="error">{error}</Banner></div>
	{/if}
</Modal>
