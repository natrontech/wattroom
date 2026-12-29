<script lang="ts">
	// Friends, as a place (ADR-0020). It was a section at the bottom of /home,
	// under your week's numbers — which is where you look for numbers, not for
	// people.
	import FriendsPanel from '#lib/friends/FriendsPanel.svelte';
</script>

<svelte:head><title>Friends · WattRoom</title></svelte:head>

<main class="page">
	<h1 class="page-title">Friends</h1>
	<p class="page-sub">
		Friends see when you are online, in a voice channel or riding. Never your
		numbers.
	</p>
	<FriendsPanel />
</main>
