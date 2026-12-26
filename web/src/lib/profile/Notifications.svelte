<script lang="ts">
	// The Notifications section of Settings (#202, ADR-0042; #1330). Five
	// things a browser can say and the section says each of them: on, off,
	// blocked — the rider once pressed Block and no prompt will ever show
	// again — allowed but unable to show one, and not supported at all, as on
	// iOS Safari in a tab.
	import { account } from '#lib/account.svelte.ts';
	import { shellVersion } from '#lib/desktop.ts';
	import { notify } from '#lib/notify.svelte.ts';
	import { push, type PushKind } from '#lib/push.svelte.ts';

	// The one email switch (ADR-0030's `notify_planned`) lives here with the
	// other notifications, not in the profile form (#1828). A toggle saves
	// itself (errors.md: undo over confirm); the address it needs is typed in
	// on the profile, and MailAvailable hides the whole thing on a server
	// that cannot send.
	// Only a verified address is ever mailed (ADR-0030; the targets query
	// says so structurally), so the switch waits for the link, not the
	// typing (#1906) — ticked while pending, it saved and nothing arrived.
	const verified = $derived(!!account.me?.emailVerified);
	const pending = $derived(!!account.me?.emailPending && !verified);
	let mailError = $state<string | null>(null);
	// The box goes back when the save does not land (#2181): `checked` is
	// read from the account, so a refused save leaves the tick the rider's
	// click put there with nothing behind it — the switch says "on" and the
	// mail never comes.
	async function setPlanned(box: HTMLInputElement) {
		const on = box.checked;
		const me = account.me;
		if (!me) return;
		mailError = null;
		const err = await account.save({
			displayName: me.displayName,
			ftpWatts: me.ftpWatts,
			weightKg: me.weightKg,
			notifyPlanned: on,
		});
		if (err) {
			mailError = err.message;
			box.checked = !on;
		}
	}

	let blocked = $state(notify.permission === 'denied');
	async function turnOn() {
		blocked = (await notify.enable()) === 'denied';
	}
	// Web Push, one switch per kind. Only where it can work: a server with a
	// key, a browser with a push service (an iPhone only from the home
	// screen, where the line above already says so), never the desktop app.
	const pushKey = $derived(account.me?.pushKey);
	const pushKinds: { kind: PushKind; label: string }[] = [
		{ kind: 'dm', label: 'A direct message or a poke' },
		{ kind: 'session', label: "A session you're going to, 10 minutes before" },
		{ kind: 'call', label: 'Someone in your crew starts a call' },
	];
	async function setPush(box: HTMLInputElement, kind: PushKind) {
		if (!pushKey) return;
		await push.set(pushKey, kind, box.checked);
		box.checked = push.kinds.includes(kind);
	}

	// One you can see (#1440): the switch only promises; this shows, and says
	// "Sent" only when it did.
	let tested = $state(false);
	let testing = $state(false);
	async function sendTest() {
		testing = true;
		tested = await notify.test();
		testing = false;
		blocked = notify.permission === 'denied';
	}
</script>

<section class="panel panel-xl mt-8">
	<h2 class="font-display font-bold">Notifications</h2>
	<div class="mt-3 flex flex-wrap items-center gap-3">
		<p class="text-muted min-w-56 flex-1 text-sm leading-relaxed" role="status">
			{#if !notify.supported}
				This browser cannot show notifications. Add WattRoom to your home
				screen, or use the desktop app, and they work.
			{:else if blocked}
				Blocked by this browser: it will not ask again. Allow notifications for
				this site in the browser's site settings, then turn them on here.
			{:else if notify.failed}
				This browser could not set up notifications, so none reach you. Check
				your connection, then try again. A private window never can.
			{:else if notify.enabled}
				On. A message, someone arriving, a session starting or a poke reaches
				you while this window is hidden or behind another app.
			{:else if shellVersion()}
				Off. Nothing reaches you while the app is behind another window.
			{:else}
				Off. Turn it on and this browser asks once for permission.
			{/if}
		</p>
		{#if notify.supported && notify.enabled && !blocked}
			<button class="btn btn-primary" disabled={testing} onclick={sendTest}>
				Send a test notification
			</button>
			<button class="btn btn-secondary" onclick={() => notify.disable()}>
				Turn off
			</button>
		{:else if notify.supported && !blocked}
			<button class="btn btn-primary" onclick={() => void turnOn()}>
				Turn on notifications
			</button>
		{/if}
	</div>
	{#if tested && notify.enabled && !notify.failed && !blocked}
		<p class="text-muted mt-3 text-sm leading-relaxed">
			{#if shellVersion()}
				Sent. If nothing appeared, your system is asking whether to allow
				WattRoom's notifications, or has them switched off in its notification
				settings.
			{:else}
				Sent. If nothing appeared, this browser or your system is blocking
				notifications for this site.
			{/if}
		</p>
	{/if}
	{#if pushKey && push.supported}
		<div class="border-ink/5 mt-5 border-t pt-4">
			<span class="eyebrow">while WattRoom is closed</span>
			{#each pushKinds as { kind, label } (kind)}
				<label class="text-muted flex min-h-11 items-center gap-2 text-sm">
					<input
						type="checkbox"
						checked={push.kinds.includes(kind)}
						disabled={push.busy || blocked || push.blocked}
						onchange={(e) => void setPush(e.currentTarget, kind)}
					/>
					<span>{label}</span>
				</label>
			{/each}
			{#if push.error}
				<p class="text-danger mt-2 text-xs">{push.error}</p>
			{/if}
		</div>
	{/if}
	{#if account.me?.mailAvailable}
		<div class="border-ink/5 mt-5 border-t pt-4">
			<span class="eyebrow">email</span>
			<label class="text-muted mt-2 flex items-start gap-2 text-sm">
				<input
					type="checkbox"
					checked={account.me.notifyPlanned ?? false}
					disabled={!verified}
					onchange={(e) => void setPlanned(e.currentTarget)}
					class="mt-1"
				/>
				<span>
					<!-- One switch, four mails (ADR-0030): say so, or a rider
					     signs up for one and gets four. -->
					Email me about sessions in my crews — planned, moved, cancelled, and an
					hour before
					{#if pending}
						<span class="text-muted block text-xs">
							Confirm your address first — the link is in your inbox.
						</span>
					{:else if !verified}
						<span class="text-muted block text-xs">
							Needs a confirmed email address first — add one on <a
								href="/settings/profile"
								class="btn-link"
							>
								Profile
							</a>.
						</span>
					{/if}
				</span>
			</label>
			{#if mailError}
				<p class="text-danger mt-2 text-xs">{mailError}</p>
			{/if}
		</div>
	{/if}
</section>
