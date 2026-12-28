<script lang="ts">
	// The passkeys on this account (#782, ADR-0029) — a credential in the same
	// set as the sign-in providers beside it, which is why the last one can
	// never be removed.
	//
	// Rename and remove sit on the row as buttons rather than behind a context
	// menu: this is a settings surface, not something reached mid-ride, and
	// AGENTS.md asks that nothing live only in a menu.
	import Banner from './Banner.svelte';
	import SettingRow from './SettingRow.svelte';
	import Skeleton from './Skeleton.svelte';
	import { account } from '#lib/account.svelte.ts';
	import * as passkeys from '#lib/passkeys.ts';
	import { shellVersion } from '#lib/desktop.ts';
	import { LAST_WAY_IN, isLastWayIn } from '#lib/auth/last-way-in.ts';

	// Two different preconditions, and the rider can act on one of them
	// (#2256). The browser is theirs to change; whether this server derived a
	// relying party from WATTROOM_BASE_URL is the operator's, and a server
	// that did not leaves every route below unmounted — Add answered 404.
	const browserCan = passkeys.supported();
	const canPasskey = $derived(browserCan && account.passkeysAvailable);
	// The desktop shell's Chromium says it can, and then the prompt never
	// comes (ADR-0040, #2826): adding one happens in the browser. The list,
	// rename and remove are plain requests and stay here.
	const shell = shellVersion() !== null;

	let keys = $state<passkeys.Passkey[]>([]);
	let loaded = $state(false);
	// Why the list could not be read — the fourth state (errors.md, #1827),
	// distinct from `error`, which is a ceremony's own refusal.
	let loadError = $state<string | null>(null);
	let name = $state('');
	let busy = $state(false);
	let error = $state('');

	async function refresh() {
		const res = await passkeys.list();
		keys = res.keys;
		loadError = res.error;
		loaded = true;
	}
	// A plain `let`, not $state: the guard is not rendered, and a $state
	// written from an effect re-arms the effect (#2163).
	let asked = false;
	$effect(() => {
		if (canPasskey && !asked) {
			asked = true;
			void refresh();
		}
	});

	async function add() {
		busy = true;
		error = '';
		error = (await passkeys.add(name.trim() || 'Passkey')) ?? '';
		busy = false;
		if (!error) {
			name = '';
			await refresh();
			await account.load();
		}
	}

	// Renaming happens on the row (#2155). It used to call `prompt()`, which
	// Electron does not implement — "prompt() is and will not be supported" —
	// so in the desktop shell, which loads this same SPA (ADR-0037), Rename
	// did nothing and said nothing. In a browser it was an OS dialog with none
	// of the kit's shape. The add row above it is the same input-and-button, so
	// this is the pattern the surface already had.
	let renaming = $state<string | null>(null);
	let draft = $state('');
	function startRename(key: passkeys.Passkey) {
		renaming = key.id;
		draft = key.name;
	}
	async function commitRename(key: passkeys.Passkey) {
		const next = draft.trim();
		renaming = null;
		if (next === '' || next === key.name) return;
		error = (await passkeys.rename(key.id, next)) ?? '';
		await refresh();
	}

	// Asked first: nothing puts a credential back, and the authenticator
	// cannot re-create this one (errors.md, #1493).
	async function remove(key: passkeys.Passkey) {
		if (!(await passkeys.confirmRemoval(key))) return;
		error = (await passkeys.remove(key.id)) ?? '';
		await refresh();
		// The count of ways in moved (#2879): the providers' Disconnect reads it.
		await account.load();
	}
	// The server refuses the last way in; Remove says so first (#2879).
	const lastWayIn = $derived(isLastWayIn(account.me));

	const when = (iso?: string) =>
		iso ? new Date(iso).toLocaleDateString() : 'never used';
</script>

<!-- Rows of the panel this stands in: the offer, then each key. -->
{#if !browserCan}
	<SettingRow
		label="Passkeys"
		hint="This browser cannot use them. Try a recent Chrome, Safari or Firefox."
	/>
{:else if !canPasskey}
	<SettingRow
		label="Passkeys"
		hint="Off on this server. Whoever runs it needs to set WATTROOM_BASE_URL to the address WattRoom is served from."
	/>
{:else}
	{#if shell}
		<SettingRow
			label="Passkeys"
			hint="Added in your browser: the app cannot show the prompt."
			stack
		>
			<button
				onclick={() =>
					window.open(`${location.origin}/settings/profile`, '_blank')}
				class="btn btn-secondary btn-xs shrink-0"
			>
				Open this page in your browser
			</button>
		</SettingRow>
	{:else}
		<SettingRow
			label="Passkeys"
			hint="Sign in with your phone, password manager or security key."
			{error}
			stack
		>
			<div class="flex shrink-0 items-center gap-2">
				<input
					bind:value={name}
					maxlength="40"
					placeholder="Phone, YubiKey…"
					aria-label="name for the passkey"
					class="input input-xs min-w-0 flex-1 sm:w-36"
				/>
				<button
					onclick={add}
					disabled={busy}
					class="btn btn-secondary btn-xs shrink-0"
				>
					{busy ? 'Waiting…' : 'Add a passkey'}
				</button>
			</div>
		</SettingRow>
	{/if}
	{#if shell && error}
		<div class="py-3.5"><Banner>{error}</Banner></div>
	{/if}

	{#if !loaded}
		<div class="py-3.5"><Skeleton rows={2} class="h-5" /></div>
	{:else if loadError}
		<div class="py-3.5">
			<Banner tone="error">
				{loadError}
				{#snippet action()}
					<button onclick={() => void refresh()} class="btn-link text-xs">
						Retry
					</button>
				{/snippet}
			</Banner>
		</div>
	{:else}
		{#each keys as key (key.id)}
			{#if renaming === key.id}
				<div class="setting-row !gap-2">
					<!-- svelte-ignore a11y_autofocus -->
					<input
						bind:value={draft}
						maxlength="40"
						autofocus
						aria-label="rename {key.name}"
						onkeydown={(e) => {
							if (e.key === 'Enter') void commitRename(key);
							if (e.key === 'Escape') renaming = null;
						}}
						class="input input-xs min-w-0 flex-1"
					/>
					<button
						onclick={() => void commitRename(key)}
						class="btn btn-secondary btn-xs"
					>
						Save
					</button>
					<button
						onclick={() => (renaming = null)}
						class="btn btn-ghost btn-xs"
					>
						Keep it
					</button>
				</div>
			{:else}
				<SettingRow
					label={key.name}
					hint="Added {when(key.createdAt)} · {key.lastUsedAt
						? `last used ${when(key.lastUsedAt)}`
						: 'never used'}"
				>
					<div class="flex shrink-0">
						<button
							onclick={() => startRename(key)}
							class="btn btn-ghost btn-xs"
							aria-label="Rename {key.name}"
						>
							Rename
						</button>
						<button
							onclick={() => remove(key)}
							disabled={lastWayIn}
							title={lastWayIn ? LAST_WAY_IN : undefined}
							class="btn btn-ghost btn-xs"
							aria-label="Remove {key.name}"
						>
							Remove
						</button>
					</div>
				</SettingRow>
			{/if}
		{/each}
	{/if}
{/if}
