<script lang="ts">
	// The picker (#878): a grid over the composer, in a text channel and in a DM
	// alike. It opens on what is trending so the common case — mid-ride, one
	// hand, three seconds — costs no typing at all (ux.md); the search box is for
	// when you know what you want.
	//
	// Picking posts the GIF's URL as an ordinary message, which MessageText
	// then renders as the GIF (#279). Nothing here knows how chat sends.
	import RotateCw from '@lucide/svelte/icons/rotate-cw';
	import Search from '@lucide/svelte/icons/search';
	import Banner from '#lib/components/Banner.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import { focusTrap } from '#lib/components/focus-trap.ts';
	import { keyboardDown } from '#lib/chat/textarea.ts';
	import { searchGifs, type Gif } from './gifs';

	let { onPick, onClose }: { onPick: (gif: Gif) => void; onClose: () => void } =
		$props();

	let query = $state('');
	let results = $state<Gif[]>([]);
	let next = $state<string | undefined>(undefined);
	let loading = $state(true);
	let loadingMore = $state(false);
	let error = $state<string | null>(null);

	// Which search is the current question: a slow "ca" must not land on top
	// of a fast "cat" (the pattern account.svelte.ts uses for /api/me).
	let generation = 0;

	async function run(term: string) {
		const mine = ++generation;
		loading = true;
		error = null;
		const res = await searchGifs(term);
		if (mine !== generation) return;
		loading = false;
		if (res.ok) {
			results = res.data.results;
			next = res.data.next;
		} else {
			error = res.error.message;
		}
	}

	async function more() {
		if (!next || loadingMore) return;
		const mine = generation;
		loadingMore = true;
		const res = await searchGifs(query, next);
		loadingMore = false;
		if (mine !== generation) return;
		if (res.ok) {
			results = [...results, ...res.data.results];
			next = res.data.next;
		} else {
			error = res.error.message;
		}
	}

	// A search per keystroke would spend the SERVER's hourly Giphy budget on
	// one word — the quota is shared by every rider, not per account (#909).
	// 600ms is a typing pause, not a lag.
	let debounce: ReturnType<typeof setTimeout> | undefined;
	function typed(term: string) {
		query = term;
		clearTimeout(debounce);
		debounce = setTimeout(() => void run(term), 600);
	}

	void run('');

	// Anywhere but here closes it — the composer stays one click away.
	function outside(node: HTMLElement) {
		const onDown = (event: PointerEvent) => {
			if (!node.contains(event.target as Node | null)) onClose();
		};
		document.addEventListener('pointerdown', onDown, true);
		return () => document.removeEventListener('pointerdown', onDown, true);
	}

	// Tiles are laid out in columns, so the skeleton is too — a grid of equal
	// boxes would jump into a ragged one the moment results land. The columns
	// are sized by WIDTH, not counted: the same picker opened in a room's
	// narrow side panel and on the full-width chat page, and two columns of
	// 420px there made one GIF the whole grid.
	const SKELETON_HEIGHTS = [96, 132, 112, 84, 120, 100];
</script>

<svelte:window onkeydown={(event) => event.key === 'Escape' && onClose()} />

<div
	{@attach outside}
	use:focusTrap
	{@attach keyboardDown}
	role="dialog"
	aria-label="Pick a GIF"
	tabindex="-1"
	class="panel panel-flush absolute right-4 bottom-full left-4 z-20 mb-1 flex max-h-80 flex-col overflow-hidden shadow-xl shadow-black/25 sm:right-5 sm:left-5"
>
	<!-- The ring is the field's; the box inside draws none of its own. -->
	<label
		class="bg-ink/6 ring-ink/10 has-[input:focus]:ring-ink/55 m-2 flex items-center gap-2 rounded px-3 ring-1 has-[input:focus]:ring-2"
	>
		<Search size={16} class="text-muted shrink-0" />
		<input
			value={query}
			oninput={(event) => typed(event.currentTarget.value)}
			maxlength="50"
			placeholder="Search GIFs"
			aria-label="Search GIFs"
			class="placeholder:text-muted min-w-0 flex-1 border-0 bg-transparent py-2 text-sm outline-none! pointer-coarse:py-2.5"
		/>
	</label>

	<div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2">
		{#if loading}
			<div class="columns-[8rem] gap-2">
				{#each SKELETON_HEIGHTS as height, i (i)}
					<div
						class="skeleton mb-2 rounded"
						style="height: {height}px"
						aria-hidden="true"
					></div>
				{/each}
			</div>
		{:else if error}
			<Banner tone="error">
				{error}
				{#snippet action()}
					<button
						onclick={() => void run(query)}
						class="btn btn-secondary btn-xs"
					>
						<RotateCw size={12} /> Retry
					</button>
				{/snippet}
			</Banner>
		{:else if results.length === 0}
			<EmptyState>
				{query.trim()
					? `Nothing for “${query.trim()}”.`
					: 'Nothing is trending right now. Try a search.'}
			</EmptyState>
		{:else}
			<div class="columns-[8rem] gap-2">
				{#each results as gif (gif.id)}
					<button
						onclick={() => onPick(gif)}
						title={gif.alt}
						aria-label="Send {gif.alt || 'this GIF'}"
						class="ring-ink/10 focus-visible:ring-neon hover:ring-neon mb-2 block w-full cursor-pointer break-inside-avoid overflow-hidden rounded ring-1 focus-visible:ring-2"
					>
						<img
							src={gif.preview}
							alt={gif.alt}
							width={gif.width || undefined}
							height={gif.height || undefined}
							loading="lazy"
							onerror={() => (results = results.filter((g) => g !== gif))}
							class="block h-auto w-full"
						/>
					</button>
				{/each}
			</div>
			{#if next}
				<button
					onclick={() => void more()}
					disabled={loadingMore}
					class="btn btn-secondary btn-xs w-full"
				>
					{loadingMore ? 'Loading…' : 'More GIFs'}
				</button>
			{/if}
		{/if}
	</div>

	<!-- Giphy's terms require the credit, and it says where a bad GIF came
	     from without a settings page to explain it. ponytail: their guidelines
	     want the official mark; the wordmark asset is a follow-up (#909). -->
	<p class="text-muted border-frame border-t px-3 py-1.5 text-xs">
		Powered by GIPHY
	</p>
</div>
