/**
 * The signed-in account, when there is one (#16).
 *
 * Coexists with the localStorage profile rather than replacing it: signed out
 * (or on a server with no OAuth configured — every dev env today) the app works
 * exactly as before. The localStorage profile stays the source the ride screens
 * read; signing in syncs the server copy into it, so nothing ride-side needs to
 * know accounts exist.
 */
import { api } from '#lib/api.ts';
import { STOCK_CHEERS } from '#lib/icons.ts';
import { people } from '#lib/people.svelte.ts';
import type { StatusLine } from '#lib/protocol.ts';

export type ProfileSource = 'default' | 'manual' | 'ramp';

/** Whether the app, rather than the rider, chose this number (#1484). */
/**
 * Voice can be joined right now: configured, and answering (#2850). An older
 * server sends no avReachable, which reads as up — as it always did.
 */
export function voiceUp(me: Me | null | undefined): boolean {
	return !!me?.avEnabled && me.avReachable !== false;
}

export function unchosen(source: ProfileSource | undefined): boolean {
	return source === 'default';
}

export interface Me {
	id: string;
	displayName: string;
	/** The sign-in photo until the rider uploads one (#1353); then the
	 * server's own address, versioned so a replaced picture refetches. */
	avatarUrl?: string;
	/** Lifetime XP — level and ring derive from it (docs/SPEC.md). */
	totalXp?: number;
	ftpWatts: number;
	weightKg: number;
	/** Where each of those came from (#1484): `default` — nobody chose it,
	 * the account was created with the app's opening guess; `manual` — the
	 * rider set it; `ramp` — a ramp test measured it. Absent on a server
	 * that predates the fields, which reads as answered rather than putting
	 * a "starting guess" label on numbers that may well be measured. */
	ftpSource?: ProfileSource;
	weightSource?: ProfileSource;
	/** The HR anchor (ADR-0014), on the account since #1571. */
	lthr?: number;
	/** Your status line (ADR-0060), null when you have none. */
	statusLine?: StatusLine | null;
	/** When "send again" sends again — ISO 8601, absent once it can (#1608). */
	emailResendAt?: string;
	/** Filled when the 90-day curve outgrows the setting (#26). */
	suggestedFtp?: number;
	// The LTHR a hard solo ride suggests (#1620, docs/SPEC.md): the last-20-min
	// average HR of a qualifying ride, when it outgrows the set LTHR by >2 %.
	// Absent until the rider has an LTHR to outgrow.
	suggestedLthr?: number;
	best20m?: number;
	/** The commissaire's tap (ADR-0067, #3629): you race, and your weight
	 * has gone 90 days unconfirmed. The FTP prompt asks; never a gate. */
	weightConfirmDue?: boolean;
	providers?: string[];
	/** Providers plus passkeys — the ways into this account (#2879). */
	credentials?: number;
	/** LiveKit is configured — voice/camera affordances render at all (#219). */
	avEnabled?: boolean;
	/**
	 * LiveKit answered the server's last check (#2850). Configured and down,
	 * Join voice renders disabled with its hint instead of failing four ways.
	 */
	avReachable?: boolean;
	/** Giphy is configured — the composer's GIF button renders at all (#878). */
	gifsEnabled?: boolean;
	/** The server's VAPID key: Web Push is configured (server/internal/push).
	 * Absent, the push switches in Settings do not render. */
	pushKey?: string;
	stravaUpload?: boolean;
	/** Rides on your own routes go to Strava with their map; on until turned off. */
	stravaMap?: boolean;
	/** Email notifications for planned sessions (#117); the section hides
	 * entirely when the server cannot send (mailAvailable absent). */
	email?: string | null;
	notifyPlanned?: boolean;
	mailAvailable?: boolean;
	/** The address, which a mailed code signs in with (#781). `emailVerified`
	 * is the only one that means "this rider can be reached"; `emailPending`
	 * is an address waiting on its link; `emailRequired` marks an account
	 * onboarded with the requirement. */
	emailVerified?: boolean;
	emailPending?: string | null;
	emailRequired?: boolean;
	/** Appearance follows the account (#326): the palette choice JSON ("" =
	 * the default) and the scheme ("" = auto); null = never chosen anywhere. */
	accentPalette?: string | null;
	colorScheme?: string | null;
	/** The IANA zone last reported from a browser (#858). Session email is
	 * written in it; absent, the server falls back to its own. */
	timezone?: string | null;
	/** The crew the sidebar opens in on every device (#2144); absent until
	 * a rider in more than one crew picks it. */
	homeCrewId?: string | null;
	/** The crew's door you were sent to and have not joined (#2144): a code,
	 * while it still opens a crew and you are in none. */
	pendingInvite?: string;
	/** Your own reaction set (#2722): icon keys and emoji, the first four the
	 * mid-ride cheer buttons. The server fills in the base set. */
	cheers?: string[];
	/** Your figure (ADR-0073): null is the neutral value. */
	figure?: FigureChoice;
	/** A save or a skip has answered the figure card, on any device. */
	figureAsked?: boolean;
	/** What you wear in the cozy room (lounge/look.ts); absent is seeded from your id. */
	loungeLook?: string;
}

