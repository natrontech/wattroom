<script lang="ts">
	import Bike from '@lucide/svelte/icons/bike';
	import Check from '@lucide/svelte/icons/check';
	import Gauge from '@lucide/svelte/icons/gauge';
	import HeartPulse from '@lucide/svelte/icons/heart-pulse';
	import Minus from '@lucide/svelte/icons/minus';
	import X from '@lucide/svelte/icons/x';
	import CtaBand from '#lib/site/CtaBand.svelte';
	import Faq from '#lib/site/Faq.svelte';
	import PageHero from '#lib/site/PageHero.svelte';
	import Screen from '#lib/site/Screen.svelte';
	import SectionHead from '#lib/site/SectionHead.svelte';
	import Seo from '#lib/site/Seo.svelte';
	import { SMART_TRAINER_APP } from '#lib/site/seo.ts';

	// "smart trainer app free", "erg mode app", "zwift chromebook" (#2995).
	// The browser matrix is ADR-0004's decision, said honestly: where Web
	// Bluetooth is missing, it is missing.
	const where: {
		place: string;
		state: 'yes' | 'partly' | 'no';
		note: string;
	}[] = [
		{
			place: 'Chrome or Edge',
			state: 'yes',
			note: 'On Windows and macOS.',
		},
		{
			place: 'Chrome on Android',
			state: 'yes',
			note: 'On a phone or a tablet.',
		},
		{
			place: 'The desktop app',
			state: 'yes',
			note: 'On macOS, Windows and Linux.',
		},
		{
			place: 'Chrome on a Chromebook',
			state: 'partly',
			note: 'It has Web Bluetooth. Tell us how your trainer does.',
		},
		{
			place: 'Chrome on Linux',
			state: 'partly',
			note: 'Web Bluetooth is still behind a flag.',
		},
		{
			place: 'iPhone and iPad',
			state: 'no',
			note: 'Join the crew and the call; ride from a laptop.',
		},
		{
			place: 'Firefox and Safari',
			state: 'no',
			note: 'Neither has Web Bluetooth.',
		},
	];

	const pairs = [
		{
			icon: Bike,
			title: 'Smart trainers',
			body: 'Any that speak Bluetooth FTMS, as most current ones do. ERG mode holds your watts, a free ride a grade or your watts.',
		},
		{
			icon: HeartPulse,
			title: 'Heart rate',
			body: 'Any Bluetooth strap or armband.',
		},
		{
			icon: Gauge,
			title: 'Power and cadence',
			body: 'Pedals, cranks and hub sensors, if you trust them more than the trainer.',
		},
	];

	const faq = [
		{
			q: 'Do I have to install anything?',
			a: 'No. Chrome and Edge talk to Bluetooth devices themselves, so you open the page, click Pair and pick your trainer.',
		},
		{
			q: 'Does my trainer work?',
			a: 'If other apps control it over Bluetooth FTMS, very likely. Older Wahoo KICKRs from before FTMS do not work yet, and the browser cannot do ANT+.',
		},
		{
			q: 'What is ERG mode?',
			a: 'The trainer sets the resistance so you ride at a given wattage, whatever your cadence.',
		},
		{
			q: 'What if my cadence collapses in ERG?',
			a: 'WattRoom sees it and releases the target for a moment, so you can spin back up.',
		},
		{
			q: 'Can my phone be a second screen?',
			a: 'Yes. It shows everyone’s numbers, the chat and the voice channel while the laptop runs the trainer, or works as the remote for your ride.',
		},
	];
</script>

<Seo page={SMART_TRAINER_APP} />

<PageHero
	eyebrow="A free smart trainer app"
	title="Your smart trainer, straight from the browser"
	lede="Pair it in Chrome or Edge and ride workouts in ERG mode, alone or with your crew in a voice channel. No install, no subscription."
/>

<section class="mx-auto mt-14 w-full max-w-6xl px-4 sm:mt-16 sm:px-6">
	<Screen
		name="world-blocks"
		eager
		width={1440}
		height={900}
		alt="A workout ridden on a valley road in the 3D world: the next block painted across the road with its name and target; the watts and the warm-up’s clock above, the workout’s graph below"
	/>
</section>

<section class="mx-auto mt-20 w-full max-w-6xl px-4 sm:mt-28 sm:px-6">
	<h2 class="sr-only">What pairs</h2>
	<ul class="grid gap-10 md:grid-cols-3">
		{#each pairs as p (p.title)}
			<li>
				<p.icon size={22} class="text-neon" />
				<h3 class="mt-4 text-lg font-semibold">{p.title}</h3>
				<p class="text-muted mt-1.5">{p.body}</p>
			</li>
		{/each}
	</ul>
</section>

<section
	class="mx-auto mt-24 grid w-full max-w-6xl items-center gap-x-16 gap-y-12 px-4 sm:mt-36 sm:px-6 lg:grid-cols-[1fr_18rem]"
>
	<div>
		<SectionHead
			title="Where it runs"
			lede="Chrome or Edge, on a laptop or an Android phone. A web page reaches a trainer over Web Bluetooth, and not every browser has it."
		/>
		<ul class="divide-frame border-frame mt-10 divide-y border-y">
			{#each where as w (w.place)}
				<li
					class="grid grid-cols-[1.25rem_1fr] items-center gap-x-4 py-3.5 sm:grid-cols-[1.25rem_1fr_1.4fr]"
				>
					<span
						role="img"
						aria-label={w.state === 'yes'
							? 'Works'
							: w.state === 'partly'
								? 'Partly'
								: 'No trainer'}
					>
						{#if w.state === 'yes'}
							<Check size={20} class="text-neon" />
						{:else if w.state === 'partly'}
							<Minus size={20} class="text-muted" />
						{:else}
							<X size={20} class="text-muted" />
						{/if}
					</span>
					<span class="font-medium">{w.place}</span>
					<span class="text-muted text-sm max-sm:col-start-2">{w.note}</span>
				</li>
			{/each}
		</ul>
	</div>
	<Screen
		name="phone-remote"
		width={375}
		height={812}
		narrow
		alt="A phone as the rider’s remote during a workout: End ride at the top, what the big screen shows, Camera and Photo, then +1 min, Pause and Skip; and the target in big figures over Easier and Harder under the thumb"
		caption="Your phone as the remote, while the laptop runs the trainer."
	/>
</section>

<div class="mt-24 sm:mt-36">
	<Faq items={faq} />
</div>

<CtaBand title="Pair it and ride." />
