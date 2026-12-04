import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	browserSignInUrl,
	desktopNonce,
	detectOS,
	formatBytes,
	installerOS,
	isNewer,
	launchAtLogin,
	mayRefuseLeaving,
	setTrayIcon,
	trayIcon,
	onShellNavigate,
	parseRelease,
	setLaunchAtLogin,
	setShellBadge,
	setShellPlace,
	shellUpdate,
	trayName,
} from './desktop';

// The shape GitHub's releases/latest returns for what desktop-release.yml
// publishes: the installers, and the blockmaps and update manifests
// electron-builder leaves beside them.
const RELEASE = {
	tag_name: 'desktop-v0.2.0',
	html_url:
		'https://github.com/natrontech/wattroom-releases/releases/tag/desktop-v0.2.0',
	assets: [
		{
			name: 'WattRoom-0.2.0-mac-arm64.dmg',
			browser_download_url: 'https://x/WattRoom-0.2.0-mac-arm64.dmg',
			size: 128377524,
		},
		{
			name: 'WattRoom-0.2.0-mac-arm64.dmg.blockmap',
			browser_download_url: 'https://x/WattRoom-0.2.0-mac-arm64.dmg.blockmap',
			size: 136180,
		},
		{
			name: 'latest-mac.yml',
			browser_download_url: 'https://x/latest-mac.yml',
			size: 353,
		},
		{
			name: 'WattRoom-0.2.0-win-x64.exe',
			browser_download_url: 'https://x/WattRoom-0.2.0-win-x64.exe',
			size: 90000000,
		},
		{
			name: 'WattRoom-0.2.0-linux-x64.AppImage',
			browser_download_url: 'https://x/WattRoom-0.2.0-linux-x64.AppImage',
			size: 110000000,
		},
		{
			name: 'wattroom-desktop_0.2.0_amd64.deb',
			browser_download_url: 'https://x/wattroom-desktop_0.2.0_amd64.deb',
			size: 80000000,
		},
	],
};

describe('detectOS', () => {
	it.each([
		[
			'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/537.36 Chrome/128',
			'mac',
		],
		[
			'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128',
			'windows',
		],
		['Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/128', 'linux'],
		[
			'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 Chrome/128',
			'other',
		],
		[
			'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) Safari/604.1',
			'phone',
		],
		['Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/128 Mobile', 'phone'],
		['curl/8.4.0', 'other'],
	])('%s → %s', (ua, os) => {
		expect(detectOS(ua)).toBe(os);
	});
});

describe('installerOS', () => {
	it('keys on the extension, not the name', () => {
		expect(installerOS('anything.dmg')).toBe('mac');
		expect(installerOS('WattRoom Setup 0.1.0.exe')).toBe('windows');
		expect(installerOS('a.AppImage')).toBe('linux');
		expect(installerOS('a_amd64.deb')).toBe('linux');
	});
	it('ignores what electron-builder leaves beside the installers', () => {
		expect(installerOS('WattRoom-0.2.0-mac-arm64.dmg.blockmap')).toBeNull();
		expect(installerOS('latest-mac.yml')).toBeNull();
	});
});

describe('parseRelease', () => {
	it('keeps the installers and drops the rest', () => {
		const r = parseRelease(RELEASE);
		expect(r?.version).toBe('0.2.0');
		expect(r?.page).toBe(RELEASE.html_url);
		expect(r?.installers.map((i) => [i.os, i.name])).toEqual([
			['mac', 'WattRoom-0.2.0-mac-arm64.dmg'],
			['windows', 'WattRoom-0.2.0-win-x64.exe'],
			['linux', 'WattRoom-0.2.0-linux-x64.AppImage'],
			['linux', 'wattroom-desktop_0.2.0_amd64.deb'],
		]);
		expect(r?.installers[0].bytes).toBe(128377524);
	});
	it('refuses anything that is not a desktop release', () => {
		expect(parseRelease(null)).toBeNull();
		expect(parseRelease({})).toBeNull();
		expect(parseRelease({ tag_name: '2026.09.5', assets: [] })).toBeNull();
		expect(parseRelease({ message: 'Not Found' })).toBeNull();
	});
	it('survives a release with no assets yet', () => {
		expect(parseRelease({ tag_name: 'desktop-v0.3.0' })).toEqual({
			version: '0.3.0',
			installers: [],
			page: 'https://github.com/natrontech/wattroom-releases/releases',
		});
	});
});

describe('isNewer', () => {
	it('compares numbers, not strings', () => {
		expect(isNewer('0.2.0', '0.1.9')).toBe(true);
		expect(isNewer('0.10.0', '0.9.0')).toBe(true);
		expect(isNewer('1.0', '0.9.9')).toBe(true);
	});
	it('is quiet on the same version, an older one, or one it cannot read', () => {
		expect(isNewer('0.1.0', '0.1.0')).toBe(false);
		expect(isNewer('0.1.0', '0.2.0')).toBe(false);
		expect(isNewer('0.2.0-beta.1', '0.1.0')).toBe(false);
		expect(isNewer('0.2.0', '0.0.0')).toBe(true);
		expect(isNewer('0.2.0', 'dev')).toBe(false);
	});
});