export type FigureBuild = 'slim' | 'athletic' | 'strong';
export interface FigureChoice {
	build: FigureBuild | null;
	heightCm: number | null;
	/** Index into the 8 skin swatches. */
	skin: number | null;
}

function createAccountStore() {
	let me = $state<Me | null>(null);
	let providers = $state<string[]>([]);
	// Whether a new account meets the address gate (ADR-0029) — said on the
	// sign-in page, before the gate is the first screen after it.
	let mailAvailable = $state(false);
	// Whether passkeys work on THIS server (#2256): the relying party comes
	// from WATTROOM_BASE_URL and a server that cannot derive one boots with
	// the passkey routes unmounted. passkeys.supported() answers a different
	// question — the browser's — so both surfaces ask both.
	let passkeysAvailable = $state(false);
	let loaded = $state(false);
	// The last providers read failed to reach the server at all — a first
	// load on a restarting server used to read as "no providers configured"
	// (audit 2026-09-09).
	let unreachable = $state(false);

	/**
	 * Which load is the current question. Home, the voice channel's shell, the
	 * landing page and the verify-email gate all call `load()`, the last of
	 * them on every `visibilitychange`, so a rider clicking around has several
	 * in flight at once and a slow one used to be able to answer last (#850).
	 */
	let asked = 0;

	let flying: Promise<void> | null = null;
	function load(): Promise<void> {
		const one = read().finally(() => {
			if (flying === one) flying = null;
		});
		return (flying = one);
	}

	async function read(): Promise<void> {
		const mine = ++asked;
		try {
			const [meRes, provRes] = await Promise.all([
				api<Me>('/api/me'),
				api<{
					providers?: string[];
					mailAvailable?: boolean;
					passkeysAvailable?: boolean;
				}>('/api/auth/providers'),
			]);
			if (mine !== asked) return;
			if (meRes.ok) {
				me = meRes.data;
				people.learn([{ ...me, name: me.displayName }]);
				void reportTimezone(meRes.data);
			} else if (meRes.error.error === 'unauthorized') {
				// The ONE answer that means signed out. A server that cannot be
				// reached, or a 500 from a session lookup that hit a database
				// blip, is a question that failed — not an answer about who this
				// is — and nulling `me` on one signed the rider out and took the
				// socket, the voice and the trainer with it (#850).
				me = null;
			}
			// Any failure (404 = server running without a database) stays hidden;
			// an unreachable server keeps whatever we were last told.
			if (provRes.ok) {
				providers = provRes.data.providers ?? [];
				mailAvailable = provRes.data.mailAvailable ?? false;
				passkeysAvailable = provRes.data.passkeysAvailable ?? false;
				unreachable = false;
			} else if (provRes.error.error === 'network') {
				unreachable = true;
			} else {
				providers = [];
				unreachable = false;
			}
		} finally {
			if (mine === asked) loaded = true;
		}
	}

	/**
	 * Tell the server where this rider is, so a session email names a time
	 * they recognise instead of the one on the server's clock (#858).
	 *
	 * Reported, never asked: the browser already knows, and a timezone picker
	 * would fail the 95% rule in AGENTS.md. Reporting on every load
	 * is also what makes it right after a rider moves. Fire-and-forget — a
	 * failed write costs a slightly wrong time in an email, not this page.
	 */
	async function reportTimezone(current: Me): Promise<void> {
		const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
		if (!zone || zone === current.timezone) return;
		const res = await api('/api/me/timezone', {
			method: 'PUT',
			json: { timezone: zone },
		});
		// load() runs on every visibilitychange, so remember it here too
		// rather than waiting for the next GET to echo it back.
		if (res.ok && me) me.timezone = zone;
	}

	return {
		get me() {
			return me;
		},
		get mailAvailable() {
			return mailAvailable;
		},
		get passkeysAvailable() {
			return passkeysAvailable;
		},
		get providers() {
			return providers;
		},
		get loaded() {
			return loaded;
		},
		get unreachable() {
			return unreachable;
		},
		/** What you react with, everywhere (#2722) — the stock set until you
		 * pick, or while signed out. */
		get cheers(): string[] {
			return me?.cheers?.length ? me.cheers : STOCK_CHEERS;
		},
		/** True while nobody has answered the figure card; false before the
		 * account has loaded, so the card never flashes at a loading rider. */
		get figureUnasked(): boolean {
			return !!me && !me.figureAsked;
		},
		load,
		/**
		 * A page arriving (#4565): the read already on its way is as fresh as
		 * one begun now, so it is that one. The shell starts one on every
		 * cold load, and each page under it used to start its own beside it.
		 */
		arrive: () => flying ?? load(),
		/** Returns a field-keyed error message, or null on success. */
		async save(next: {
			displayName: string;
			ftpWatts: number;
			weightKg: number;
			/** Claim a number as answered even when its value did not change
			 * (#1484) — the first-run ask, where keeping the prefilled 200 W
			 * IS the answer, and the ramp test's own save. Absent lets the
			 * server read it from the write, so an incidental PATCH of the
			 * current numbers leaves the guess a guess. */
			ftpSource?: Exclude<ProfileSource, 'default'>;
			weightSource?: Exclude<ProfileSource, 'default'>;
			/** Absent keeps the anchor; 0 clears it (#1571). */
			lthr?: number;
			stravaUpload?: boolean;
			stravaMap?: boolean;
			email?: string;
			notifyPlanned?: boolean;
		}): Promise<{ message: string; field?: string } | null> {
			const res = await api<Me>('/api/me', { method: 'PATCH', json: next });
			if (res.ok) {
				me = res.data;
				return null;
			}
			return res.error;
		},
		/** The main crew (#2144): one of yours, or the server says which. */
		async setHomeCrew(crewId: string): Promise<{ message: string } | null> {
			const res = await api<Me>('/api/me/home-crew', {
				method: 'PUT',
				json: { crewId },
			});
			if (res.ok) {
				me = res.data;
				return null;
			}
			return res.error;
		},
		/** Your reaction set (#2722); [] goes back to the stock set. */
		async setCheers(cheers: string[]): Promise<{ message: string } | null> {
			const res = await api<Me>('/api/me/cheers', {
				method: 'PUT',
				json: { cheers },
			});
			if (res.ok) {
				me = res.data;
				return null;
			}
			return res.error;
		},
		/** The figure card's answer; `{}` is a skip. */
		async setFigure(
			choice: Partial<FigureChoice>,
		): Promise<{ message: string } | null> {
			const res = await api<Me>('/api/me/figure', {
				method: 'PUT',
				json: choice,
			});
			if (res.ok) {
				me = res.data;
				return null;
			}
			return res.error;
		},
		/** What you wear in the cozy room; '' goes back to the seeded look. */
		async setLoungeLook(look: string): Promise<{ message: string } | null> {
			const res = await api<Me>('/api/me/lounge-look', {
				method: 'PUT',
				json: { look },
			});
			if (res.ok) {
				me = res.data;
				return null;
			}
			return res.error;
		},
		/** The rider's own picture (#1353) — the same reader as a pasted image. */
		async setAvatar(image: Blob): Promise<{ message: string } | null> {
			const res = await api<Me>('/api/me/avatar', {
				method: 'POST',
				body: image,
				headers: { 'content-type': image.type },
			});
			if (res.ok) {
				me = res.data;
				return null;
			}
			return res.error;
		},
		/** Your status line (ADR-0060): set it, or clear it with null. */
		async setStatusLine(
			next: {
				emoji?: string;
				emojiId?: string;
				text: string;
				expiresAt: string;
			} | null,
		): Promise<{ message: string; field?: string } | null> {
			const res = next
				? await api<StatusLine | undefined>('/api/me/status', {
						method: 'PUT',
						json: next,
					})
				: await api<undefined>('/api/me/status', { method: 'DELETE' });
			if (!res.ok) return res.error;
			if (me) {
				// A 204 is the server clearing it: nothing was left to set.
				me = { ...me, statusLine: res.data ?? null };
				people.learn([{ ...me, name: me.displayName }]);
			}
			return null;
		},
		/** XP landed (rider-lane.svelte.ts): the level everywhere is the new one. */
		earned(totalXp: number): void {
			if (!me) return;
			me.totalXp = Math.max(me.totalXp ?? 0, totalXp);
			people.learn([{ ...me, name: me.displayName }]);
		},
		async signOut(): Promise<void> {
			await api('/api/auth/logout', { method: 'POST' });
			me = null;
		},
	};
}

export const account = createAccountStore();
