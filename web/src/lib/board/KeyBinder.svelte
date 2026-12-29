<script lang="ts">
	/**
	 * Rebind one clip's key: press the button, then press the key you want.
	 *
	 * Capture rather than a text field, because the question is "which key",
	 * not "which character" — and a field would need explaining what happens to
	 * Shift, to a dead key, to the space bar. Escape clears the binding, which
	 * is also how a rider says "no key at all".
	 */
	import { bindKey, type Clip } from '#lib/board/clips.svelte.ts';
	import { shiftsGears } from '#lib/ride/keys.ts';

	let { clip }: { clip: Clip } = $props();

	// A ride's shift keys win over a pad's (#3329). The server refuses a new
	// binding to one (#3333); a pad bound before gears keeps it outside a
	// ride, and says so where it is bound.
	const shifts = $derived(!!clip.key && shiftsGears(clip.key));
	const kept = $derived(
		`${clip.key} fires this pad outside a ride; while you ride it shifts gears.`,
	);

	let listening = $state(false);
	let refusal = $state<string | undefined>();

	async function capture(event: KeyboardEvent) {
		if (!listening) return;
		event.preventDefault();
		event.stopPropagation();
		if (event.key === 'Escape') {
			listening = false;
			refusal = await bindKey(clip.id, null).then((r) => r?.message);
			return;
		}
		// A modifier on its own is somebody still reaching for the real key.
		if (['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return;
		if (event.key.length !== 1) {
			refusal = 'Pick a letter, a digit or a symbol.';
			return;
		}
		listening = false;
		refusal = await bindKey(clip.id, event.key).then((r) => r?.message);
	}
</script>

<svelte:window onkeydown={capture} />

<button
	onclick={() => {
		listening = !listening;
		refusal = undefined;
	}}
	aria-pressed={listening}
	title={listening
		? 'Press a key, or Escape to clear it'
		: clip.key
			? `Plays on ${clip.key.toUpperCase()}. ${shifts ? kept : 'Click to change'}`
			: 'No key. Click to set one'}
	class="h-8 w-14 shrink-0 rounded-md text-xs font-medium pointer-coarse:min-h-11 {listening
		? 'bg-ink/20 text-ink'
		: 'bg-ink/6 text-muted hover:bg-ink/12 uppercase'}"
>
	{#if listening}
		Press…
	{:else if clip.key}
		{clip.key}
	{:else}
		–
	{/if}
</button>
{#if refusal}
	<span class="text-danger basis-full pb-1 text-xs">{refusal}</span>
{:else if shifts}
	<span class="text-muted basis-full pb-1 text-xs">{kept}</span>
{/if}
