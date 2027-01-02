<script lang="ts">
	import Code from '@lucide/svelte/icons/code';
	import Headphones from '@lucide/svelte/icons/headphones';
	import Shield from '@lucide/svelte/icons/shield';
	import Zap from '@lucide/svelte/icons/zap';
	import LandingHero from '#lib/brand/LandingHero.svelte';
	import { account } from '#lib/account.svelte.ts';
	import { goto } from '$app/navigation';
	import { shellVersion } from '#lib/desktop.ts';
	import CompareTable from '#lib/site/CompareTable.svelte';
	import CtaBand from '#lib/site/CtaBand.svelte';
	import Faq from '#lib/site/Faq.svelte';
	import FtpSlider from '#lib/site/FtpSlider.svelte';
	import GameModeCards from '#lib/site/GameModeCards.svelte';
	import Screen from '#lib/site/Screen.svelte';
	import SectionHead from '#lib/site/SectionHead.svelte';
	import Seo from '#lib/site/Seo.svelte';
	import SprintGame from '#lib/site/SprintGame.svelte';
	import { live } from '#lib/site/live.svelte.ts';
	import { RIVALS } from '#lib/site/rivals.ts';
	import { LANDING, siteGraph } from '#lib/site/seo.ts';

	// The public face of wattroom.ch (#111, #2995), prerendered (ADR-0061).
	// The server sends a request carrying a session to /enter before this page
	// is served; a rider reaches it only by a client navigation, and goes the
	// same way. The desktop shell has already been installed: nobody in it
	// needs the pitch, and it has a sign-in of its own (#1188).
	$effect(() => {
		if (account.me) void goto(`/enter${location.search}`, { replace: true });
		else if (account.loaded && shellVersion())
			void goto('/login', { replace: true });
	});

	const steps = [
		{
			title: 'Start a crew',
			body: 'Send the invite link. Everyone is in.',
		},
		{
			title: 'Pair your trainer',
			body: 'Over Bluetooth, in Chrome, Edge or the desktop app.',
		},
		{
			title: 'Ride together',
			body: 'A road, a workout, a race or a game. You talk the whole way.',
		},
	];

	/** What a rider does on WattRoom beyond the shared workout (#4198). */
	const features = [
		{
			screen: 'world-blocks',
			title: 'Your workout, painted on the road',
			body: 'The next three blocks wait on the asphalt, each with your target.',
			alt: 'A workout ridden on a valley road in the 3D world: chevrons on the asphalt lead to the next block, painted across the road with its name and target; the watts and the warm-up’s clock above, the workout’s graph below, and the rider with a parrot on her shoulder',
		},
		{
			screen: 'world-ghost',
			title: 'Race your earlier self',
			body: 'Ride a road again and your last time rides with you, as a ghost.',
			alt: 'A free ride on a valley road in the 3D world: the rider’s see-through ghost from an earlier ride just up the road, its day named on the profile below, and Easier and Harder in the bar at the bottom',
		},
		{
			screen: 'phone-remote',
			portrait: true,
			title: 'Your phone is the remote',
			body: 'Shift, skip, pause and change the view without leaving the bars.',
			alt: 'A phone as the rider’s remote during a workout: End ride at the top, what the big screen shows, Camera and Photo, then +1 min, Pause and Skip; and the target in big figures over Easier and Harder under the thumb',
		},
	];

	const promises = [
		{
			icon: Shield,
			title: 'Private by default',
			body: 'Voice and video are never recorded. A ride is yours until you share it.',
		},
		{
			icon: Code,
			title: 'Free and open source',
			body: 'No subscription. The code is on GitHub, and a club can run its own server.',
		},
		{
			icon: Headphones,
			title: 'One tab, one headset',
			body: 'The ride, the call and the crew’s music share one mixer.',
		},
	];

	const faq = [
		{
			q: 'Do I need a smart trainer?',
			a: 'To be held on target, yes: any trainer that speaks Bluetooth FTMS, as most current ones do. Without one you can still join the crew and its voice.',
		},
		{
			q: 'Where do the roads come from?',
			a: 'From you. Import a GPX, TCX or FIT file of a route you know and WattRoom draws it in 3D, climbs and all. Or ride without a road: the workout’s graph is the picture.',
		},
		{
			q: 'Which browsers work?',
			a: 'Chrome or Edge on Windows, macOS and Android, or the desktop app. On Linux, Chrome keeps Web Bluetooth behind a flag. Safari and Firefox cannot reach a trainer, so an iPhone or iPad can join the crew and the call, but not ride.',
		},
		{
			q: 'What does it cost?',
			a: 'Nothing. WattRoom is free and open source under the AGPL, for you and for everyone in your crew.',
		},
		{
			q: 'Can riders of different strength ride together?',
			a: 'That is the point. Every target is a percentage of each rider’s own FTP, so 180 W and 320 W ride the same workout side by side, and it hurts both the same.',
		},
		{
			q: 'Is anything recorded?',
			a: 'Voice and video never are. Rides are private by default, and you can export or delete everything in your settings.',
		},
		{
			q: 'I don’t know my FTP.',
			a: 'Take the ramp test: a warm-up, then +20 W a minute until you cannot hold it, about 12–18 minutes in all. Your FTP is 75 % of your best minute.',
		},
	];
