<script lang="ts">
	import { people } from '#lib/people.svelte.ts';
	import StatusMark from '#lib/status-line/StatusMark.svelte';
	// The strip a coach's announcement draws as (#2408), at the top of the
	// Lounge and of Chat. It is persistent status, not a toast: a rider is on
	// a bike three metres from the screen and does not watch it (`ux.md`), so
	// the thing they must not miss waits for them rather than expiring while
	// they were pedalling.
	//
	// Nothing here composes one. The coach marks a line in chat — the menu
	// item lives on the message, where the sentence already is.
	import MessageText from '#lib/chat/MessageText.svelte';
	import { formatWhen } from '#lib/format.ts';
	import type { Announcement } from '#lib/channels.ts';
	import Megaphone from '@lucide/svelte/icons/megaphone';
	import X from '@lucide/svelte/icons/x';

	let {
		announcement,
		canClear = false,
		onclear,
	}: {
		announcement: Announcement | null;
		/** The coach's and the owner's, per docs/SPEC.md's roles matrix. */
		canClear?: boolean;
		/**
		 * Take it down. Undo, not a confirm (errors.md): the message is still
		 * in chat and can be marked again, and #1493's ask is for what cannot
		 * be undone. The undo toast is the caller's, because re-marking is a
		 * request rather than a local reversal.
		 */
		onclear?: () => void;
	} = $props();

	// A temporary line leaves at its time (#2644): nothing pings then, so an
	// open page takes it down by its own clock.
	let ranOut = $state(false);
	$effect(() => {
		const at = announcement?.expiresAt;
		ranOut = !!at && at <= Date.now();
		if (!at || ranOut) return;
		const timer = setTimeout(() => (ranOut = true), at - Date.now());
		return () => clearTimeout(timer);
	});
</script>

{#if announcement && !ranOut}
	<!-- Neon, not watt: ADR-0005 keeps the glow and the magenta for live data,
	     and a notice is chrome however much it matters. -->
	<!-- Opaque: in the lounge it hangs over the pixel room. -->
	<div
		class="border-neon/40 mb-4 flex items-start gap-3 rounded-lg border bg-[color-mix(in_oklab,var(--color-neon)_5%,var(--color-surface))] px-4 py-3"
	>
		<Megaphone size={16} class="text-muted mt-0.5 shrink-0" />
		<div class="min-w-0 flex-1">
			<!-- The line as chat draws it: its marks, its links and the crew's
			     own :emoji: (#2643), which plain text left as their names. -->
			<p class="text-sm">
				<MessageText text={announcement.text} preview={false} />
			</p>
			<p class="text-muted mt-1 flex items-center gap-1 text-xs">
				<span>{announcement.from}</span>
				<StatusMark
					line={people.face(announcement.fromId)?.statusLine}
					size={11}
				/>
				<span>· {formatWhen(announcement.at)}</span>
			</p>
		</div>
		{#if canClear}
			<button
				onclick={() => onclear?.()}
				class="text-muted hover:text-ink icon-btn shrink-0"
				aria-label="Take the announcement down"
				title="Take the announcement down"
			>
				<X size={16} />
			</button>
		{/if}
	</div>
{/if}
