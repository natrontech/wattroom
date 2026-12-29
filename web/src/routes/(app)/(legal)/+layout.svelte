<script lang="ts">
	import Logo from '#lib/brand/Logo.svelte';
	import { account } from '#lib/account.svelte.ts';
	import { shellTitleBar } from '#lib/desktop.ts';

	let { children } = $props();
	// Under the desktop shell's drag strip (#1188); 0 in a browser.
	const titleBar = shellTitleBar();

	const links = [
		{ href: '/legal', label: 'Legal notice' },
		{ href: '/terms', label: 'Terms' },
		{ href: '/privacy', label: 'Privacy' },
		{ href: '/download', label: 'Desktop app' },
		{ href: 'https://github.com/natrontech/wattroom', label: 'Source' },
	];
</script>

{#snippet footer()}
	<footer
		class="border-frame text-muted mt-16 flex flex-wrap gap-x-5 gap-y-1 border-t pt-5 text-sm"
	>
		{#each links as link (link.href)}
			<a href={link.href} class="hover:text-ink link-standalone">
				{link.label}
			</a>
		{/each}
	</footer>
{/snippet}

{#if account.me}
	<!-- Signed in, the app's own shell frames these pages (#1859): the
	     sidebar stays, the page column is the shell's, and there is no
	     second logo or "to the app" to find. -->
	<main class="page">
		<div class="max-w-2xl">
			{@render children()}
			{@render footer()}
		</div>
	</main>
{:else}
	<!-- Shared shell for the public pages (#232) — legal, privacy, and the
	     desktop app's download (#296): quiet chrome, no glow. -->
	<main
		class="cave bg-surface text-ink safe-frame relative min-h-dvh overflow-x-hidden"
	>
		<div
			class="bg-dusk pointer-events-none absolute inset-x-0 top-0 h-[30dvh]"
			aria-hidden="true"
		></div>

		<div
			data-testid="page-body"
			class="relative z-10 mx-auto w-full max-w-2xl px-4 pt-5 pb-16 sm:px-6"
			style={titleBar ? `padding-top: ${titleBar + 20}px` : ''}
		>
			<header class="flex items-center justify-between">
				<a href="/" aria-label="WattRoom home"><Logo size={28} wordmark /></a>
				<a href="/home" class="btn btn-secondary btn-xs">Open WattRoom</a>
			</header>

			<div class="mt-10">
				{@render children()}
				{@render footer()}
			</div>
		</div>
	</main>
{/if}
