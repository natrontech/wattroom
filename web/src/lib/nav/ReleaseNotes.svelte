<script module lang="ts">
	/** An entry without its trailing "(#4786)": the number is for whoever wrote it. */
	export const said = (item: string) =>
		item.replace(/\s*\(#\d+(,\s*#\d+)*\)$/, '');
</script>

<script lang="ts">
	// One release's entries, for What's new and the release sheet: a list per
	// heading, each entry's first sentence in ink and the rest of it quiet, so
	// thirty of them can be skimmed.
	import MessageText from '#lib/chat/MessageText.svelte';
	import { headline, type Section } from '#lib/changelog.ts';
	import Fold from './Fold.svelte';

	let {
		sections,
		limit = Infinity,
	}: {
		sections: Section[];
		/** Entries a long section shows before it folds the rest. */
		limit?: number;
	} = $props();

	// Folding away one or two saves nobody anything.
	const shown = (items: string[]) =>
		items.length > limit + 2 ? limit : items.length;
</script>

<!-- Unkeyed on purpose: these are render-only lists whose content repeats.
     Keying by text crashed the page when one entry used `deploy/` twice in
     one line (each_key_duplicate). -->
{#snippet entries(items: string[])}
	<ul class="mt-2 space-y-3">
		{#each items as item}
			{@const text = said(item)}
			{@const lead = headline(text)}
			<li class="max-w-prose text-[15px] leading-relaxed">
				<MessageText text={lead} preview={false} />
				{#if lead.length < text.length}
					<span class="text-muted">
						<MessageText
							text={text.slice(lead.length).trim()}
							preview={false}
						/>
					</span>
				{/if}
			</li>
		{/each}
	</ul>
{/snippet}

<div class="space-y-6">
	{#each sections as section}
		{@const first = shown(section.items)}
		<div>
			<h3 class="eyebrow">{section.heading}</h3>
			{@render entries(section.items.slice(0, first))}
			{#if first < section.items.length}
				<Fold class="text-muted hover:text-ink mt-1">
					{#snippet summary()}
						{section.items.length - first} more
					{/snippet}
					{@render entries(section.items.slice(first))}
				</Fold>
			{/if}
		</div>
	{/each}
</div>
