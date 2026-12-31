<script lang="ts">
	// The ways back into this account, and the offer to add one (#719), as
	// rows of the panel this stands in.
	// Connecting is a top-level navigation, not a fetch: it leaves for the
	// provider and comes back to /settings/profile?link=<outcome>.
	import { confirm } from '#lib/confirm.svelte.ts';
	import { page } from '$app/state';
	import { GITHUB_MARK, GOOGLE_G } from '#lib/brand/icons.ts';
	import Banner from '#lib/components/Banner.svelte';
	import SettingRow from '#lib/components/SettingRow.svelte';
	import { account } from '#lib/account.svelte.ts';
	import { api } from '#lib/api.ts';
	import { providerName } from '#lib/auth/providers.ts';
	import { LAST_WAY_IN, isLastWayIn } from '#lib/auth/last-way-in.ts';
	import { shellVersion } from '#lib/desktop.ts';

	type StravaSwitch = 'stravaUpload' | 'stravaMap';

	let {
		onStravaToggle,
	}: {
		/** Resolves to the refusal's message, or null when it landed (#2181). */
		onStravaToggle: (
			change: Partial<Record<StravaSwitch, boolean>>,
		) => Promise<string | null>;
	} = $props();

	// A self-saving checkbox owns its own refusal: the box goes back, and the
	// reason lands beside it rather than in the profile form's banner at the
	// top of a page the rider is not looking at (errors.md).
	const stravaErrors = $state({ stravaUpload: '', stravaMap: '' });
	async function toggleStrava(which: StravaSwitch, box: HTMLInputElement) {
		const on = box.checked;
		stravaErrors[which] = '';
		const message = await onStravaToggle({ [which]: on });
		if (message) {
			box.checked = !on;
			stravaErrors[which] = message;
		}
	}

	// Capability gating: only providers this server actually has credentials
	// for, so we never offer a button that 500s (AGENTS.md).
	const linked = $derived(new Set(account.me?.providers ?? []));
	// Strava last: its upload switch is the row under it.
	const connected = $derived(
		[...linked].sort((a, b) => Number(a === 'strava') - Number(b === 'strava')),
	);
	const connectable = $derived(
		account.providers.filter((id) => !linked.has(id)),
	);
	// Strava has a row of its own: it takes rides, and its button is its own.
	const signIns = $derived(connectable.filter((id) => id !== 'strava'));

	const outcome = $derived(page.url.searchParams.get('link'));
	const outcomeProvider = $derived(
		providerName[page.url.searchParams.get('provider') ?? ''] ??
			'That provider',
	);
	// Retry is the whole OAuth round trip again, so it is offered only for a
	// provider this server has credentials for (ux.md): a hand-typed
	// ?link=failed names none, and that button would 404.
	const retryProvider = $derived(
		account.providers.find(
			(id) => id === page.url.searchParams.get('provider'),
		) ?? '',
	);

	// Inside the desktop shell a provider's page is a dead end (ADR-0040,
	// #2826): Google refuses the embedded window, and GitHub and Strava would
	// load with the shell's bridge on their origin. So there, Connect opens
	// this page in the system browser, where the round trip works.
	const shell = shellVersion() !== null;

	function connect(id: string) {
		if (shell) {
			window.open(`${location.origin}/settings/profile`, '_blank');
			return;
		}
		window.location.href = `/api/auth/${id}/start?link=1`;
	}

	let disconnectError = $state('');
	let disconnecting = $state('');
	// The server refuses the last way in; the button says so first (#2879).
	const lastWayIn = $derived(isLastWayIn(account.me));

	// A confirm rather than an undo toast (AGENTS.md): undoing
	// means a whole OAuth round trip, and for Strava the grant is handed back
	// upstream, which no toast can put right.
	async function disconnect(id: string) {
		const name = providerName[id] ?? id;
		const ok = await confirm({
			title: `Disconnect ${name} from this account?`,
			body:
				id === 'strava'
					? // What it breaks, and the way back (errors.md): the activity
						// ids go with the grant (#1507), so every past ride loses
						// its link to Strava. The rides themselves do not move.
						'Ride upload stops, and each past ride loses its link to the Strava activity it became. The rides stay on Strava.'
					: undefined,
			action: `Disconnect ${name}`,
		});
		if (!ok) return;

		disconnecting = id;
		disconnectError = '';
		const res = await api(`/api/me/identities/${id}`, { method: 'DELETE' });
		disconnecting = '';
		if (!res.ok) {
			disconnectError = res.error.message;
			return;
		}
		await account.load();
	}
