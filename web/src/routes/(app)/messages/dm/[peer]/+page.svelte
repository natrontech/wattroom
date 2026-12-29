<script lang="ts">
	// A conversation, as a place (ADR-0020, #468). The voice channel's
	// connection survives navigation (#191), so reading a DM keeps you in the
	// channel and in voice.
	import { page } from '$app/state';
	import Conversation from '#lib/dm/Conversation.svelte';

	const peerId = $derived(page.params.peer ?? '');
</script>

<!-- Keyed, as a chat channel is: another friend is a new thread, never this
     one's lines with their name above them. -->
{#key peerId}
	<Conversation {peerId} />
{/key}
