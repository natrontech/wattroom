/**
 * Everything about a crew that is a page or two away (#1257): the menu on its
 * row in the switcher, and behind the "…" on its Home, so the two cannot
 * disagree.
 */
import { goto } from '$app/navigation';
import { account } from '#lib/account.svelte.ts';
import type { MenuEntry } from '#lib/context-menu.svelte.ts';
import {
	leaveCrewFlow,
	MAIN_CREW_LABEL,
	makeMainCrewFlow,
	shareInviteLink,
} from '#lib/crew-flows.ts';
import type { CrewRef } from '#lib/crew-types.ts';
import { presence } from '#lib/presence.svelte.ts';
import { shareVerb } from '#lib/share.ts';
import Link from '@lucide/svelte/icons/link';
import LogOut from '@lucide/svelte/icons/log-out';
import Settings from '@lucide/svelte/icons/settings';
import Star from '@lucide/svelte/icons/star';
import Users from '@lucide/svelte/icons/users';

export function crewMenu(
	c: Pick<CrewRef, 'id' | 'name' | 'code' | 'role'> & { members?: number },
): MenuEntry[] {
	const owner = c.role === 'owner';
	const entries: MenuEntry[] = [
		{
			label: 'Members',
			icon: Users,
			onSelect: () => void goto(`/crew/${c.id}/members`),
		},
	];
	if (owner || c.role === 'admin')
		entries.push({
			label: 'Settings',
			icon: Settings,
			onSelect: () => void goto(`/crew/${c.id}/settings`),
		});
	if (c.code) {
		const code = c.code;
		entries.push({
			label: `${shareVerb()} invite link`,
			icon: Link,
			onSelect: () => void shareInviteLink(code),
		});
	}
	// The main crew (#2144): only a choice when there is one to make.
	if (presence.crews.length > 1 && account.me?.homeCrewId !== c.id)
		entries.push({
			label: MAIN_CREW_LABEL,
			icon: Star,
			onSelect: () => void makeMainCrewFlow(c),
		});
	// Disabled with the reason rather than withheld (ux.md): the owner's route
	// out is handing the crew on, or its channels with nobody to hand it to
	// (#2837).
	entries.push('separator', {
		label: 'Leave the crew',
		icon: LogOut,
		danger: true,
		disabled: owner,
		hint: !owner
			? undefined
			: c.members === 1
				? 'delete its channels instead'
				: 'hand the crew on first',
		onSelect: () => void leaveCrewFlow(c),
	});
	return entries;
}
