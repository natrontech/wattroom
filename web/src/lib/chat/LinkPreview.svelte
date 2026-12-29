<script lang="ts">
	import Link2 from '@lucide/svelte/icons/link-2';
	import { cardFor, knownCard, unfurl } from './unfurl';

	// Every link gets a card (#866, ADR-0031) — YouTube and Spotify from their
	// own oEmbed, everything else from the server, which is the only thing
	// allowed to read a page that is not ours. The card stands from the first
	// paint, at one height, with what the URL itself says; the answer fills in
	// the title and the picture. Nothing found, or no answer: it stays the
	// link's host and path. It never appears late and never goes, because
	// either moves the line somebody is reading (#3734).
	let { url }: { url: string } = $props();

	const link = $derived(cardFor(url));
	let asked = $state<{
		url: string;
		card: Awaited<ReturnType<typeof unfurl>>;
	}>();
	const card = $derived(
		knownCard(url) ?? (asked?.url === url ? asked.card : null),
	);
	const title = $derived(card?.title || link.host);

	// A picture gets one more try: a screenful of them spends the server's
	// ration, which is full again a moment later.
	const RETRY_MS = 3000;
	let tries = $state(0);
	let drawn = $state(false);
	const thumb = $derived(
		card?.thumb && tries < 2
			? card.thumb + (tries ? `&try=${tries}` : '')
			: null,
	);
	let again: ReturnType<typeof setTimeout> | undefined;
	$effect(() => () => clearTimeout(again));

	/** Asks once the line is a screen away, not for the whole log at once. */
	function whenNear(node: HTMLElement) {
		const ask = url;
		if (knownCard(ask) !== undefined) return;
		const watch = new IntersectionObserver(
			([entry]) => {
				if (!entry.isIntersecting) return;
				watch.disconnect();
				void unfurl(ask).then((found) => (asked = { url: ask, card: found }));
			},
			{ root: node.closest('[role="log"]'), rootMargin: '100% 0px' },
		);
		watch.observe(node);
		return () => watch.disconnect();
	}
</script>

<!-- `whitespace-normal`: the line around it is pre-wrap (#2642), which drew
     the template's own spaces between the card's rows as blank lines. -->
<a
	href={url}
	target="_blank"
	rel="noopener noreferrer"
	title={url}
	{@attach whenNear}
	data-testid="link-card"
	class="bg-ink/5 hover:bg-ink/8 mt-1.5 flex h-16 w-full max-w-sm items-stretch overflow-hidden rounded-lg whitespace-normal transition-colors"
>
	<span
		class="bg-ink/6 text-muted relative grid w-20 shrink-0 place-items-center overflow-hidden"
	>
		<Link2 size={18} />
		{#if thumb}
			{#key thumb}
				<img
					src={thumb}
					alt=""
					onload={() => (drawn = true)}
					onerror={() => {
						drawn = false;
						again = setTimeout(() => (tries += 1), tries ? 0 : RETRY_MS);
					}}
					class="absolute inset-0 h-full w-full object-cover transition-opacity {drawn
						? ''
						: 'opacity-0'}"
				/>
			{/key}
		{/if}
	</span>
	<span class="flex min-w-0 flex-1 flex-col justify-center px-3">
		<span class="truncate text-[13px] leading-5 font-medium">
			{title}
		</span>
		<!-- Where it goes, always: the title is whatever the page says. -->
		<span class="text-muted truncate text-xs leading-4">
			{title === link.host ? link.path : link.host}
		</span>
		{#if card?.description}
			<span class="text-muted truncate text-xs leading-4">
				{card.description}
			</span>
		{/if}
	</span>
</a>
