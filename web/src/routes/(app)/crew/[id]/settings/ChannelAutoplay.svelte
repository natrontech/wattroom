<script lang="ts">
	import ListOrdered from '@lucide/svelte/icons/list-ordered';
	import Shuffle from '@lucide/svelte/icons/shuffle';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import Segmented from '#lib/components/Segmented.svelte';
	import Select from '#lib/components/Select.svelte';
	import SettingRow from '#lib/components/SettingRow.svelte';
	import { toasts } from '#lib/toast.svelte.ts';
	import {
		updateChannel,
		type CrewChannel,
		type ChannelAutoplay,
	} from '#lib/channels.ts';
	import type { PlaylistStore } from '#lib/channel/playlists.svelte.ts';

	// Autoplay is a voice channel's (#1422, ADR-0058): the switch, the order
	// and which of the crew's playlists it walks, kept by the crew's owner and
	// admins beside the channel's other settings, never in the jukebox column
	// a rider scans mid-ride. Saved on every change.
	let {
		channel,
		playlists,
		onsaved,
	}: {
		channel: CrewChannel;
		playlists: PlaylistStore;
		onsaved: (channel: CrewChannel) => void;
	} = $props();

	const autoplay = $derived<ChannelAutoplay>(
		channel.autoplay ?? { enabled: false, order: 'ordered' },
	);
	let saving = $state(false);

	async function save(next: Partial<ChannelAutoplay>) {
		saving = true;
		const res = await updateChannel(channel.id, { autoplay: next });
		saving = false;
		if (!res.ok) {
			toasts.push(res.error.message, { tone: 'error' });
			return false;
		}
		onsaved(res.data);
		return true;
	}

	const ORDERS = [
		{
			value: 'ordered',
			label: 'Ordered',
			icon: ListOrdered,
			hint: 'The playlist top to bottom, then again.',
		},
		{
			value: 'shuffled',
			label: 'Shuffled',
			icon: Shuffle,
			hint: 'The playlist in a fresh order each time.',
		},
		{
			value: 'smart',
			label: 'Smart',
			icon: Sparkles,
			hint: "Library tracks by this channel's taste and the session's cadence.",
		},
	] as const;
</script>

<SettingRow
	label="Autoplay"
	hint="Plays when nothing is queued. It never interrupts."
	for="{channel.id}-autoplay"
>
	<input
		id="{channel.id}-autoplay"
		type="checkbox"
		class="switch"
		checked={autoplay.enabled}
		onchange={async ({ currentTarget: box }) => {
			// Refused, nothing changed that would put the switch back.
			if (!(await save({ enabled: !autoplay.enabled })))
				box.checked = autoplay.enabled;
		}}
		disabled={saving}
	/>
</SettingRow>
<SettingRow
	label="Autoplay order"
	hint={ORDERS.find((order) => order.value === autoplay.order)?.hint}
	stack
>
	<Segmented
		options={ORDERS}
		value={autoplay.order}
		label="autoplay order in {channel.name}"
		disabled={saving}
		onpick={(order) => save({ order })}
	/>
</SettingRow>
<SettingRow
	label="Autoplay playlist"
	hint={playlists.loaded && playlists.all.length === 0
		? 'None yet: save one in the jukebox.'
		: autoplay.playlistId
			? undefined
			: autoplay.order === 'smart'
				? "Without one, from the members' libraries."
				: 'Ordered and Shuffled need one.'}
	stack
>
	<div class="w-full sm:w-72">
		<Select
			label="active playlist"
			disabled={saving}
			value={autoplay.playlistId ?? ''}
			options={[
				{ value: '', label: 'No playlist' },
				...playlists.all.map((playlist) => ({
					value: playlist.id,
					label: `${playlist.name} · ${playlist.trackCount} ${playlist.trackCount === 1 ? 'track' : 'tracks'}`,
				})),
			]}
			onchange={(playlistId) => save({ playlistId })}
		/>
	</div>
</SettingRow>
