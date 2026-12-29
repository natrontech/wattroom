<script lang="ts">
	// The Notifications section of Settings (#202, ADR-0042; #1330). Five
	// things a browser can say and the section says each of them: on, off,
	// blocked — the rider once pressed Block and no prompt will ever show
	// again — allowed but unable to show one, and not supported at all, as on
	// iOS Safari in a tab.
	import { account } from '#lib/account.svelte.ts';
	import SettingRow from '#lib/components/SettingRow.svelte';
	import SettingsSection from '#lib/components/SettingsSection.svelte';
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
		{ kind: 'dm', label: 'Direct messages and pokes' },
		{ kind: 'session', label: "Sessions you're going to, 10 minutes before" },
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

<SettingsSection title="Notifications">
	<div class="setting-row max-sm:flex-col max-sm:items-stretch max-sm:gap-2.5">
		<div class="min-w-0">
			<p class="text-sm font-medium">On this device</p>
			<p class="text-muted mt-0.5 text-[13px] leading-snug" role="status">
				{#if !notify.supported}
					This browser cannot show them. Add WattRoom to your home screen, or
					use the desktop app.
				{:else if blocked}
					Blocked by this browser. Allow notifications for this site in its site
					settings, then turn them on here.
				{:else if notify.failed}
					This browser could not set them up, so none reach you. Check your
					connection, then try again. A private window never can.
				{:else if notify.enabled}
					On, while this window is hidden or behind another app.
				{:else if shellVersion()}
					Off. Nothing reaches you while the app is behind another window.
				{:else}
					Off. This browser asks once for permission.
				{/if}
			</p>
			{#if tested && notify.enabled && !notify.failed && !blocked}
				<p class="mt-1.5 text-[13px] leading-snug" role="status">
					{#if shellVersion()}
						Sent. Nothing appeared? Allow WattRoom in your system's notification
						settings.
					{:else}
						Sent. Nothing appeared? Your browser or system is blocking
						notifications for this site.
					{/if}
				</p>
			{/if}
		</div>
		{#if notify.supported && notify.enabled && !blocked}
			<div class="flex shrink-0 flex-wrap gap-2">
				<button
					class="btn btn-secondary btn-xs"
					disabled={testing}
					onclick={sendTest}
				>
					Send a test notification
				</button>
				<button class="btn btn-ghost btn-xs" onclick={() => notify.disable()}>
					Turn off
				</button>
			</div>
		{:else if notify.supported && !blocked}
			<button
				class="btn btn-primary btn-xs shrink-0"
				onclick={() => void turnOn()}
			>
				Turn on notifications
			</button>
		{/if}
	</div>
	{#if pushKey && push.supported}
		<div class="py-3.5">
			<h3 class="eyebrow">While WattRoom is closed</h3>
			{#each pushKinds as { kind, label } (kind)}
				<label
					class="flex min-h-10 cursor-pointer items-center justify-between gap-4 text-sm pointer-coarse:min-h-11"
				>
					<span class="min-w-0">{label}</span>
					<input
						type="checkbox"
						class="switch"
						checked={push.kinds.includes(kind)}
						disabled={push.busy || blocked || push.blocked}
						onchange={(e) => void setPush(e.currentTarget, kind)}
					/>
				</label>
			{/each}
			{#if push.error}
				<p class="text-danger mt-1 text-[13px]" role="alert">{push.error}</p>
			{/if}
		</div>
	{/if}
	{#if account.me?.mailAvailable}
		<!-- One switch, four mails (ADR-0030): say so, or a rider signs up for
		     one and gets four. -->
		<SettingRow
			label="Email me about sessions in my crews"
			for="mail-sessions"
			error={mailError}
		>
			{#snippet hint()}
				{#if pending}
					Confirm your address first: the link is in your inbox.
				{:else if !verified}
					Needs a confirmed address: add one in <a
						href="/settings/profile"
						class="btn-link"
					>
						You
					</a>.
				{:else}
					Planned, moved, cancelled, and an hour before.
				{/if}
			{/snippet}
			<input
				id="mail-sessions"
				type="checkbox"
				class="switch"
				checked={account.me.notifyPlanned ?? false}
				disabled={!verified}
				onchange={(e) => void setPlanned(e.currentTarget)}
			/>
		</SettingRow>
	{/if}
</SettingsSection>
