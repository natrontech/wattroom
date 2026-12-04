/**
 * Putting WattRoom on a phone's home screen (ADR-0090 made it installable).
 * Chrome and Edge hand the page their install prompt to raise from a click;
 * iOS has no prompt, and the way is Safari's Share sheet. Either is offered
 * once, quietly, in Settings · Devices, and never where a ride or a chat is.
 *
 * The prompt is kept from the browser's own bar on purpose: Android's
 * mini-infobar slid over the composer and the now bar on a first visit.
 * Chrome's menu and the address bar's install icon stay as they were.
 */

type PromptEvent = Event & {
	prompt(): Promise<void>;
	userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

/** How this device installs WattRoom, or null where it cannot or already has. */
export type InstallWay = 'prompt' | 'ios' | null;

export function installWay(env: {
	standalone: boolean;
	prompt: boolean;
	/** iOS's `navigator.standalone` exists: Safari's Share sheet installs. */
	ios: boolean;
}): InstallWay {
	if (env.standalone) return null;
	if (env.prompt) return 'prompt';
	return env.ios ? 'ios' : null;
}

const media = (query: string) =>
	typeof window !== 'undefined' && !!window.matchMedia?.(query).matches;

function standalone(): boolean {
	return (
		media('(display-mode: standalone)') ||
		media('(display-mode: fullscreen)') ||
		(typeof navigator !== 'undefined' &&
			(navigator as { standalone?: boolean }).standalone === true)
	);
}

let deferred = $state<PromptEvent | null>(null);
let installed = $state(standalone());

if (typeof window !== 'undefined') {
	window.addEventListener('beforeinstallprompt', (event) => {
		event.preventDefault();
		deferred = event as PromptEvent;
	});
	window.addEventListener('appinstalled', () => {
		deferred = null;
		installed = true;
	});
}

export const install = {
	/** This page runs as the installed app. */
	get installed() {
		return installed;
	},
	get way(): InstallWay {
		return installWay({
			standalone: installed,
			prompt: !!deferred,
			ios:
				typeof navigator !== 'undefined' &&
				'standalone' in navigator &&
				media('(pointer: coarse)'),
		});
	},
	/** Chrome's own install dialog, from a click. True once it is installed. */
	async prompt(): Promise<boolean> {
		const event = deferred;
		if (!event) return false;
		// A prompt answers once; the browser fires a fresh event if it may ask again.
		deferred = null;
		await event.prompt();
		const { outcome } = await event.userChoice;
		if (outcome === 'accepted') installed = true;
		return outcome === 'accepted';
	},
};
