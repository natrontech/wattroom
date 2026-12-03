<script lang="ts">
	// A voice channel's page (#2449): the Lounge on the channel's address.
	import { onMount } from 'svelte';
	import Lounge from '#lib/channel/Lounge.svelte';

	/** Past the room's first frame, which lands 0.4-1.2 s after arrival. */
	const AFTER_THE_ROOM_MS = 2000;

	/**
	 * Join voice hung 100-180 ms before the button reacted (PERF-05): the press
	 * fetched the call code (livekit-client, 144 KB gzip), and the page's first
	 * RTCPeerConnection, 90 ms of it, started the browser's WebRTC stack.
	 * Joining is what this page is for, so both happen once the room has
	 * painted and the main thread is idle, and the press only connects. A
	 * connection made and closed at once opens no socket and asks for nothing.
	 * Already in voice, both are a cache hit.
	 */
	function warmTheCall() {
		void import('livekit-client').catch(() => {});
		try {
			new RTCPeerConnection().close();
		} catch {
			// No WebRTC here: Join voice says so when it is pressed.
		}
	}

	onMount(() => {
		const timer = setTimeout(() => {
			if ('requestIdleCallback' in window)
				requestIdleCallback(warmTheCall, { timeout: 2000 });
			else warmTheCall();
		}, AFTER_THE_ROOM_MS);
		return () => clearTimeout(timer);
	});
</script>

<Lounge />
