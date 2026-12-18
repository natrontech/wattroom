<script lang="ts">
	// Sign-in by emailed code: address, six digits, and a name the first
	// time. The server never says whether an address has an account before
	// the code proves the mailbox, so the name step appears only when finish
	// asks for it.
	import Banner from '#lib/components/Banner.svelte';
	import { api } from '#lib/api.ts';

	let { onsignedin }: { onsignedin: () => void | Promise<void> } = $props();

	let step = $state<'email' | 'code' | 'name'>('email');
	let address = $state('');
	let code = $state('');
	let name = $state('');
	let busy = $state(false);
	/** The field's own refusal, shown under it. */
	let fieldError = $state('');
	/** Anything else the server or the network answered. */
	let error = $state('');
	let resent = $state(false);
	let field = $state<HTMLInputElement | null>(null);

	// Each step's one field takes the cursor (ux.md: a text-first task).
	$effect(() => {
		void step;
		queueMicrotask(() => field?.focus());
	});

	function fail(e: { message: string; field?: string }) {
		if (e.field) fieldError = e.message;
		else error = e.message;
	}

	async function send() {
		busy = true;
		fieldError = '';
		error = '';
		const res = await api<void>('/api/auth/email/start', {
			method: 'POST',
			json: { email: address.trim() },
		});
		busy = false;
		if (res.ok) return true;
		fail(res.error);
		return false;
	}

	async function start(event: SubmitEvent) {
		event.preventDefault();
		if (busy || !address.trim()) return;
		if (await send()) {
			code = '';
			step = 'code';
		}
	}

	async function resend() {
		if (busy) return;
		resent = false;
		code = '';
		resent = await send();
	}

	async function finish(event?: SubmitEvent) {
		event?.preventDefault();
		if (busy) return;
		busy = true;
		fieldError = '';
		error = '';
		const res = await api<{ created: boolean }>('/api/auth/email/finish', {
			method: 'POST',
			json: { email: address.trim(), code, name: name.trim() },
		});
		busy = false;
		if (res.ok) {
			await onsignedin();
			return;
		}
		// The code was right and the address is new: ask for a name, then
		// send the same code again.
		if (res.error.field === 'name' && step === 'code') {
			step = 'name';
			return;
		}
		fail(res.error);
	}

	// Six digits typed or pasted is the whole answer: no extra tap on a bike.
	function onCodeInput() {
		code = code.replace(/\D/g, '').slice(0, 6);
		if (code.length === 6) void finish();
	}
</script>

{#if step === 'email'}
	<form onsubmit={start} class="text-left">
		<label class="block">
			<span class="eyebrow">your email</span>
			<input
				bind:this={field}
				type="email"
				bind:value={address}
				maxlength="254"
				autocomplete="email"
				class="input mt-1 w-full"
				placeholder="you@example.com"
				aria-describedby={fieldError ? 'email-code-error' : undefined}
			/>
		</label>
		{#if fieldError}
			<p id="email-code-error" class="text-danger mt-2 text-xs">{fieldError}</p>
		{/if}
		{#if error}
			<div class="mt-3"><Banner>{error}</Banner></div>
		{/if}
		<button
			type="submit"
			disabled={busy || !address.trim()}
			class="btn btn-primary btn-lg mt-3 w-full"
		>
			{busy ? 'Sending…' : 'Email me a code'}
		</button>
		<p class="text-muted mt-1.5 text-center text-[11px]">
			New here? The code makes your account.
		</p>
	</form>
{:else if step === 'code'}
	<form onsubmit={finish} class="text-left">
		<p class="text-sm">
			Code sent to <span class="font-medium">{address.trim()}</span>.
		</p>
		<label class="mt-3 block">
			<span class="eyebrow">six-digit code</span>
			<input
				bind:this={field}
				bind:value={code}
				oninput={onCodeInput}
				inputmode="numeric"
				autocomplete="one-time-code"
				maxlength="6"
				class="input font-display mt-1 w-full text-center text-2xl tracking-[0.5em]"
				placeholder="000000"
				aria-describedby={fieldError ? 'email-code-error' : undefined}
			/>
		</label>
		{#if fieldError}
			<p id="email-code-error" class="text-danger mt-2 text-xs">{fieldError}</p>
		{/if}
		{#if error}
			<div class="mt-3"><Banner>{error}</Banner></div>
		{/if}
		<button
			type="submit"
			disabled={busy || code.length !== 6}
			class="btn btn-primary btn-lg mt-3 w-full"
		>
			{busy ? 'Checking…' : 'Sign in'}
		</button>
		<p class="text-muted mt-3 flex justify-between text-xs">
			<button
				type="button"
				onclick={() => {
					step = 'email';
					fieldError = '';
					error = '';
				}}
				class="btn-link"
			>
				Use a different address
			</button>
			<button type="button" onclick={resend} disabled={busy} class="btn-link">
				{resent ? 'Sent again' : 'Send a new code'}
			</button>
		</p>
	</form>
{:else}
	<form onsubmit={finish} class="text-left">
		<p class="text-sm">New here. What should your crew call you?</p>
		<label class="mt-3 block">
			<span class="eyebrow">your name</span>
			<input
				bind:this={field}
				bind:value={name}
				maxlength="60"
				autocomplete="nickname"
				class="input mt-1 w-full"
				aria-describedby={fieldError ? 'email-code-error' : undefined}
			/>
		</label>
		{#if fieldError}
			<p id="email-code-error" class="text-danger mt-2 text-xs">{fieldError}</p>
		{/if}
		{#if error}
			<div class="mt-3"><Banner>{error}</Banner></div>
		{/if}
		<button
			type="submit"
			disabled={busy || !name.trim()}
			class="btn btn-primary btn-lg mt-3 w-full"
		>
			{busy ? 'Making your account…' : 'Start riding'}
		</button>
	</form>
{/if}
