import { untrack } from 'svelte';
import { goto } from '$app/navigation';
import { page } from '$app/state';
import { takePickerDoor } from './doors';

export type PickerDoor = NonNullable<ReturnType<typeof takePickerDoor>>;

/**
 * Opens the picker an address asks for, once, and takes the ask off it. A
 * shallow move leaves `page.url` as it was and hands `page.state` back new,
 * so an effect that reads both finds the same door for ever: it froze the
 * page. Only the address is followed, and one already answered is let be.
 */
export function onPickerDoor(open: (door: PickerDoor) => void): void {
	let answered = '';
	$effect(() => {
		const url = page.url;
		untrack(() => {
			const door = takePickerDoor(url);
			if (!door || url.href === answered) {
				if (!door) answered = '';
				return;
			}
			answered = url.href;
			void goto(door.rest, {
				shallow: true,
				replace: true,
				state: page.state,
			});
			open(door);
		});
	});
}
