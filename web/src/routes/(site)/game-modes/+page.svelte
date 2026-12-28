<script lang="ts">
	import CtaBand from '#lib/site/CtaBand.svelte';
	import Faq from '#lib/site/Faq.svelte';
	import GameModeCards from '#lib/site/GameModeCards.svelte';
	import PageHero from '#lib/site/PageHero.svelte';
	import Screen from '#lib/site/Screen.svelte';
	import SectionHead from '#lib/site/SectionHead.svelte';
	import Seo from '#lib/site/Seo.svelte';
	import SprintGame from '#lib/site/SprintGame.svelte';
	import { RACE_LIST } from '#lib/site/game-modes.ts';
	import { GAME_MODES } from '#lib/site/seo.ts';

	// The seven games and the three races, with their rules (#2995, #3177).
	// Unique content — nobody else has Watt Golf — and every number is
	// docs/SPEC.md's, via game-modes.ts.
	const faq = [
		{
			q: 'Can a weaker rider really win?',
			a: 'Yes. Every game measures you against your own FTP, so it is won by whoever rides their own numbers best. Sprints score watts per kilo.',
		},
		{
			q: 'What happens when I am eliminated?',
			a: 'You stay in the session and in the call. The trainer drops you to an easy spin, and you get to heckle.',
		},
		{
			q: 'What if my trainer disconnects mid-game?',
			a: 'You have 30 seconds to reconnect before an elimination game counts you out. What you pedalled meanwhile is kept.',
		},
		{
			q: 'Who wins a race?',
			a: 'The first over the line in their Category, D to A, or in Last Light the farthest when the clock runs out. Speed comes from your W/kg. A race needs at least two riders, and a weight changed in the last 14 days rides unranked.',
		},
		{
			q: 'Do the games count as rides?',
			a: 'Yes. A game is a session like any other, saved to your history with its numbers.',
		},
	];
</script>

<Seo page={GAME_MODES} />

<PageHero
	eyebrow="Indoor cycling game modes"
	title="Seven games, three races, no power-ups"
	lede="Games are decided by watts alone, measured on your own FTP, so the smallest engine can win. Races run on your own roads, on W/kg, in a real bunch."
/>

<section class="mx-auto mt-14 w-full max-w-6xl px-4 sm:mt-16 sm:px-6">
	<Screen
		name="world-sprint"
		eager
		width={1440}
		height={900}
		alt="A sprint in a crew’s session on a road through the pines in the 3D world: two riders side by side, seven seconds left and the leader’s W/kg at the right, the watts and the block’s clock above"
	/>
</section>

<section class="mx-auto mt-24 w-full max-w-6xl px-4 sm:mt-36 sm:px-6">
	<SectionHead
		title="The games"
		lede="Pick one when you start a session. The crew plays it in the call."
	/>
	<div class="mt-10">
		<GameModeCards full />
	</div>
	<div class="mt-10">
		<SprintGame />
	</div>
</section>

<section
	id="races"
	class="mx-auto mt-24 w-full max-w-6xl scroll-mt-8 px-4 sm:mt-36 sm:px-6"
>
	<SectionHead
		title="Race your own roads"
		lede="Pick a road and tap Race it. Ten seconds to get ready, three neutral minutes, then the klaxon. The wheel ahead takes up to half the air off you."
	/>
	<div class="mt-10 grid items-center gap-10 lg:grid-cols-[1fr_1.3fr]">
		<ul class="divide-frame border-frame divide-y border-y">
			{#each RACE_LIST as race (race.slug)}
				<li id={race.slug} class="scroll-mt-8 py-5">
					<h3 class="text-xl font-semibold tracking-tight">{race.name}</h3>
					<p class="mt-1">{race.line}</p>
					<p class="text-muted mt-1">{race.rules}</p>
				</li>
			{/each}
		</ul>
		<Screen
			name="race-picker"
			alt="The session picker with a road picked and its races offered: Race, Last Light and Wheelrace"
			width={1440}
			height={900}
		/>
	</div>
</section>

<div class="mt-24 sm:mt-36">
	<Faq items={faq} />
</div>

<CtaBand title="Pick a game for Friday." />
