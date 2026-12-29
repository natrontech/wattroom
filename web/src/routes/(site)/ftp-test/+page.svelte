<script lang="ts">
	import CtaBand from '#lib/site/CtaBand.svelte';
	import Faq from '#lib/site/Faq.svelte';
	import FtpCalculator from '#lib/site/FtpCalculator.svelte';
	import PageHero from '#lib/site/PageHero.svelte';
	import SectionHead from '#lib/site/SectionHead.svelte';
	import Seo from '#lib/site/Seo.svelte';
	import Steps from '#lib/site/Steps.svelte';
	import { FTP_TEST } from '#lib/site/seo.ts';
	import { RAMP, RAMP_TAKES } from '#lib/workout/ramp.ts';

	// "ramp test online", "ftp test", "ftp calculator" (#2995). Every number
	// is the ramp the app runs (RAMP — docs/SPEC.md's), never retyped here.
	const shown = 12;
	const bars = Array.from(
		{ length: shown },
		(_, i) => RAMP.startWatts + i * RAMP.stepWatts,
	);
	const top = bars[shown - 1];
	const warmup = RAMP.warmupSeconds / 60;
	const share = RAMP.ftpFraction * 100;

	const steps = [
		{
			title: 'Pair your trainer',
			body: `In Chrome or Edge. It holds an easy ${warmup}-minute warm-up.`,
		},
		{
			title: 'Keep the pedals turning',
			body: `The trainer sets the watts in ERG mode: ${RAMP.startWatts} W, then ${RAMP.stepWatts} W more every minute.`,
		},
		{
			title: 'Stop when you have to',
			body: 'The test sees your power fall and ends by itself. No button to reach for.',
		},
	];

	const faq = [
		{
			q: 'How long does the ramp test take?',
			a: `${RAMP_TAKES[0].toUpperCase()}${RAMP_TAKES.slice(1)}. Most riders stop somewhere between the seventh and the thirteenth step.`,
		},
		{
			q: 'Why 75 % of the best minute?',
			a: 'A ramp finds the last minute you can sustain, your maximal aerobic power. For most riders an hour’s best power sits between 72 and 77 % of it. The result is good to about ±5 %: very aerobic riders read low, punchy ones high.',
		},
		{
			q: 'Do I need a smart trainer?',
			a: 'For this test, yes: it holds each step for you. A heart-rate strap is optional and adds an estimate of your threshold heart rate.',
		},
		{
			q: 'What happens with the result?',
			a: 'It becomes your FTP if you accept it, and the test is saved as a ride.',
		},
	];
</script>

<Seo page={FTP_TEST} />

<PageHero
	eyebrow="Free online FTP test"
	title="Find your FTP with a ramp test in your browser"
	lede="A {warmup}-minute warm-up, then +{RAMP.stepWatts} W a minute until you cannot hold it. Your FTP is {share} % of your best minute. Free, {RAMP_TAKES}."
>
	<a href="/ramp" class="btn btn-primary btn-lg">Take the ramp test</a>
	<a href="#calculator" class="btn btn-secondary btn-lg">
		Calculate from a number
	</a>
</PageHero>

<section class="mx-auto mt-14 w-full max-w-6xl px-4 sm:mt-16 sm:px-6">
	<!-- The ramp itself: the warm-up, then a bar a minute with its watts. -->
	<div
		role="img"
		aria-label="The ramp: a warm-up, then a step up of {RAMP.stepWatts} W every minute"
	>
		<div class="flex h-56 items-end gap-1 sm:h-80 sm:gap-1.5">
			<div
				class="bg-z1 h-[22%] flex-[3] rounded-t-sm sm:rounded-t-md"
				aria-hidden="true"
			></div>
			{#each bars as w, i (w)}
				<div class="flex h-full flex-1 flex-col justify-end gap-1.5">
					<span
						class="num text-muted text-center text-sm font-semibold max-md:hidden"
					>
						{w}
					</span>
					<div
						class="rounded-t-sm sm:rounded-t-md"
						style="height: {(w / top) *
							88}%; background: var(--color-z{Math.min(
							7,
							2 + Math.floor(i / 2),
						)})"
					></div>
				</div>
			{/each}
		</div>
		<div
			class="text-muted border-frame flex justify-between gap-4 border-t pt-3 text-sm"
		>
			<span>{warmup} min warm-up</span>
			<span>+{RAMP.stepWatts} W a minute</span>
		</div>
	</div>
</section>

<section class="mx-auto mt-20 w-full max-w-6xl px-4 sm:mt-28 sm:px-6">
	<h2 class="sr-only">How it works</h2>
	<Steps items={steps} />
</section>

<section
	id="calculator"
	class="mx-auto mt-24 grid w-full max-w-6xl scroll-mt-8 items-center gap-10 px-4 sm:mt-36 sm:px-6 lg:grid-cols-[1fr_1.1fr]"
>
	<div>
		<SectionHead
			title="Already have a number?"
			lede="Work out your FTP and zones. Every WattRoom workout scales to it, so you ride the same one as friends far faster or slower than you."
		/>
		<a href="/group-workouts" class="btn-link link-standalone mt-4 text-sm">
			How group workouts work
		</a>
	</div>
	<FtpCalculator />
</section>

<div class="mt-24 sm:mt-36">
	<Faq items={faq} />
</div>

<CtaBand title="Know your number. Then bring your crew." />
