<script lang="ts">
	import { REPO } from './seo';

	// Every page ends on the way in (#2995): the empty-state rule, for a page.
	let {
		title = 'Your crew is one link away.',
		line = 'Start a crew, send the link, ride together tonight.',
		start = 'Start your crew',
		source = 'Read the source',
	}: {
		title?: string;
		line?: string;
		start?: string;
		source?: string;
	} = $props();
</script>

<section class="mx-auto mt-24 w-full max-w-6xl px-4 sm:mt-36 sm:px-6">
	<div
		class="bg-surface-raised relative overflow-hidden rounded-xl px-6 py-16 text-center sm:py-24"
	>
		<div
			class="bg-dusk pointer-events-none absolute inset-0"
			aria-hidden="true"
		></div>
		<h2
			class="relative text-4xl leading-[1.05] font-semibold tracking-[-0.025em] text-balance sm:text-6xl"
		>
			{title}
		</h2>
		<p class="text-muted relative mx-auto mt-4 max-w-md text-lg text-balance">
			{line}
		</p>
		<div class="relative mt-8 flex flex-wrap justify-center gap-3">
			<a href="/login" class="btn btn-primary btn-lg">{start}</a>
			<a href={REPO} class="btn btn-secondary btn-lg">{source}</a>
		</div>
	</div>
</section>
