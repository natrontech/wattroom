import { loadApi } from '#lib/api.ts';
import type { PageLoad } from './$types';

export interface ApiToken {
	id: string;
	name: string;
	createdAt: string;
	lastUsedAt?: string;
	// Marked for planning (#4207): its MCP coach also writes.
	write?: boolean;
	// An app the rider connected with a sign-in, such as Claude, rather than
	// a token they pasted somewhere (docs/spec/coach.md).
	app?: boolean;
}

export const load: PageLoad = async ({ fetch }) => {
	const res = await loadApi<{ tokens: ApiToken[] }>(fetch, '/api/tokens');
	// A failed read is not "no tokens": the section says so and offers the
	// retry (errors.md), instead of inviting a rider to mint a duplicate.
	return {
		tokens: res.ok ? (res.data?.tokens ?? []) : [],
		tokensError: res.ok ? null : res.error.message,
	};
};
