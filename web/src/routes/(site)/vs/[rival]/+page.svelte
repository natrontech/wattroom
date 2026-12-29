<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import CompareTable from '#lib/site/CompareTable.svelte';
	import CtaBand from '#lib/site/CtaBand.svelte';
	import PageHero from '#lib/site/PageHero.svelte';
	import SectionHead from '#lib/site/SectionHead.svelte';
	import Seo from '#lib/site/Seo.svelte';
	import { RIVALS } from '#lib/site/rivals.ts';
	import { article, versusPage } from '#lib/site/seo.ts';

	// WattRoom beside one rival (#2995): a disclosure, their best case made
	// fairly, and sources for every claim about them.
	let { data } = $props();
	const r = $derived(data.rival);
	const page = $derived(versusPage(r.slug, r.name));
	const picks = $derived([
		{ name: r.name, reasons: r.pickThem, ours: false },
		{ name: 'WattRoom', reasons: r.pickUs, ours: true },
	]);
</script>

<Seo {page} ld={[article(page)]} />

<PageHero
	eyebrow="An honest comparison from the people who make WattRoom"
	title="WattRoom vs {r.name}"
	lede={r.summary}
>
	<a href="/login" class="btn btn-primary btn-lg">Try WattRoom free</a>
	<a href={r.url} class="btn btn-secondary btn-lg" rel="nofollow">
		Visit {r.name}
	</a>
</PageHero>

<section
	class="mx-auto mt-24 grid w-full max-w-6xl gap-x-16 gap-y-16 px-4 sm:mt-28 sm:px-6 md:grid-cols-2"
>
	{#each picks as pick (pick.name)}
		<div>
			<SectionHead title="Pick {pick.name} if…" />
			<ul class="divide-frame mt-6 divide-y">
				{#each pick.reasons as reason (reason)}
					<li class="flex gap-3.5 py-3.5">
						<Check
							size={20}
							class="mt-0.5 shrink-0 {pick.ours ? 'text-neon' : 'text-muted'}"
						/>
						{reason}
					</li>
				{/each}
			</ul>
		</div>
	{/each}
</section>

<section class="mx-auto mt-24 w-full max-w-6xl px-4 sm:mt-36 sm:px-6">
	<SectionHead title="Side by side" />
	<div class="mt-10">
		<CompareTable rivals={[r]} />
	</div>
</section>

<section
	class="mx-auto mt-24 grid w-full max-w-6xl gap-x-10 gap-y-6 px-4 sm:mt-36 sm:px-6 lg:grid-cols-[1fr_2fr]"
>
	<SectionHead title="Sources" aside />
	<div>
		<ul class="divide-frame border-frame divide-y border-y">
			{#each r.sources as s (s.url)}
				<li>
					<a href={s.url} class="block py-3.5 hover:underline">{s.label}</a>
				</li>
			{/each}
		</ul>
		<p class="text-muted mt-4 text-sm leading-relaxed">
			Something changed?
			<a
				href="https://github.com/natrontech/wattroom/issues"
				class="btn-link whitespace-nowrap"
			>
				Tell us on GitHub
			</a>. {r.name} is a trademark of its owner. WattRoom is not affiliated with
			{r.name}.
		</p>
		<ul class="mt-8 flex flex-wrap gap-3">
			{#each RIVALS.filter((o) => o.slug !== r.slug) as o (o.slug)}
				<li>
					<a href="/vs/{o.slug}" class="btn btn-secondary">
						WattRoom vs {o.name}
					</a>
				</li>
			{/each}
			<li>
				<a href="/zwift-alternative" class="btn btn-secondary">
					Every alternative at once
				</a>
			</li>
		</ul>
	</div>
</section>

<CtaBand />