</script>

{#snippet outcomeBanner()}
	{#if outcome === 'connected'}
		<Banner tone="ok">{outcomeProvider} is connected to this account.</Banner>
	{:else if outcome === 'taken'}
		<Banner>
			That {outcomeProvider} account already signs in to a different WattRoom account.
			Sign in with it directly, or connect a different one.
		</Banner>
	{:else if outcome === 'duplicate'}
		<Banner>
			This account already connects to {outcomeProvider}. Disconnect that one
			first to connect another.
		</Banner>
	{:else}
		<Banner action={retryProvider ? retryConnect : undefined}>
			Connecting {outcomeProvider} did not work.
		</Banner>
	{/if}
{/snippet}

{#snippet retryConnect()}
	<button onclick={() => connect(retryProvider)} class="btn-link text-xs">
		Retry
	</button>
{/snippet}

{#if outcome && ['connected', 'taken', 'duplicate', 'failed'].includes(outcome)}
	<div class="py-3.5">{@render outcomeBanner()}</div>
{/if}
{#if disconnectError}
	<div class="py-3.5"><Banner>{disconnectError}</Banner></div>
{/if}

{#each connected as id (id)}
	<SettingRow
		label={providerName[id] ?? id}
		hint={lastWayIn ? LAST_WAY_IN : undefined}
	>
		<button
			onclick={() => disconnect(id)}
			disabled={disconnecting === id || lastWayIn}
			title={lastWayIn ? LAST_WAY_IN : undefined}
			class="btn btn-ghost btn-xs shrink-0"
		>
			{disconnecting === id ? 'Disconnecting…' : 'Disconnect'}
		</button>
	</SettingRow>
{/each}

{#if linked.has('strava')}
	<SettingRow
		label="Auto-upload rides to Strava"
		hint="As Virtual Rides. Nothing is pulled back."
		for="strava-upload"
		error={stravaErrors.stravaUpload}
	>
		<input
			id="strava-upload"
			type="checkbox"
			class="switch"
			checked={account.me?.stravaUpload ?? true}
			onchange={(e) => void toggleStrava('stravaUpload', e.currentTarget)}
		/>
	</SettingRow>
	{#if account.me?.stravaUpload ?? true}
		<SettingRow
			label="Show my route’s map on Strava"
			hint="For routes you imported, without their first and last km. Whoever can see the activity sees where the route is."
			for="strava-map"
			error={stravaErrors.stravaMap}
		>
			<input
				id="strava-map"
				type="checkbox"
				class="switch"
				checked={account.me?.stravaMap ?? true}
				onchange={(e) => void toggleStrava('stravaMap', e.currentTarget)}
			/>
		</SettingRow>
	{/if}
{/if}

{#if signIns.length > 0}
	<SettingRow
		label="Add a sign-in"
		hint={shell
			? 'Opens this page in your browser.'
			: 'For this same account and its rides.'}
		stack
	>
		<div class="flex flex-wrap gap-2 sm:justify-end">
			{#each signIns as id (id)}
				<button onclick={() => connect(id)} class="btn btn-secondary btn-xs">
					{#if id === 'google'}
						<svg viewBox="0 0 24 24" class="h-4 w-4 shrink-0">
							{#each GOOGLE_G as seg (seg.fill)}
								<path d={seg.d} fill={seg.fill} />
							{/each}
						</svg>
					{:else if id === 'github'}
						<svg viewBox="0 0 24 24" class="h-4 w-4 shrink-0 fill-current">
							<path d={GITHUB_MARK} />
						</svg>
					{/if}
					Connect {providerName[id] ?? id}
				</button>
			{/each}
		</div>
	</SettingRow>
{/if}

{#if connectable.includes('strava')}
	<!-- Rides are recorded and .fit-exportable either way; Strava only adds
	     the automatic push, so the copy offers that and nothing more. -->
	<SettingRow
		label="Strava"
		hint={shell
			? 'Finished rides upload themselves. Opens in your browser.'
			: 'Finished rides upload themselves.'}
		stack
	>
		<!-- Strava's brand guidelines: their asset, unaltered, at its own
		     size, on every OAuth entry point — same rule as login (#549). -->
		<button onclick={() => connect('strava')} class="block shrink-0">
			<img
				src="/strava-connect.svg"
				alt="Connect with Strava"
				width="237"
				height="48"
			/>
		</button>
	</SettingRow>
{/if}