describe('isNewer with CalVer', () => {
	it('counts the way the server and the shell both do', () => {
		expect(isNewer('2026.09.2', '2026.09.1')).toBe(true);
		expect(isNewer('2026.09.10', '2026.09.9')).toBe(true);
		expect(isNewer('2026.10.1', '2026.09.46')).toBe(true);
		expect(isNewer('2026.09.1', '0.1.0')).toBe(true);
		// electron-builder writes the unpadded form into the app bundle; it is
		// the same version, not a newer one.
		expect(isNewer('2026.09.1', '2026.9.1')).toBe(false);
	});
});

describe('formatBytes', () => {
	it('rounds to whole megabytes and says nothing for an unknown size', () => {
		expect(formatBytes(128377524)).toBe('122 MB');
		expect(formatBytes(0)).toBe('');
	});
});

describe('the browser sign-in handoff', () => {
	it('accepts only a nonce shaped like one the shell made', () => {
		const ok = 'a'.repeat(32);
		expect(desktopNonce(new URLSearchParams({ desktop: ok }))).toBe(ok);
		expect(desktopNonce(new URLSearchParams({ desktop: 'short' }))).toBeNull();
		expect(
			desktopNonce(new URLSearchParams({ desktop: 'has space ' + ok })),
		).toBeNull();
		expect(desktopNonce(new URLSearchParams())).toBeNull();
	});
	it('sends the browser to our own login page with the nonce', () => {
		expect(browserSignInUrl('https://wattroom.ch', 'n'.repeat(20))).toBe(
			`https://wattroom.ch/login?desktop=${'n'.repeat(20)}`,
		);
	});
});

describe('shellUpdate', () => {
	afterEach(() => {
		delete (globalThis as { wattroom?: unknown }).wattroom;
	});

	it('is null in a browser, and in a shell missing either half', () => {
		expect(shellUpdate()).toBeNull();
		// desktop-v2026.9.4 and older: a bridge, but no updater behind it.
		(globalThis as { wattroom?: unknown }).wattroom = { version: '2026.9.4' };
		expect(shellUpdate()).toBeNull();
		// Half a bridge is not one: a row that announces an update it cannot
		// install is worse than no row.
		(globalThis as { wattroom?: unknown }).wattroom = { onUpdate: vi.fn() };
		expect(shellUpdate()).toBeNull();
		(globalThis as { wattroom?: unknown }).wattroom = {
			installUpdate: vi.fn(),
		};
		expect(shellUpdate()).toBeNull();
	});

	it('is the bridge when the shell carries both halves of it', () => {
		// A renamed key here degrades to "no update row, ever" with nothing
		// logged anywhere, which is the failure this test exists for.
		const bridge = { onUpdate: vi.fn(), installUpdate: vi.fn() };
		(globalThis as { wattroom?: unknown }).wattroom = {
			version: '2026.9.8',
			...bridge,
		};
		expect(shellUpdate()?.installUpdate).toBe(bridge.installUpdate);
	});
});

describe('launch at login, seen from the app (#1313)', () => {
	afterEach(() => {
		delete (globalThis as { wattroom?: unknown }).wattroom;
	});

	it('is null in a browser and in a shell that has no such bridge', async () => {
		await expect(launchAtLogin()).resolves.toBeNull();
		await expect(setLaunchAtLogin(true)).resolves.toBeNull();
		(globalThis as { wattroom?: unknown }).wattroom = { version: '2026.9.9' };
		await expect(launchAtLogin()).resolves.toBeNull();
		await expect(setLaunchAtLogin(true)).resolves.toBeNull();
	});

	it('takes the shell at its word, and nothing that is not one', async () => {
		const answer = { supported: true, enabled: true, error: null };
		const setLogin = vi.fn().mockResolvedValue(answer);
		(globalThis as { wattroom?: unknown }).wattroom = {
			launchAtLogin: vi.fn().mockResolvedValue(answer),
			setLaunchAtLogin: setLogin,
		};
		await expect(launchAtLogin()).resolves.toEqual(answer);
		await expect(setLaunchAtLogin(true)).resolves.toEqual(answer);
		expect(setLogin).toHaveBeenCalledWith(true);

		// A shell that answers with something else must hide the setting, not
		// draw a switch whose state is a guess.
		(globalThis as { wattroom?: unknown }).wattroom = {
			launchAtLogin: vi.fn().mockResolvedValue({ enabled: true }),
		};
		await expect(launchAtLogin()).resolves.toBeNull();
	});

	it('carries the refusal back rather than swallowing it', async () => {
		(globalThis as { wattroom?: unknown }).wattroom = {
			setLaunchAtLogin: vi.fn().mockResolvedValue({
				supported: true,
				enabled: false,
				error: 'Your system did not add WattRoom to your login items.',
			}),
		};
		// errors.md: the rider pressed something and is watching for a result.
		// Losing this leaves a switch that silently springs back.
		await expect(setLaunchAtLogin(true)).resolves.toMatchObject({
			enabled: false,
			error: expect.stringContaining('did not add WattRoom'),
		});
	});

	it('survives a bridge that throws', async () => {
		(globalThis as { wattroom?: unknown }).wattroom = {
			launchAtLogin: vi.fn().mockRejectedValue(new Error('no IPC')),
		};
		await expect(launchAtLogin()).resolves.toBeNull();
	});

	// The tray icon rides the same bridge (#3843). A crossed wire would turn
	// the rider's login items on when they asked for an icon.
	it('asks the tray switch, not the login item, about the icon', async () => {
		const answer = { supported: true, enabled: false, error: null };
		const setLogin = vi.fn();
		const setIcon = vi.fn().mockResolvedValue(answer);
		(globalThis as { wattroom?: unknown }).wattroom = {
			setLaunchAtLogin: setLogin,
			trayIcon: vi.fn().mockResolvedValue(answer),
			setTrayIcon: setIcon,
		};
		await expect(trayIcon()).resolves.toEqual(answer);
		await expect(setTrayIcon(false)).resolves.toEqual(answer);
		expect(setIcon).toHaveBeenCalledWith(false);
		expect(setLogin).not.toHaveBeenCalled();
		// A shell older than the switch hides it.
		(globalThis as { wattroom?: unknown }).wattroom = {
			setLaunchAtLogin: setLogin,
		};
		await expect(trayIcon()).resolves.toBeNull();
	});

	it('names the tray the way each platform does', () => {
		expect(trayName('darwin')).toBe('the menu bar');
		expect(trayName('win32')).toBe('the notification area');
		expect(trayName('linux')).toBe('the system tray');
		expect(trayName(null)).toBe('the system tray');
	});
});

