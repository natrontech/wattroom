/**
 * The last way into an account cannot be taken away (#2879): the server
 * refuses it (refuseIfLastCredential), so the profile says so before the
 * click instead of asking "are you sure" and then being refused. `credentials`
 * counts providers, passkeys and a verified address; absent, nothing is
 * disabled and the server's refusal still stands.
 */
export const LAST_WAY_IN =
	'This is the only way into your account. Add another first: an email address, a passkey or a sign-in provider.';

export function isLastWayIn(
	me: { credentials?: number } | null | undefined,
): boolean {
	return me?.credentials === 1;
}
