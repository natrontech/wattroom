<script lang="ts">
	/**
	 * Your plan on a page of its own (#4706): the week you planned for
	 * yourself, one press from the sidebar. A day is planned from a workout's
	 * menu on Workouts, which is where the link below leads.
	 */
	import YourWeek from '../YourWeek.svelte';
</script>

<svelte:head><title>Plan · WattRoom</title></svelte:head>

<main class="page">
	<h1 class="page-title">Plan</h1>
	<p class="text-muted mt-1 text-sm">
		What you planned to ride, today first. Only you see it.
	</p>
	<YourWeek />
	<a href="/workouts" class="btn btn-secondary mt-6">Plan a workout</a>
</main>
