<script lang="ts">
	import CtaBand from '#lib/site/CtaBand.svelte';
	import Faq from '#lib/site/Faq.svelte';
	import FtpSlider from '#lib/site/FtpSlider.svelte';
	import PageHero from '#lib/site/PageHero.svelte';
	import Screen from '#lib/site/Screen.svelte';
	import SectionHead from '#lib/site/SectionHead.svelte';
	import Seo from '#lib/site/Seo.svelte';
	import Steps from '#lib/site/Steps.svelte';
	import { GROUP_WORKOUTS } from '#lib/site/seo.ts';

	// Answers "zwift workout with friends", "does zwift have voice chat" and
	// "create a group workout" (#2995) — the queries that fit best and are
	// easiest to rank for.
	const session = [
		{
			title: 'Walk into the voice channel',
			body: 'It is always there. Your trainer pairs on the same page.',
		},
		{
			title: 'Anyone starts the workout',
			body: 'From the library, their own shelf or an imported .zwo file. Nothing to schedule.',
		},
		{
			title: 'Ten seconds, then all ride',
			body: 'One clock for everyone. Each trainer holds its own rider’s watts in ERG mode.',
		},
	];

	const faq = [
		{
			q: 'Does Zwift have voice chat?',
			a: 'Not built in: Zwift’s chat is typed, and riders who want to hear each other run Discord beside it. In WattRoom the workout happens in the voice channel.',
		},
		{
			q: 'Do we have to schedule it?',
			a: 'No. Anyone in the voice channel can start a session. If you like a fixed night, put it on the crew’s schedule: members say if they are in, and it can land in their own calendar.',
		},
		{
			q: 'Can two groups ride different workouts at once?',
			a: 'Yes, in two voice channels. Each runs one session at a time.',
		},
		{
			q: 'What if someone’s trainer drops out?',
			a: 'It is flagged after three seconds and reconnects by itself, with one big button if it cannot. The session keeps running for everyone else.',
		},
		{
			q: 'Can someone ride along without the workout?',
			a: 'Yes. Anyone in the voice channel can free ride, on watts or a grade set by hand, and stay in the call.',
		},
	];
</script>

<Seo page={GROUP_WORKOUTS} />

<PageHero
	eyebrow="Group workouts with friends"
	title="One workout. Your whole crew. Voice built in."
	lede="The same structured workout at the same moment, every trainer on its own rider’s FTP, talking the whole way. Free, in Chrome or Edge, with no Meetup to set up."
/>

<section class="mx-auto mt-14 w-full max-w-6xl px-4 sm:mt-16 sm:px-6">
	<Screen
		name="session"
		eager
		alt="A WattRoom group session: several riders’ watts, w/kg and cadence beside the shared interval timeline"
	/>
</section>

<section class="mx-auto mt-20 w-full max-w-6xl px-4 sm:mt-28 sm:px-6">
	<h2 class="sr-only">How a session works</h2>
	<Steps items={session} />
</section>

<section
	class="mx-auto mt-24 grid w-full max-w-6xl items-center gap-10 px-4 sm:mt-36 sm:px-6 lg:grid-cols-[1fr_1.2fr]"
>
	<SectionHead
		title="Nobody waits, nobody gets dropped"
		lede="The workout is shared, the watts are yours. Drag your FTP and see."
	/>
	<FtpSlider />
</section>

<section
	class="mx-auto mt-24 grid w-full max-w-6xl items-center gap-10 px-4 sm:mt-36 sm:px-6 lg:grid-cols-[1.2fr_1fr]"
>
	<Screen
		name="crew"
		alt="A WattRoom crew: the sidebar with its chat and voice channels, and a chat channel"
	/>
	<div class="max-lg:order-first">
		<SectionHead
			title="A crew, not an event"
			lede="Chat channels for the week, voice channels for ride night. The same people are still there tomorrow."
		/>
	</div>
</section>

<div class="mt-24 sm:mt-36">
	<Faq items={faq} />
</div>

<CtaBand title="Your crew rides tonight." />
