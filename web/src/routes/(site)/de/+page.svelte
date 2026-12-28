<script lang="ts">
	import CtaBand from '#lib/site/CtaBand.svelte';
	import Faq from '#lib/site/Faq.svelte';
	import GameModeCards from '#lib/site/GameModeCards.svelte';
	import PageHero from '#lib/site/PageHero.svelte';
	import Screen from '#lib/site/Screen.svelte';
	import SectionHead from '#lib/site/SectionHead.svelte';
	import Seo from '#lib/site/Seo.svelte';
	import Steps from '#lib/site/Steps.svelte';
	import { GERMAN } from '#lib/site/seo.ts';

	// The one German page (#2995): "Zwift Alternative kostenlos / ohne Abo /
	// mit Freunden" is real demand in Switzerland and Germany. It says plainly
	// that the app itself is in English — a rider who finds that out after
	// signing up was misled by this page.
	const schritte = [
		{
			title: 'Crew gründen',
			body: 'Einladungslink schicken, und alle sind drin.',
		},
		{
			title: 'Rolle koppeln',
			body: 'Per Bluetooth, in Chrome, Edge oder der Desktop-App.',
		},
		{
			title: 'Zusammen fahren',
			body: 'Eine Strecke, ein Workout, ein Rennen oder ein Spiel. Ihr redet die ganze Zeit.',
		},
	];

	const gruende = [
		{
			titel: 'Sprachkanal eingebaut',
			text: 'Kein Discord nebenher, niemand muss ein Meetup einrichten.',
		},
		{
			titel: 'Eigene Strecken in 3D',
			text: 'GPX-, TCX- oder FIT-Datei importieren und mit der Crew losfahren.',
		},
		{
			titel: 'Workouts auf deine FTP',
			text: 'Alle fahren dasselbe Workout im ERG-Modus, jede Rolle mit eigenen Watt.',
		},
		{
			titel: 'Musik für alle',
			text: 'Eine gemeinsame Jukebox spielt YouTube bei allen gleichzeitig.',
		},
		{
			titel: 'Jede Fahrt zählt',
			text: 'Als .fit-Datei oder direkt zu Strava.',
		},
		{
			titel: 'Kostenlos und Open Source',
			text: 'Kein Abo. Gebaut in der Schweiz.',
		},
	];

	const spiele = {
		'sprint-roulette': 'Eine Hupe, drei Sekunden, dann alles, was du hast.',
		'points-race': 'Intervalle mit versteckten Sprints. Jeder zählt.',
		'watt-golf': 'Triff die Wattzahl, ohne sie zu sehen.',
		'backyard-ramp':
			'Drei-Minuten-Runden, jede härter. Wer als Letzte noch tritt, gewinnt.',
		'collective-ramp':
			'Dasselbe auf den Schnitt der Crew. Niemand fliegt allein raus.',
		'floor-is-lava': 'Eine Zone wird ausgerufen. Bleib drin.',
		'team-relay': 'Jemand fährt vorne, die anderen erholen sich.',
	};

	const faq = [
		{
			q: 'Ist WattRoom wirklich kostenlos?',
			a: 'Ja. Kein Abo, keine Testphase, kein Bezahlmodell. WattRoom ist Open Source (AGPL), und ihr könnt auch einen eigenen Server betreiben.',
		},
		{
			q: 'Gibt es die App auf Deutsch?',
			a: 'Noch nicht, die App ist auf Englisch: grosse Knöpfe, wenig Text, gemacht für jemanden, der gerade schwitzt.',
		},
		{
			q: 'Was brauche ich?',
			a: 'Einen Smart Trainer mit Bluetooth FTMS, das können die meisten aktuellen Rollen, und Chrome oder Edge auf Windows, macOS oder Android, oder die Desktop-App. Mit iPhone und iPad kannst du in den Sprachkanal, aber nicht fahren.',
		},
		{
			q: 'Können unterschiedlich starke Fahrer zusammen trainieren?',
			a: 'Genau dafür ist WattRoom da. Jede Vorgabe ist ein Prozentsatz der eigenen FTP: Mit 180 W und mit 320 W fahrt ihr dasselbe Workout, und es tut beiden gleich weh.',
		},
		{
			q: 'Kann ich meine Zwift-Workouts mitnehmen?',
			a: 'Ja, .zwo- und .erg-Dateien lassen sich im Workout-Editor importieren.',
		},
		{
			q: 'Wird etwas aufgezeichnet?',
			a: 'Sprache und Video nie. Deine Fahrten sind privat, bis du sie teilst, und du kannst alles exportieren oder löschen.',
		},
	];
</script>

<Seo page={GERMAN} />

<div lang="de">
	<PageHero
		eyebrow="Die kostenlose Zwift-Alternative"
		title="Rollentraining mit Freunden statt allein"
		lede="Eure eigenen Strecken in 3D, die ganze Crew darauf und der Sprachkanal schon dabei. Ohne Abo, direkt im Browser."
	>
		<a href="/login" class="btn btn-primary btn-lg">Crew gründen</a>
		<a href="/" class="btn btn-secondary btn-lg" hreflang="en">English</a>
	</PageHero>

	<section class="mx-auto mt-14 w-full max-w-6xl px-4 sm:mt-16 sm:px-6">
		<Screen
			name="world-crew"
			eager
			alt="Zwei Fahrerinnen einer Crew nebeneinander in einer Session auf einer Strasse durch den Bergwald in der 3D-Welt, die eine mit einem Papagei auf der Schulter, die andere mit einem Hamster auf dem Kopf; oben die Watt und die Uhr des Blocks, rechts die Watt pro Kilo, unten die Grafik des Workouts"
			width={1440}
			height={900}
			caption="Die App selbst ist auf Englisch."
		/>
	</section>

	<section class="mx-auto mt-20 w-full max-w-6xl px-4 sm:mt-28 sm:px-6">
		<h2 class="sr-only">So geht’s</h2>
		<Steps items={schritte} />
	</section>

	<section class="mx-auto mt-24 w-full max-w-6xl px-4 sm:mt-36 sm:px-6">
		<SectionHead title="Ein Tab statt drei Apps" />
		<ul class="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
			{#each gruende as g (g.titel)}
				<li>
					<h3 class="text-lg font-semibold">{g.titel}</h3>
					<p class="text-muted mt-1">{g.text}</p>
				</li>
			{/each}
		</ul>
	</section>

	<section class="mx-auto mt-24 w-full max-w-6xl px-4 sm:mt-36 sm:px-6">
		<SectionHead
			title="Drei Rennen, sieben Spiele"
			lede="Rennen fahrt ihr nach W/kg auf euren Strecken, mit Windschatten und Rangliste pro Kategorie. Spiele messen an der eigenen FTP, so kann auch der schwächste Motor gewinnen."
		/>
		<div class="mt-10">
			<GameModeCards
				lines={spiele}
				races={{
					title: 'Und drei Rennen',
					line: 'Auf euren eigenen Strecken. So läuft jedes ab (auf Englisch).',
				}}
			/>
		</div>
	</section>

	<div class="mt-24 sm:mt-36">
		<Faq items={faq} heading="Fragen" />
	</div>

	<CtaBand
		title="Deine Crew ist einen Link entfernt."
		line="Crew gründen, Link schicken, heute Abend zusammen fahren."
		start="Crew gründen"
		source="Zum Quellcode"
	/>
</div>