</script>

<Seo page={LANDING} ld={[siteGraph()]} />

<!-- Hero: the promise, then the product, large. -->
<section
	class="mx-auto flex w-full max-w-6xl flex-col items-center px-4 pt-16 text-center sm:px-6 sm:pt-24"
>
	<!-- The category, before the promise (#2139): the search snippet calls
	     WattRoom a Zwift alternative, and Google rewrites a description the
	     page does not back up. -->
	<p class="eyebrow mb-5">Discord for indoor cycling · a Zwift alternative</p>
	<h1
		class="text-[clamp(2.75rem,12vw,6rem)] leading-[0.95] font-semibold tracking-[-0.035em] text-balance"
	>
		Train together,<br /><span class="text-neon">not alone.</span>
	</h1>
	<p
		class="text-muted mt-6 max-w-lg text-lg leading-snug text-balance sm:text-xl"
	>
		Your crew, your voices, your roads in 3D. Every trainer on its own rider’s
		FTP.
	</p>
	<!-- The promise Home keeps (#2184, ADR-0038 amended): a stranger arrives
	     with no invite, so the big button says what Home's does. -->
	<div class="mt-8 flex flex-wrap items-center justify-center gap-3">
		<a href="/login" class="btn btn-primary btn-lg">Start your crew</a>
		<a href="#sprint" class="btn btn-secondary btn-lg">
			<Zap size={18} /> Try the sprint
		</a>
	</div>
	<p class="text-muted mt-5 text-sm">
		Free · Chrome, Edge or the
		<a href="/download" class="btn-link">desktop app</a>
	</p>
	{#if live.online > 0}
		<!-- The dot is watt, flat; the words are ink (#1965). -->
		<p
			class="text-ink mt-3 flex items-center gap-2 text-sm font-medium"
			aria-live="polite"
		>
			<span
				class="bg-watt h-1.5 w-1.5 rounded-full motion-safe:animate-pulse"
				aria-hidden="true"
			></span>
			{live.online} rider{live.online === 1 ? '' : 's'} online now
		</p>
	{/if}
	<div class="mt-14 w-full sm:mt-16" id="world">
		<Screen
			name="world-crew"
			alt="Two riders of a crew side by side in a session on a road through the pines in the 3D world, one with a parrot on her shoulder and one with a hamster on her head; the watts and the block’s clock above, the riders’ watts per kilo at the right, the workout’s graph below"
			width={1440}
			height={900}
			eager
		/>
	</div>
</section>

<section class="mx-auto mt-20 w-full max-w-6xl px-4 sm:mt-28 sm:px-6">
	<h2 class="sr-only">How it works</h2>
	<ol class="grid gap-8 md:grid-cols-3 md:gap-10">
		{#each steps as step, i (step.title)}
			<li class="flex gap-4">
				<span class="num text-muted text-2xl leading-7 font-bold">{i + 1}</span>
				<div>
					<h3 class="text-lg leading-7 font-semibold">{step.title}</h3>
					<p class="text-muted mt-1">{step.body}</p>
				</div>
			</li>
		{/each}
	</ol>
</section>

<!-- The core idea, playable, beside the call it happens in. -->
<section class="mx-auto mt-24 w-full max-w-6xl px-4 sm:mt-36 sm:px-6">
	<SectionHead
		title="Different FTPs. One session."
		lede="A workout is written in percent, so everyone rides it at their own watts. Drag your FTP and see."
	/>
	<div class="mt-10 grid gap-4 lg:grid-cols-[1.25fr_1fr]">
		<FtpSlider />
		<div class="panel panel-xl flex flex-col justify-between gap-6">
			<LandingHero />
			<div>
				<h3 class="text-xl font-semibold tracking-tight">
					Talk while you suffer
				</h3>
				<p class="text-muted mt-1.5">
					Voice and camera are built in. The music ducks when someone speaks.
				</p>
				<a href="/group-workouts" class="btn-link link-standalone mt-3 text-sm">
					How group workouts work
				</a>
			</div>
		</div>
	</div>
	<ul class="mt-4 grid gap-4 md:grid-cols-3">
		{#each features as f (f.screen)}
			<li class="panel panel-flush flex flex-col overflow-hidden">
				<div
					class="flex aspect-[8/5] justify-center overflow-hidden {f.portrait
						? 'bg-surface px-6 pt-6'
						: ''}"
				>
					<img
						src="/screens/{f.screen}.webp"
						alt={f.alt}
						width={f.portrait ? 375 : 1440}
						height={f.portrait ? 812 : 900}
						loading="lazy"
						decoding="async"
						class={f.portrait
							? 'border-frame h-auto w-60 max-w-full self-start rounded-t-lg border border-b-0'
							: 'h-full w-full object-cover'}
					/>
				</div>
				<div class="p-6">
					<h3 class="text-xl font-semibold tracking-tight">{f.title}</h3>
					<p class="text-muted mt-1.5">{f.body}</p>
				</div>
			</li>
		{/each}
	</ul>
</section>

<!-- Races and games, one of them playable here. -->
<section
	id="sprint"
	class="mx-auto mt-24 w-full max-w-6xl scroll-mt-8 px-4 sm:mt-36 sm:px-6"
>
	<SectionHead
		title="Seven games. Three races."
		lede="Games are scaled to each rider’s FTP, races run on W/kg on your own roads. Try a sprint with your thumb."
	/>
	<div class="mt-10">
		<SprintGame />
	</div>
	<div class="mt-4">
		<GameModeCards />
	</div>
</section>

<!-- Honest comparison -->
<section class="mx-auto mt-24 w-full max-w-6xl px-4 sm:mt-36 sm:px-6">
	<SectionHead
		title="Next to what you know"
		lede="Zwift and MyWhoosh are worlds, TrainerRoad is a coach. WattRoom is a place for your crew."
	/>
	<div class="mt-10">
		<CompareTable rivals={RIVALS} brief />
	</div>
	<p class="mt-5">
		<a href="/zwift-alternative" class="btn-link text-sm">
			The full comparison, with sources
		</a>
	</p>
</section>

<!-- What we promise -->
<section
	class="mx-auto mt-24 grid w-full max-w-6xl gap-10 px-4 sm:mt-36 sm:px-6 md:grid-cols-3"
>
	{#each promises as p (p.title)}
		<div>
			<p.icon size={22} class="text-neon" />
			<h3 class="mt-4 text-lg font-semibold">{p.title}</h3>
			<p class="text-muted mt-1.5">{p.body}</p>
		</div>
	{/each}
</section>

<div class="mt-24 sm:mt-36">
	<Faq items={faq} />
</div>

<CtaBand />
