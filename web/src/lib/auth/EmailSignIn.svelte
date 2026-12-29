<script lang="ts">
	// Sign-in by emailed code: address, ten letters, and a name the first
	// time. The server never says whether an address has an account before
	// the code proves the mailbox, so the name step appears only when finish
	// asks for it.
	//
	// Every code still in the inbox works, in any browser, so a page opened
	// again after a reload goes straight back to the code.
	import Banner from '#lib/components/Banner.svelte';
	import { api } from '#lib/api.ts';
	import {
		codeAsked,
		forgetCodeAsked,
		rememberCodeAsked,
	} from '#lib/auth/code-asked.ts';

	let { onsignedin }: { onsignedin: () => void | Promise<void> } = $props();

	const LENGTH = 10;
	const askedBefore = codeAsked();
	let step = $state<'email' | 'code' | 'name'>(askedBefore ? 'code' : 'email');
	let address = $state(askedBefore ?? '');
	let code = $state('');
	/** The code last sent on its own, so one letter too many is not a second try. */
	let submitted = '';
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

	function clearCode() {
		code = '';
		submitted = '';
	}

	async function send() {
		busy = true;
		fieldError = '';
		error = '';
		// Kept as asked: the field can be edited while the mail goes out.
		const to = address.trim();
		const res = await api<void>('/api/auth/email/start', {
			method: 'POST',
			json: { email: to },
		});
		busy = false;
		// Refused with the field "code": no more mail for now, and a code that
		// works is in the inbox already.
		if (res.ok || res.error.field === 'code') {
			address = to;
			rememberCodeAsked(to);
			clearCode();
			step = 'code';
		}
		if (!res.ok) fail(res.error);
		return res.ok;
	}

	async function start(event: SubmitEvent) {
		event.preventDefault();
		if (busy || !address.trim()) return;
		await send();
	}

	async function resend() {
		if (busy) return;
		resent = false;
		resent = await send();
	}

	function otherAddress() {
		forgetCodeAsked();
		step = 'email';
		clearCode();
		resent = false;
		fieldError = '';
		error = '';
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
			forgetCodeAsked();
			await onsignedin();
			return;
		}
		// The code was right and the address is new: ask for a name, then
		// send the same code again.
		if (res.error.field === 'name' && step === 'code') {
			step = 'name';
			return;
		}
		// Expired while the name was typed: back to where a new one is asked for.
		if (res.error.field === 'code') step = 'code';
		fail(res.error);
	}

	// Ten letters typed or pasted is the whole answer: no extra tap on a bike.
	function onCodeInput() {
		code = code
			.replace(/[^a-z]/gi, '')
			.toUpperCase()
			.slice(0, LENGTH);
		if (code.length < LENGTH) submitted = '';
		else if (code !== submitted && !busy) {
			submitted = code;
			void finish();
		}
	}
</script>

{#if step === 'email'}
	<form onsubmit={start} class="text-left">
		<label class="block">
			<span class="eyebrow">Your email</span>
			<input
				bind:this={field}
				type="email"
				bind:value={address}
				maxlength="254"
				autocomplete="email"
				class="input mt-1.5 w-full py-3 text-base"
				placeholder="you@example.com"
				aria-describedby={fieldError ? 'email-code-error' : undefined}
			/>
		</label>
		{#if fieldError}
			<p id="email-code-error" class="text-danger mt-2 text-sm">{fieldError}</p>
		{/if}
		{#if error}
			<div class="mt-3"><Banner>{error}</Banner></div>
			<!-- No mail for now, but one from earlier may hold a code that works. -->
			<p class="mt-2 text-sm">
				<button
					type="button"
					class="btn-link"
					disabled={busy || !address.trim()}
					onclick={() => {
						error = '';
						step = 'code';
					}}
				>
					I already have a code
				</button>
			</p>
		{/if}
		<button
			type="submit"
			disabled={busy || !address.trim()}
			class="btn btn-primary btn-lg mt-4 w-full"
		>
			{busy ? 'Sending…' : 'Email me a code'}
		</button>
		<p class="text-muted mt-2.5 text-center text-sm">
			New here? The code makes your account.
		</p>
	</form>
{:else if step === 'code'}
	<form onsubmit={finish} class="text-left">
		<p class="text-muted">
			Your code is in the inbox of
			<span class="text-ink font-medium break-words">{address.trim()}</span>.
		</p>
		<label class="mt-5 block">
			<span class="eyebrow">Ten-letter code</span>
			<input
				bind:this={field}
				bind:value={code}
				oninput={onCodeInput}
				autocomplete="one-time-code"
				autocapitalize="characters"
				autocorrect="off"
				spellcheck="false"
				class="input mt-1.5 w-full py-3 text-center font-mono text-xl tracking-[0.15em]"
				placeholder="XXXXXXXXXX"
				aria-describedby={fieldError ? 'email-code-error' : undefined}
			/>
		</label>
		{#if fieldError}
			<p id="email-code-error" class="text-danger mt-2 text-sm">{fieldError}</p>
		{/if}
		{#if error}
			<div class="mt-3"><Banner>{error}</Banner></div>
		{/if}
		<button
			type="submit"
			disabled={busy || code.length !== LENGTH}
			class="btn btn-primary btn-lg mt-4 w-full"
		>
			{busy ? 'Checking…' : 'Sign in'}
		</button>
		<p class="text-muted mt-4 flex flex-wrap justify-between gap-x-4 text-sm">
			<button
				type="button"
				onclick={otherAddress}
				disabled={busy}
				class="btn-link link-standalone pointer-coarse:min-h-11"
			>
				Use a different address
			</button>
			<button
				type="button"
				onclick={resend}
				disabled={busy}
				class="btn-link link-standalone pointer-coarse:min-h-11"
			>
				{resent ? 'Sent again' : 'Send a new code'}
			</button>
		</p>
	</form>
{:else}
	<form onsubmit={finish} class="text-left">
		<p class="text-muted">New here. What should your crew call you?</p>
		<label class="mt-5 block">
			<span class="eyebrow">Your name</span>
			<input
				bind:this={field}
				bind:value={name}
				maxlength="60"
				autocomplete="nickname"
				class="input mt-1.5 w-full py-3 text-base"
				aria-describedby={fieldError ? 'email-code-error' : undefined}
			/>
		</label>
		{#if fieldError}
			<p id="email-code-error" class="text-danger mt-2 text-sm">{fieldError}</p>
		{/if}
		{#if error}
			<div class="mt-3"><Banner>{error}</Banner></div>
		{/if}
		<button
			type="submit"
			disabled={busy || !name.trim()}
			class="btn btn-primary btn-lg mt-4 w-full"
		>
			{busy ? 'Making your account…' : 'Start riding'}
		</button>
	</form>
{/if}
