/**
 * The three things every person in WattRoom already carries: their page, the
 * DM thread, and the ask to be friends. Built in one place so a friend in the
 * sidebar and a member of a crew say the same words in the same order (#486).
 * A poke joins them wherever one can land (#2721), and every one of them can
 * be hidden (#3202).
 */
import Activity from '@lucide/svelte/icons/activity';
import BellRing from '@lucide/svelte/icons/bell-ring';
import Crown from '@lucide/svelte/icons/crown';
import Eye from '@lucide/svelte/icons/eye';
import EyeOff from '@lucide/svelte/icons/eye-off';
import GlassWater from '@lucide/svelte/icons/glass-water';
import MessageSquare from '@lucide/svelte/icons/message-square';
import MessageSquareMore from '@lucide/svelte/icons/message-square-more';
import ShieldBan from '@lucide/svelte/icons/shield-ban';
import ThumbsUp from '@lucide/svelte/icons/thumbs-up';
import User from '@lucide/svelte/icons/user';
import UserPlus from '@lucide/svelte/icons/user-plus';
import Volume2 from '@lucide/svelte/icons/volume-2';
import VolumeX from '@lucide/svelte/icons/volume-x';
import { api } from '#lib/api.ts';
import { here, withBack } from '#lib/back-link.ts';
import { friends, type Friend } from '#lib/friends/friends.svelte.ts';
import { hiddenRiders } from '#lib/hidden-riders.svelte.ts';
import type { MenuEntry, MenuItem } from '#lib/context-menu.svelte.ts';
import { connectionInfo } from '#lib/channel/connection-info.svelte.ts';
import { channelConnection } from '#lib/channel/connection.svelte.ts';
import { RIDER_FADER, percent } from '#lib/sound/fader.ts';
import { mixer } from '#lib/sound/mixer.svelte.ts';
import { people } from '#lib/people.svelte.ts';
import { pokeFriend, threadOf } from '#lib/poke.ts';
import { toasts } from '#lib/toast.svelte.ts';

/**
 * Asking by id is allowed across a shared channel (ADR-0024), so the menu never
 * needs the friend code.
 */
async function askToBeFriends(id: string): Promise<void> {
	const res = await api('/api/friends', {
		method: 'POST',
		json: { userId: id },
	});
	if (res.ok) toasts.push('Friend request sent.');
	else toasts.push(res.error.message, { tone: 'error' });
}

/**
 * A rider's volume travels with the rider (#874): first in their menu wherever
 * they are drawn, while you hear them. The call answers that, not the caller:
 * half the surfaces forgot to, so a right-click on a name had no volume. Out of
 * the call there is none, since a fader that changes nothing you hear is noise.
 */
function volumeItems(id: string): MenuEntry[] {
	const call = channelConnection.call;
	if (!call?.av.voice[id]) return [];
	const { av, live } = call;
	const name =
		live?.tick?.roster?.find((r) => r.id === id)?.name ?? people.face(id)?.name;
	const was = mixer.riderGain(id);
	return [
		{
			kind: 'slider',
			label: 'Volume, only for you',
			icon: Volume2,
			...RIDER_FADER,
			value: Math.round(was * 100),
			format: (value) => percent(value / 100),
			onInput: (value) => av.setRiderGain(id, value / 100, name),
		},
		was === 0
			? {
					label: 'Unmute for you',
					icon: Volume2,
					onSelect: () => av.setRiderGain(id, 1, name),
				}
			: {
					label: 'Mute for you',
					icon: VolumeX,
					onSelect: () => {
						av.setRiderGain(id, 0, name);
						toasts.push(`You no longer hear ${name ?? 'them'}.`, {
							undo: () => av.setRiderGain(id, was, name),
						});
					},
				},
		'separator',
	];
}

/**
 * A poke, where one can land (#2721): a friend's from anywhere, as a line in
 * your thread — with words, from the thread's own box — and anyone else's
 * only across the voice channel you share. Nowhere to land, no entry: a
 * disabled Poke on every person in the app says nothing a rider can act on.
 *
 * A bottle is a poke's sibling from the roadside (#3022), and lands only on a
 * rider riding the session in the channel you share — the hub's own rule, so
 * the entry is never one that would be refused. A cheer for them goes with
 * it (#3116): the world draws it over their head, so only a rider on the
 * road gets one.
 */
