/**
 * The address this tab last had a sign-in code mailed to, so that a reload,
 * or a phone dropping the tab while the rider reads the mail, comes back to
 * the code field instead of an empty email field.
 */
const KEY = 'wattroom.signin.asked';

/** The server's codeTTL: past it, there is no code left to type. */
const TTL_MS = 30 * 60_000;

export function rememberCodeAsked(address: string): void {
	try {
		sessionStorage.setItem(KEY, JSON.stringify({ address, at: Date.now() }));
	} catch {
		// Blocked storage: a reload starts at the email field.
	}
}

export function forgetCodeAsked(): void {
	try {
		sessionStorage.removeItem(KEY);
	} catch {
		// Nothing was kept either.
	}
}

export function codeAsked(): string | null {
	try {
		const kept = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
		if (typeof kept?.address !== 'string' || !kept.address) return null;
		const age = Date.now() - kept.at;
		return age >= 0 && age < TTL_MS ? kept.address : null;
	} catch {
		return null;
	}
}
