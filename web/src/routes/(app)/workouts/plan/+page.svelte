<script lang="ts">
	/**
	 * Your plan on a page of its own (#4706): the week you planned for
	 * yourself, one press from the sidebar. A day is planned from one of your
	 * workouts, which is where the button leads.
	 */
	import YourWeek from '../YourWeek.svelte';
</script>

<svelte:head><title>Plan · WattRoom</title></svelte:head>

<main class="page">
	<div class="page-header">
		<div>
			<h1 class="page-title">Plan</h1>
			<p class="page-sub">Only you see it.</p>
		</div>
		<a href="/workouts" class="btn btn-secondary">Plan a workout</a>
	</div>
	<YourWeek whole />
</main>
