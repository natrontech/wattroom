import { redirect } from '@sveltejs/kit';

// The recovery link is gone: a code mailed to the address signs in. Alarm
// mails sent before that still link here, so this sends them to sign-in.
export function load() {
	redirect(307, '/login');
}
