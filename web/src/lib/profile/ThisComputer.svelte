<script lang="ts">
	// What WattRoom does to a rider's machine rather than inside its own
	// window, beside Notifications: launch at login (#1313) and the tray icon
	// (#3843). Nothing renders in a browser, and a switch renders only where
	// the shell can act on it, rather than one that fails on click (ux.md).
	//
	// Launch at login is off by default and never turned on by an install:
	// nobody expects a cycling app in their login items. The tray icon is off
	// by default on macOS, where the Dock already brings the window back, and
	// on elsewhere, where it is the only way back to a hidden window. Both are
	// undone from here — never by editing OS config.
	import SettingRow from '#lib/components/SettingRow.svelte';
	import SettingsSection from '#lib/components/SettingsSection.svelte';
	import {
		launchAtLogin,
		setLaunchAtLogin,
		setTrayIcon,
		shellPlatform,
		trayIcon,
		trayName,
		type ShellSwitch,
	} from '#lib/desktop.ts';

	let login = $state<ShellSwitch | null>(null);
	let icon = $state<ShellSwitch | null>(null);
	let saving = $state(false);
	const mac = shellPlatform() === 'darwin';
	const tray = trayName(shellPlatform());
	// Where a hidden WattRoom is found again: the Dock on macOS, the icon elsewhere.
	const home = mac ? 'the Dock' : tray;
	// Windows and Linux without the icon show the window at login: hidden,
	// there would be no way back to it.
	const startsHidden = $derived(mac || icon?.enabled === true);

	$effect(() => {
		void launchAtLogin().then((state) => (login = state));
		void trayIcon().then((state) => (icon = state));
	});

	// The box goes back when the change does not land, the way the mail
	// switch next door does (#2181): `checked` is read from the shell's
	// answer, so a refused change would otherwise leave a tick the rider's
	// click put there with nothing behind it.
	async function toggle(
		box: HTMLInputElement,
		set: (on: boolean) => Promise<ShellSwitch | null>,
		keep: (next: ShellSwitch) => void,
	) {
		const on = box.checked;
		saving = true;
		const next = await set(on);
		saving = false;
		if (!next) {
			box.checked = !on;
			return;
		}
		keep(next);
		box.checked = next.enabled;
	}
</script>

{#if login?.supported || icon?.supported}
	<SettingsSection title="This computer">
		{#if login?.supported}
			<SettingRow
				label="Start WattRoom when I sign in to this computer"
				hint="{startsHidden
					? `It starts hidden in ${home}.`
					: 'It opens its window.'} While it runs, your crews see you online."
				for="launch-at-login"
				error={login.error}
			>
				<input
					id="launch-at-login"
					type="checkbox"
					class="switch"
					checked={login.enabled}
					disabled={saving}
					onchange={(e) =>
						void toggle(e.currentTarget, setLaunchAtLogin, (n) => (login = n))}
				/>
			</SettingRow>
		{/if}
		{#if icon?.supported}
			<SettingRow
				label="Show WattRoom in {tray}"
				hint={mac
					? undefined
					: 'Closing the window keeps it running there. Without the icon, closing the window quits WattRoom.'}
				for="tray-icon"
				error={icon.error}
			>
				<input
					id="tray-icon"
					type="checkbox"
					class="switch"
					checked={icon.enabled}
					disabled={saving}
					onchange={(e) =>
						void toggle(e.currentTarget, setTrayIcon, (n) => (icon = n))}
				/>
			</SettingRow>
		{/if}
	</SettingsSection>
{/if}
