<script lang="ts">
	/**
	 * The flags a ride raised, after it: a note each and one Send. Drawn by
	 * /ride and /ramp under their summaries (#1799).
	 */
	import Banner from '#lib/components/Banner.svelte';
	import type { createRideFlags } from '#lib/ride/flags.svelte.ts';

	let { flags }: { flags: ReturnType<typeof createRideFlags> } = $props();
</script>

{#if flags.error}
	<div class="mt-2"><Banner tone="error">{flags.error}</Banner></div>
{/if}

{#if flags.unsent.length > 0}
	<div class="border-frame mt-5 grid gap-2 border-t pt-4">
		<h3 class="text-sm font-semibold">Your flags</h3>
		{#each flags.unsent as flag (flag.clientMs)}
			<div class="flex items-center gap-2">
				<span class="text-muted num text-[13px]">
					{new Date(flag.clientMs).toLocaleTimeString()}
				</span>
				<input
					bind:value={flag.note}
					placeholder="What went wrong?"
					aria-label="what went wrong"
					class="input min-w-0 flex-1"
				/>
			</div>
		{/each}
		<button
			onclick={() => void flags.send()}
			disabled={flags.sending}
			class="btn btn-secondary justify-self-start"
		>
			{flags.sending ? 'Sending…' : 'Send to the developers'}
		</button>
		<p class="text-muted text-[13px]">
			They are sent when you leave this page.
		</p>
	</div>
{:else if flags.sent > 0}
	<p class="text-ok mt-3 text-[13px]" role="status">
		Thanks, {flags.sent} flag{flags.sent > 1 ? 's' : ''} sent.
	</p>
{/if}
