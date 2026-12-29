<script lang="ts">
	// Numbered steps, as the landing draws them: a figure, a name, one line.
	let { items }: { items: { title: string; body: string }[] } = $props();
</script>

<ol class="grid gap-8 md:grid-cols-3 md:gap-10">
	{#each items as step, i (step.title)}
		<li class="flex gap-4">
			<span class="num text-muted text-2xl leading-7 font-bold">{i + 1}</span>
			<div class="min-w-0">
				<h3 class="text-lg leading-7 font-semibold">{step.title}</h3>
				<p class="text-muted mt-1">{step.body}</p>
			</div>
		</li>
	{/each}
</ol>
