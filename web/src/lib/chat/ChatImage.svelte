<script lang="ts">
	import { copyText, theLinkItself } from '#lib/copy.ts';
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import ImageOff from '@lucide/svelte/icons/image-off';
	import Link from '@lucide/svelte/icons/link';
	import { contextMenu, type MenuEntry } from '#lib/context-menu.svelte.ts';
	import { openImage } from './viewer.svelte';

	// One picture in a message (#279): a pasted upload or an allowlisted GIF.
	// It stands in a frame of one size from the first paint, whatever it turns
	// out to be, so a picture that comes late, or never, moves no line. The
	// frame shows the middle of it; a click opens all of it in the app's own
	// viewer (#510), where a new browser tab used to swallow the room whole.
	let {
		src,
		held,
		alt,
		menu,
	}: {
		src: string;
		/** The rider's own copy, drawn while and after it goes up. */
		held?: string;
		alt: string;
		/**
		 * What the message around it offers. The picture's own menu swallows
		 * the right-click that used to reach the row, so a surface with a
		 * message menu hands it down — react to a picture, copy the line it
		 * came with.
		 */
		menu?: () => MenuEntry[];
	} = $props();

	// Absolute: a chat image src is a server path, and both menu items hand
	// the URL to something outside the app.
	const url = $derived(new URL(src, location.origin).href);

	const copyLink = () =>
		copyText(url, 'Image link copied.', theLinkItself(url));

	let shown = $state<'loading' | 'drawn' | 'failed'>('loading');
	let tries = $state(0);
</script>

<button
	type="button"
	onclick={() => {
		if (shown !== 'failed') return openImage(held ?? src, alt);
		shown = 'loading';
		tries += 1;
	}}
	aria-label={shown === 'failed'
		? 'Picture did not load. Try again'
		: `${alt} — open it big`}
	data-testid="chat-picture"
	class="bg-ink/5 relative mt-1.5 block aspect-4/3 w-64 max-w-full overflow-hidden rounded-lg {shown ===
	'failed'
		? 'hover:bg-ink/8'
		: 'cursor-zoom-in'}"
	{@attach contextMenu(() => {
		const own: MenuEntry[] = [
			{
				label: 'Open in a new tab',
				icon: ExternalLink,
				onSelect: () => window.open(url, '_blank', 'noopener,noreferrer'),
			},
			{
				label: 'Copy the image link',
				icon: Link,
				onSelect: () => void copyLink(),
			},
		];
		const rest = menu?.() ?? [];
		return rest.length ? [...own, 'separator', ...rest] : own;
	})}
>
	{#if shown === 'failed'}
		<span
			class="text-muted grid h-full place-content-center justify-items-center gap-1.5 px-3 text-center text-xs"
		>
			<ImageOff size={20} />
			<span>
				Picture did not load.
				<span class="text-ink block underline underline-offset-4">
					Try again
				</span>
			</span>
		</span>
	{:else}
		{#key tries}
			<img
				src={held ?? src}
				{alt}
				loading="lazy"
				decoding="async"
				draggable="false"
				onload={() => (shown = 'drawn')}
				onerror={() => (shown = 'failed')}
				class="h-full w-full object-cover transition-opacity {shown === 'drawn'
					? ''
					: 'opacity-0'}"
			/>
		{/key}
	{/if}
</button>