describe('the tray’s voice channel and its way back (#1313)', () => {
	afterEach(() => {
		delete (globalThis as { wattroom?: unknown }).wattroom;
	});

	it('does nothing at all in a browser', () => {
		expect(() => setShellPlace({ path: '/r/x', name: 'X' })).not.toThrow();
		expect(() => onShellNavigate(() => {})).not.toThrow();
	});

	it('tells the shell which voice channel, and null when none', () => {
		const setRoom = vi.fn();
		(globalThis as { wattroom?: unknown }).wattroom = { setRoom };
		setShellPlace({ path: '/crew/7/v/12', name: 'Tuesday Night' });
		setShellPlace(null);
		expect(setRoom.mock.calls).toEqual([
			[{ path: '/crew/7/v/12', name: 'Tuesday Night' }],
			[null],
		]);
	});

	it('routes only to a path on our own root', () => {
		let handler: (to: unknown) => void = () => {};
		(globalThis as { wattroom?: unknown }).wattroom = {
			onNavigate: (cb: (to: unknown) => void) => (handler = cb),
		};
		const went: string[] = [];
		onShellNavigate((to) => went.push(to));
		// The shell checks this too; a second pair of eyes on the one thing
		// that turns a menu item into an open redirect.
		handler('https://evil.example/');
		handler('//evil.example/');
		handler('/\\evil.example/');
		handler(42);
		handler('/r/tuesday');
		expect(went).toEqual(['/r/tuesday']);
	});
});

// #4600: a page that refuses its unload is a Quit that does nothing in a
// shell that does not ask the rider.
describe('leaving mid-ride', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('may be refused in a browser, which asks', () => {
		expect(mayRefuseLeaving()).toBe(true);
	});

	it('may be refused in a shell that asks the rider itself', () => {
		vi.stubGlobal('wattroom', {
			version: '2026.11.2',
			asksBeforeLeaving: true,
		});
		expect(mayRefuseLeaving()).toBe(true);
	});

	it('never in an older shell, whose Quit would stop in silence', () => {
		vi.stubGlobal('wattroom', { version: '2026.11.1' });
		expect(mayRefuseLeaving()).toBe(false);
	});
});

describe('the unread badge', () => {
	afterEach(() => {
		delete (globalThis as { wattroom?: unknown }).wattroom;
		vi.unstubAllGlobals();
	});

	it('goes to the desktop shell, and only there, when there is one', () => {
		const setBadge = vi.fn();
		const setAppBadge = vi.fn(() => Promise.resolve());
		vi.stubGlobal('wattroom', { setBadge });
		vi.stubGlobal('navigator', { setAppBadge });
		setShellBadge(3);
		expect(setBadge).toHaveBeenCalledWith(3);
		expect(setAppBadge).not.toHaveBeenCalled();
	});

	it("puts the count on an installed app's icon, and clears it at zero", () => {
		const setAppBadge = vi.fn(() => Promise.resolve());
		const clearAppBadge = vi.fn(() => Promise.resolve());
		vi.stubGlobal('navigator', { setAppBadge, clearAppBadge });
		setShellBadge(2);
		setShellBadge(0);
		expect(setAppBadge).toHaveBeenCalledWith(2);
		expect(clearAppBadge).toHaveBeenCalledOnce();
	});

	it('does nothing where the browser has no badge', () => {
		vi.stubGlobal('navigator', {});
		expect(() => setShellBadge(1)).not.toThrow();
	});
});