function pokeItems(
	id: string,
	go: (href: string) => void,
	friendship: Friend['status'] | undefined,
): MenuItem[] {
	const friend = friends.list?.find((f) => f.id === id);
	const live = channelConnection.current?.live;
	const beside = live?.tick?.roster?.find((r) => r.id === id);
	const bottle: MenuItem[] =
		beside?.inSession && live
			? [
					{
						label: 'Hand up a bottle',
						icon: GlassWater,
						onSelect: () => live.bottle(id),
					},
					{
						label: `Cheer ${beside.name}`,
						icon: ThumbsUp,
						onSelect: () => live.cheer('thumbs-up', id),
					},
				]
			: [];
	if (friendship === 'accepted') {
		const name = friend?.name ?? people.face(id)?.name ?? 'them';
		return [
			{
				label: 'Poke',
				icon: BellRing,
				onSelect: () => void pokeFriend(id, name),
			},
			{
				label: 'Poke with a message…',
				icon: MessageSquareMore,
				onSelect: () => go(`${threadOf(id)}?poke`),
			},
			...bottle,
		];
	}
	if (beside && live)
		return [
			{ label: 'Poke', icon: BellRing, onSelect: () => live.poke(id) },
			...bottle,
		];
	return [];
}

export function personMenu(
	id: string,
	go: (href: string) => void,
	options: {
		/** The object IS the conversation — a DM head, not a person. */
		conversation?: boolean;
		/** You: there is no DM to yourself, and no friending yourself. */
		you?: boolean;
		/**
		 * Their standing with you, where the surface knows it (#2169). With
		 * one — a friend, or an ask either way — "Add friend" is not offered:
		 * the server refuses it with "There is already a request or friendship
		 * with them", which is a toast a rider gets for pressing something
		 * that could never work (errors.md, ux.md). Left out, the friends list
		 * every page has read answers.
		 */
		friendship?: Friend['status'];
		/** The crew's ban, passed only where the viewer may ban this person. */
		ban?: () => void;
		/** The coach's hand-off, passed only by the coach (#2636). */
		handoff?: { name: string; onSelect: () => void };
	} = {},
): MenuEntry[] {
	const riderPage: MenuItem = {
		label: 'Rider page',
		icon: User,
		onSelect: () => go(withBack(`/u/${id}`, here())),
	};
	const message: MenuItem = {
		label: options.conversation ? 'Open the conversation' : 'Message',
		icon: MessageSquare,
		onSelect: () => go(`/messages/dm/${id}`),
		disabled: options.you,
	};
	const friendship =
		options.friendship ?? friends.list?.find((f) => f.id === id)?.status;
	const friend: MenuItem | undefined = friendship
		? undefined
		: {
				label: 'Add friend',
				icon: UserPlus,
				onSelect: () => void askToBeFriends(id),
				disabled: options.you,
			};
	const pokes = options.you ? [] : pokeItems(id, go, friendship);
	// The person leads with what a click on the object already does.
	const items: MenuEntry[] = options.conversation
		? [message, riderPage]
		: [riderPage, message];
	if (friend) items.push(friend);
	items.splice(2, 0, ...pokes);
	// A voice channel's verb too, beside the poke.
	if (options.handoff && !options.you)
		items.splice(2 + pokes.length, 0, {
			label: `Hand the session to ${options.handoff.name}`,
			icon: Crown,
			onSelect: options.handoff.onSelect,
		});
	// Their connection, as numbers (#2131) — offered only where the voice
	// channel has an answer, which is the channel you are connected to and the
	// people in it. Off
	// every other surface by the same rule the fader follows: an entry that
	// opens an empty panel is worse than no entry. It is offered on your OWN
	// row too, unlike everything above it, because your own is the only row
	// that carries an address.
	if (channelConnection.current?.live?.tick?.roster?.some((r) => r.id === id))
		items.push({
			label: 'Connection',
			icon: Activity,
			onSelect: () => connectionInfo.open(id),
		});
	// Hiding them (#3202): reversible, so no danger token and no separator —
	// the ban below it is the crew's, and the one that parts anybody.
	if (!options.you) {
		const name =
			people.face(id)?.name ??
			friends.list?.find((f) => f.id === id)?.name ??
			'They';
		items.push(
			hiddenRiders.has(id)
				? {
						label: 'Show this rider again',
						icon: Eye,
						onSelect: () => void hiddenRiders.show(id, name),
					}
				: {
						label: 'Hide this rider',
						icon: EyeOff,
						onSelect: () => void hiddenRiders.hide(id, name),
					},
		);
	}
	// Last, after a separator (ux.md). The tile used to append this itself, so
	// the same griefer was bannable from their tile and not from the roster row
	// two hundred pixels away (#951).
	if (options.ban && !options.you)
		items.push('separator', {
			label: 'Ban from the crew',
			icon: ShieldBan,
			onSelect: options.ban,
			danger: true,
		});
	return options.you ? items : [...volumeItems(id), ...items];
}
