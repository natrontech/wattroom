<script lang="ts">
	import { copyText } from '#lib/copy.ts';
	// API tokens for a rider's own tools (ADR-0017): read-only, unless the
	// rider ticks planning, which lets its MCP coach save workouts and plan
	// sessions in their crews (#4207).
	//
	// Its own file because it is its own thing: four pieces of state and three
	// requests that nothing else on the profile page touches, and the secret
	// exists client-side only in `fresh`, until the rider hides it. The page
	// was 758 lines and this was the largest section that owed it nothing
	// (#686 — long, not tangled).
	import { api } from '#lib/api.ts';
	import Banner from '#lib/components/Banner.svelte';
	import SettingsSection from '#lib/components/SettingsSection.svelte';
	import Copy from '@lucide/svelte/icons/copy';
	import TokenList from './TokenList.svelte';
	import { untrack } from 'svelte';
	import type { ApiToken } from '../../routes/(app)/settings/data/+page';

	let {
		initial,
		initialError = null,
	}: { initial: ApiToken[]; initialError?: string | null } = $props();

	// A seed, not a binding: the list is ours to own once mounted, which
	// is what `untrack` says out loud (the page used the same idiom).
	let tokens = $state<ApiToken[]>(untrack(() => initial));
	let name = $state('');
	let write = $state(false);
	let fresh = $state<string | null>(null);
	let error = $state<string | null>(null);
	// The list failed to load (#1330's audit): said above the form, with the
	// retry, rather than rendered as an empty list.
	let loadError = $state<string | null>(untrack(() => initialError));

	async function load() {
		const res = await api<{ tokens: ApiToken[] }>('/api/tokens');
		if (res.ok) {
			tokens = res.data?.tokens ?? [];
			loadError = null;
		} else loadError = res.error.message;
	}

	async function create() {
		const res = await api<ApiToken & { token: string }>('/api/tokens', {
			method: 'POST',
			json: { name: name.trim(), write },
		});
		if (!res.ok) {
			error = res.error.message;
			return;
		}
		error = null;
		name = '';
		write = false;
		fresh = res.data.token;
		await load();
	}

	// "Copy it now" with nothing to press was a long-press-and-drag on a phone
	// against a 68-character string, and getting it wrong cost the token.
	// Never the token itself in the fallback (ADR-0012's rule about secrets is
	// the same one): where it is is the help, not what it is.
	const copy = (text: string) =>
		copyText(text, 'Copied.', {
			message: 'Could not copy — select the text and copy it yourself.',
			seconds: 8,
		});
	// The connector URL is the one thing a rider types into Claude; Claude
	// finds the sign-in from there (docs/spec/coach.md).
	const connector = `${location.origin}/mcp`;
	const codeAdd = `claude mcp add --transport http wattroom ${connector}`;
	const mcpAdd = $derived(
		fresh ? `${codeAdd} --header "Authorization: Bearer ${fresh}"` : '',
	);
</script>

{#snippet copyable(text: string, label: string)}
	<div class="flex items-center gap-3">
		<code class="min-w-0 flex-1 font-mono text-[13px] break-all select-all">
			{text}
		</code>
		<button
			onclick={() => void copy(text)}
			class="btn btn-secondary btn-xs shrink-0"
			aria-label={label}
		>
			<Copy size={12} /> Copy
		</button>
	</div>
{/snippet}

<SettingsSection
	title="Coach access"
	hint="Let Claude read your training, and plan it if you allow. It sees your own rides only. What it reads goes to its provider, under their terms."
>
	<div class="py-3.5">
		<p class="text-sm font-medium">Connect Claude</p>
		<div class="mt-1">
			{@render copyable(connector, 'copy the connector URL')}
		</div>
		<p class="text-muted mt-1 text-[13px] leading-snug">
			In Claude: Settings › Connectors › add a custom connector with this URL,
			choose Connect, then Allow.
		</p>
	</div>
	{#if loadError}
		<div class="py-3.5">
			<Banner tone="error">
				{loadError}
				{#snippet action()}
					<button onclick={() => void load()} class="btn-link text-xs">
						Retry
					</button>
				{/snippet}
			</Banner>
		</div>
	{/if}
	<TokenList bind:tokens onError={(message) => (error = message)} />
	{#if error}
		<div class="py-3.5"><Banner tone="error">{error}</Banner></div>
	{/if}
	<!-- A new token's secret: out of the fold, since it is never shown again. -->
	{#if fresh}
		<div class="bg-ink/5 -mx-4 px-4 py-4 sm:-mx-5 sm:px-5" role="status">
			<p class="text-sm font-medium">Copy it now: it is never shown again.</p>
			<div class="mt-2">{@render copyable(fresh, 'copy the token')}</div>
			<p class="text-muted mt-3 text-[13px]">For Claude Code:</p>
			<div class="mt-1">{@render copyable(mcpAdd, 'copy the command')}</div>
			<button
				onclick={() => (fresh = null)}
				class="btn btn-ghost btn-xs mt-2 -ml-3"
			>
				Done, hide it
			</button>
		</div>
	{/if}
	<details>
		<summary class="cursor-pointer py-3.5 text-sm font-medium">
			Claude Code
		</summary>
		<div class="pb-4 pl-5">
			{@render copyable(codeAdd, 'copy the Claude Code command')}
			<p class="text-muted mt-1 text-[13px]">
				Then <code class="font-mono">/mcp</code> to sign in.
			</p>
		</div>
	</details>
	<details>
		<summary class="cursor-pointer py-3.5 text-sm font-medium">
			Personal tokens
		</summary>
		<form
			class="pb-4 pl-5"
			onsubmit={(e) => {
				e.preventDefault();
				void create();
			}}
		>
			<p class="text-muted text-[13px]">
				For a script or a tool that cannot sign in.
			</p>
			<label class="mt-3 flex items-start gap-3 text-sm">
				<input type="checkbox" class="mt-0.5" bind:checked={write} />
				<span class="min-w-0">
					<span class="block font-medium">Let it plan workouts</span>
					<span class="text-muted mt-0.5 block text-[13px] leading-snug">
						It also sees your crews' schedules and plans sessions there in your
						name, and your crew is mailed.
					</span>
				</span>
			</label>
			<div class="mt-3 flex flex-wrap gap-2">
				<input
					bind:value={name}
					maxlength="60"
					placeholder="Name, e.g. claude coach"
					aria-label="token name"
					class="input min-w-0 flex-1 basis-48"
				/>
				<button class="btn btn-secondary" disabled={!name.trim()}>
					Create token
				</button>
			</div>
		</form>
	</details>
</SettingsSection>
