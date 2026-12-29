<script lang="ts">
	import CtaBand from '#lib/site/CtaBand.svelte';
	import Faq from '#lib/site/Faq.svelte';
	import PageHero from '#lib/site/PageHero.svelte';
	import SectionHead from '#lib/site/SectionHead.svelte';
	import Seo from '#lib/site/Seo.svelte';
	import { REPO, SELF_HOST } from '#lib/site/seo.ts';

	// For clubs and tinkerers (#2995): what running your own WattRoom takes.
	// deploy/README.md is the reference; this page points at it rather than
	// becoming a second copy that drifts.
	const stack = [
		{
			name: 'wattroom-server',
			body: 'One Go binary: the web app, the API and the live sessions. It migrates its own database at boot.',
		},
		{
			name: 'PostgreSQL',
			body: 'Accounts, crews, workouts and rides.',
		},
		{
			name: 'LiveKit',
			body: 'Voice and camera. It forwards and never records.',
		},
		{
			name: 'Caddy',
			body: 'TLS and the reverse proxy, unless you have your own.',
		},
	];

	const commands = `mkdir -p /opt/wattroom
cd /opt/wattroom
# copy the repository's deploy/ here
cp .env.example .env
cp livekit.yaml.example livekit.yaml
# fill both in, with the same keys
docker compose \\
  -f docker-compose.prod.yml up -d`;

	const faq = [
		{
			q: 'What does it need to run?',
			a: 'One VM with Docker and Compose; two vCPUs and 4 GB of memory are plenty for a club. Open 80 and 443, plus LiveKit’s ports and its UDP range for voice.',
		},
		{
			q: 'How do updates work?',
			a: 'Every release is a tagged image on the GitHub Container Registry. Set the new tag in .env, pull, bring the server up again. To roll back, set the previous tag: releases only ever add to the database.',
		},
		{
			q: 'How do people sign in?',
			a: 'With Google, GitHub or Strava, through OAuth apps you register, and with a passkey once they have an account. A provider you leave unset shows no button.',
		},
		{
			q: 'What does the AGPL ask of me?',
			a: 'Nothing if you run it as it is. If you change the code and let others use it over the network, you share your changes under the same license.',
		},
	];
</script>

<Seo page={SELF_HOST} />

<PageHero
	eyebrow="Open source · AGPL-3.0"
	title="Run your club’s own WattRoom"
	lede="Server, web app and voice from one Docker Compose file on one small VM. Your riders’ data never leaves it."
>
	<a href={REPO} class="btn btn-primary btn-lg">Source on GitHub</a>
	<a href="{REPO}/blob/main/deploy/README.md" class="btn btn-secondary btn-lg">
		Deploy guide
	</a>
</PageHero>

<section
	class="mx-auto mt-24 grid w-full max-w-6xl gap-x-10 gap-y-8 px-4 sm:mt-28 sm:px-6 lg:grid-cols-[1fr_2fr]"
>
	<SectionHead title="Four containers" aside />
	<dl class="divide-frame border-frame divide-y border-y">
		{#each stack as part (part.name)}
			<div class="grid gap-x-6 gap-y-1 py-4 sm:grid-cols-[11rem_1fr]">
				<dt class="font-medium">{part.name}</dt>
				<dd class="text-muted">{part.body}</dd>
			</div>
		{/each}
	</dl>
</section>

<section
	class="mx-auto mt-24 grid w-full max-w-6xl gap-x-10 gap-y-8 px-4 sm:mt-36 sm:px-6 lg:grid-cols-[1fr_2fr]"
>
	<SectionHead title="Three files, one command" aside />
	<div class="min-w-0">
		<pre
			class="bg-surface-raised overflow-x-auto rounded-xl p-5 text-sm leading-relaxed whitespace-pre-wrap max-sm:p-4 max-sm:text-xs sm:p-6"><code
				>{commands}</code
			></pre>
		<p class="text-muted mt-4 text-sm leading-relaxed">
			Then <code>https://your.host/api/healthz</code> answers <code>ok</code>.
			<code>.env.example</code> explains every value, and the
			<a href="{REPO}/blob/main/deploy/README.md" class="btn-link">
				deploy guide
			</a> covers voice and backups.
		</p>
	</div>
</section>

<div class="mt-24 sm:mt-36">
	<Faq items={faq} />
</div>

<CtaBand
	title="Or ride on ours."
	line="wattroom.ch runs the same code. Start a crew there tonight."
/>
