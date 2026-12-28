import type { MenuEntry } from '#lib/context-menu.svelte.ts';
import { deleteRideAfterConfirm } from './delete-ride';
import { setRideShared, shareAction } from './share';
import Download from '@lucide/svelte/icons/download';
import ImageDown from '@lucide/svelte/icons/image-down';
import Lock from '@lucide/svelte/icons/lock';
import Pencil from '@lucide/svelte/icons/pencil';
import Trash2 from '@lucide/svelte/icons/trash-2';
import Users from '@lucide/svelte/icons/users';

/**
 * A ride row's verbs, as menu items (#486) — the history list's rows and
 * Home's recent three (#2171), which is the same ride on another surface and
 * had no menu at all. Delete opens the confirm rather than acting: unlike
 * sharing, it cannot be handed back by an undo toast (errors.md).
 *
 * `onDeleted` is how the caller's own list forgets the ride; a refused or
 * cancelled delete never calls it. The ride's own page opens the same menu
 * (#3687), with Delete last there too, and what only that page can open:
 * `onRename`, the box (#4209), `card`, the ride's picture (#2112), and
 * `onExport`, which its header has no room for on a phone.
 */
export function rideRowMenu<
	R extends Parameters<typeof deleteRideAfterConfirm>[0] & {
		sharedWithFriends: boolean;
	},
>(
	ride: R,
	onDeleted?: (ride: R) => void,
	onRename?: () => void,
	card?: { label: string; onSelect: () => void },
	onExport?: () => void,
): MenuEntry[] {
	return [
		{
			label: shareAction(ride.sharedWithFriends).label,
			icon: ride.sharedWithFriends ? Lock : Users,
			onSelect: () => void setRideShared(ride, !ride.sharedWithFriends),
		},
		...(onRename
			? [{ label: 'Rename', icon: Pencil, onSelect: onRename }]
			: []),
		...(card ? [{ ...card, icon: ImageDown }] : []),
		...(onExport
			? [{ label: 'Export .fit', icon: Download, onSelect: onExport }]
			: []),
		'separator',
		{
			label: 'Delete ride',
			icon: Trash2,
			danger: true,
			onSelect: () =>
				void deleteRideAfterConfirm(ride).then(
					(gone) => gone && onDeleted?.(ride),
				),
		},
	];
}
