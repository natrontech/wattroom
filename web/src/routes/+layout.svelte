<script lang="ts">
	// The one layout both halves share: the app's shell lives in (app), the
	// prerendered public pages in (site) (ADR-0061). Only what both need goes
	// here — this renders at build time, so nothing in it may touch the browser.
	import '../app.css';
	import '@fontsource/barlow/400.css';
	import '@fontsource/barlow/500.css';
	import '@fontsource/barlow/600.css';
	import '@fontsource/chakra-petch/500.css';
	import '@fontsource/chakra-petch/700.css';
	import { page } from '$app/state';
	import { bootDone } from '#lib/boot.ts';

	let { children } = $props();

	// app.html's opening frame (#2845) stays over the shell until its first
	// page draws: the shell lets it go itself, past /api/me and /enter. Any
	// other page is drawn the moment it mounts — an unknown path's error page
	// included. A prerendered page never showed it (app.html hides it under
	// [data-site]). On every navigation: /enter sends a stale session to the
	// landing without the shell drawing anything.
	$effect(() => {
		const id = page.route.id;
		// The dev pages that reset their layout (+page@) stand in (app) without its shell.
		if (!id?.startsWith('/(app)') || /^\/\(app\)\/dev\/(route|perf)/.test(id))
			bootDone();
	});
</script>

{@render children()}
