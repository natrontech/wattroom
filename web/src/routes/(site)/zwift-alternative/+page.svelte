<script lang="ts">
	import CompareTable from '#lib/site/CompareTable.svelte';
	import CtaBand from '#lib/site/CtaBand.svelte';
	import Faq from '#lib/site/Faq.svelte';
	import PageHero from '#lib/site/PageHero.svelte';
	import Screen from '#lib/site/Screen.svelte';
	import SectionHead from '#lib/site/SectionHead.svelte';
	import Seo from '#lib/site/Seo.svelte';
	import { RIVALS } from '#lib/site/rivals.ts';
	import { article, ZWIFT_ALTERNATIVE } from '#lib/site/seo.ts';

	// The hub for "zwift alternative" (#2995). What ranks for it is honest
	// comparison: a table, dated prices, sources, and saying plainly when
	// another app is the better pick. Every rival fact lives in rivals.ts.
	const others = [
		{
			name: 'Rouvy',
			url: 'https://rouvy.com/',
			line: 'Real-route video you ride through; part of Zwift since April 2026.',
			source:
				'https://www.dcrainmaker.com/2026/04/zwift-acquires-rouvy-including-fulgaz.html',
		},
		{
			name: 'TrainingPeaks Virtual',
			url: 'https://www.trainingpeaks.com/virtual/',
			line: 'Virtual group rides, included with a TrainingPeaks Premium plan.',
		},
		{
			name: 'Wahoo SYSTM',
			url: 'https://eu.wahoofitness.com/systm',
			line: 'Structured training plans and video workouts from Wahoo.',
		},
		{
			name: 'icTrainer',
			url: 'https://ictrainer.de/en/',
			line: 'A German training app with built-in video calls for groups.',
		},
		{
			name: 'Auuki',
			url: 'https://github.com/dvmarinoff/Auuki',
			line: 'Open source, in the browser, for riding a workout on your own.',
		},
		{
			name: 'dundring',
			url: 'https://github.com/sivertschou/dundring',
			line: 'Open source, in the browser, group sessions with live data — no voice.',
		},
	];

	const not = [
		{
			name: 'An open world',
			line: 'You ride the roads you pick, with your crew on them.',
		},
		{
			name: 'A racing scene',
			line: 'Races happen inside your crew, not on a public calendar.',
		},
		{
			name: 'A coach',
			line: 'There is a library and an editor, but no adaptive plan.',
		},
		{
			name: 'An iPhone app',
			line: 'Safari cannot reach a trainer. Join the call from the phone, ride from a laptop.',
		},
	];

	const faq = [
		{
			q: 'Is WattRoom really free?',
			a: 'Yes. No subscription, no trial, no paid tier. It is open source under the AGPL, and anyone can run their own server.',
		},
		{
			q: 'Can I bring my Zwift workouts?',
			a: 'Yes: import your .zwo files, and .erg files from other apps, in the workout editor.',
		},
		{
			q: 'Is there racing?',
			a: 'Yes, inside your crew: a Race, Last Light or Wheelrace on one of your roads, on W/kg, with the wheel ahead sheltering you and results per Category.',
		},
		{
			q: 'Does my trainer work?',
			a: 'If it speaks Bluetooth FTMS, as most current smart trainers do, and you use Chrome or Edge on a computer or an Android phone, or the desktop app.',
		},
		{
			q: 'Can I use WattRoom and Zwift together?',
			a: 'Not on the same trainer at the same time: one app controls it. Plenty of crews race on Zwift and do their workouts on WattRoom.',
		},
	];
</script>

<Seo page={ZWIFT_ALTERNATIVE} ld={[article(ZWIFT_ALTERNATIVE)]} />

<PageHero
	eyebrow="A free Zwift alternative"
	title="Your roads in 3D, your crew in your ear"
	lede="A space for your crew with voice built in, ERG workouts on everyone’s own FTP, races on W/kg and games. No subscription, no install."
/>

<section class="mx-auto mt-14 w-full max-w-6xl px-4 sm:mt-16 sm:px-6">
	<Screen
		name="world-ghost"
		eager
		width={1440}
		height={900}
		alt="A free ride on a valley road in the 3D world: the rider’s see-through ghost from an earlier ride just up the road, its day named on the profile below, and Easier and Harder in the bar at the bottom"
	/>
</section>

<section class="mx-auto mt-24 w-full max-w-6xl px-4 sm:mt-36 sm:px-6">
	<SectionHead title="Next to Zwift, TrainerRoad and MyWhoosh" />
	<div class="mt-10">
		<CompareTable rivals={RIVALS} />
	</div>
	<details class="mt-4">
		<summary class="text-muted hover:text-ink cursor-pointer py-1 text-sm">
			Sources
		</summary>
		<ul class="mt-2 flex flex-col text-sm">
			{#each RIVALS.flatMap((r) => r.sources) as s (s.url)}
				<li>
					<a
						href={s.url}
						class="text-muted hover:text-ink block py-1.5 hover:underline"
					>
						{s.label}
					</a>
				</li>
			{/each}
		</ul>
		<p class="text-muted mt-3 max-w-2xl text-xs">
			Zwift, TrainerRoad and MyWhoosh are trademarks of their owners. WattRoom
			is not affiliated with any of them.
		</p>
	</details>
	<ul class="mt-8 flex flex-wrap gap-3">
		{#each RIVALS as r (r.slug)}
			<li>
				<a href="/vs/{r.slug}" class="btn btn-secondary">
					WattRoom vs {r.name}
				</a>
			</li>
		{/each}
	</ul>
</section>

<section
	class="mx-auto mt-24 grid w-full max-w-6xl gap-x-16 gap-y-20 px-4 sm:mt-36 sm:px-6 lg:grid-cols-2"
>
	<div>
		<SectionHead title="What WattRoom is not" />
		<ul class="divide-frame mt-6 divide-y">
			{#each not as n (n.name)}
				<li class="py-3.5">
					<p class="font-medium">{n.name}</p>
					<p class="text-muted text-sm">{n.line}</p>
				</li>
			{/each}
		</ul>
	</div>
	<div>
		<SectionHead title="Other apps to know" />
		<ul class="divide-frame mt-6 divide-y">
			{#each others as o (o.url)}
				<li class="py-3.5">
					<a href={o.url} class="font-medium hover:underline" rel="nofollow">
						{o.name}
					</a>
					<p class="text-muted text-sm">
						{o.line}
						{#if o.source}
							<a href={o.source} class="btn-link">Source</a>
						{/if}
					</p>
				</li>
			{/each}
		</ul>
	</div>
</section>

<div class="mt-24 sm:mt-36">
	<Faq items={faq} />
</div>

<CtaBand />
