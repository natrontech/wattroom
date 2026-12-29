<script lang="ts">
	// The thread's composer (#468, #672): one field. "+" holds everything that
	// is not words — a picture, a GIF, a timer, a poke — and one line above the
	// field says what is on or what went wrong. That line is always there, so
	// nothing that comes or goes in it moves the thread. What is written lives
	// on the thread's desk (desk.svelte.ts), not here.
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import BellRing from '@lucide/svelte/icons/bell-ring';
	import ImageIcon from '@lucide/svelte/icons/image';
	import ImagePlay from '@lucide/svelte/icons/image-play';
	import Plus from '@lucide/svelte/icons/plus';
	import Smile from '@lucide/svelte/icons/smile';
	import Timer from '@lucide/svelte/icons/timer';
	import X from '@lucide/svelte/icons/x';
	import { onMount, tick } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { account } from '#lib/account.svelte.ts';
	import DraftEmoji from '#lib/chat/DraftEmoji.svelte';
	import GifPicker from '#lib/chat/GifPicker.svelte';
	import type { Gif } from '#lib/chat/gifs.ts';
	import ImageChip from '#lib/chat/ImageChip.svelte';
	import { fitsText, onTouch, sendsOnEnter } from '#lib/chat/textarea.ts';
	import { openMenu, type MenuEntry } from '#lib/context-menu.svelte.ts';
	import EmojiPicker from '#lib/emoji/EmojiPicker.svelte';
	import type { Desk } from '#lib/messages/desk.svelte.ts';
	import { completeMention, mentionCompletion } from '#lib/messages/mention.ts';
	import {
		MaxMessageChars,
		TemporaryDay,
		TemporaryHour,
		TemporaryWeek,
	} from '#lib/protocol.ts';

	let {
		desk,
		placeholder,
		note = null,
		lock = null,
		names = [],
		crewId,
		poke,
	}: {
		desk: Desk;
		placeholder: string;
		/** What is wrong with the thread itself, said once and quietly. */
		note?: string | null;
		/**
		 * Why nothing can be sent here, when nothing can (ux.md: never a box
		 * whose line would be refused).
		 */
		lock?: string | null;
		/** Who `@` can complete to (#1766): the people in this thread. */
		names?: string[];
		/** The crew whose own emoji the picker offers; none in a DM. */
		crewId?: string;
		/** A DM's toggle to send the next line as a poke (#2721). */
		poke?: { on: boolean; toggle: () => void };
	} = $props();

	let box = $state<HTMLTextAreaElement | null>(null);
	const refocus = () => box?.focus({ preventScroll: true });

	// `@` completes over the thread's people (#1766). Escape puts the list
	// away for this draft; typing on brings it back.
	let dismissed = $state('');
	const mention = $derived(
		desk.text === dismissed ? null : mentionCompletion(desk.text, names),
	);
	let pick = $state(0);
	const listId = $props.id();
	const optionId = (i: number) => `${listId}-${i}`;
	$effect(() => {
		mention;
		pick = 0;
	});
	function complete(name: string) {
		if (!mention) return;
		desk.text = completeMention(desk.text, mention.at, name);
		refocus();
	}
	function onKey(e: KeyboardEvent) {
		if (!mention) {
			if (!sendsOnEnter(e)) return;
			e.preventDefault();
			send();
			return;
		}
		const { hits } = mention;
		if (e.key === 'ArrowDown') pick = (pick + 1) % hits.length;
		else if (e.key === 'ArrowUp') pick = (pick + hits.length - 1) % hits.length;
		else if (e.key === 'Enter' || e.key === 'Tab') complete(hits[pick]);
		else if (e.key === 'Escape') dismissed = desk.text;
		else return;
		e.preventDefault();
	}
	// The box takes the focus as the thread opens, and never from a control the
	// rider chose. Not under a finger: it would raise the keyboard over half
	// the thread they came to read.
	onMount(() => {
		if (!onTouch()) refocus();
	});
	afterNavigate(async ({ shallow, type }) => {
		if ((shallow && type === 'goto') || onTouch()) return;
		await tick();
		refocus();
	});

	const image = $derived(desk.picture.current?.blob);
	const canSend = $derived(
		!lock && !desk.picture.reading && (!!desk.text.trim() || !!image),
	);
	const timer = $derived(desk.expiresIn || undefined);
	function send() {
		if (!canSend) return;
		// Words alone go as a poke; a picture or a timer is a message, and the
		// bell does not change that.
		const poking = !!poke?.on && !image && !timer;
		desk.send({
			text: desk.text.trim(),
			image,
			expiresIn: timer,
			poke: poking || undefined,
		});
		desk.text = '';
		desk.picture.clear();
		if (poking) poke?.toggle();
	}

	const TIMERS: [number, string][] = [
		[TemporaryHour, '1 hour'],
		[TemporaryDay, '24 hours'],
		[TemporaryWeek, '7 days'],
	];
	const timerLabel = $derived(
		TIMERS.find(([seconds]) => seconds === desk.expiresIn)?.[1],
	);

	let files = $state<HTMLInputElement | null>(null);
	let gifOpen = $state(false);
	function more(e: MouseEvent & { currentTarget: HTMLElement }) {
		const plus = e.currentTarget;
		const open = (items: MenuEntry[]) => {
			const at = plus.getBoundingClientRect();
			openMenu(items, at.left, at.top - 4, plus);
		};
		open([
			{
				label: 'Picture',
				icon: ImageIcon,
				onSelect: () => files?.click(),
			},
			// Gated on the server having a GIF key (ux.md): no entry that opens
			// a picker with nothing behind it.
			...(account.me?.gifsEnabled
				? [
						{
							label: 'GIF',
							icon: ImagePlay,
							onSelect: () => void (gifOpen = true),
						},
					]
				: []),
			...(poke
				? [
						{
							label: 'Send as a poke',
							icon: BellRing,
							hint: poke.on ? 'on' : undefined,
							onSelect: poke.toggle,
						},
					]
				: []),
			{
				label: 'Temporary message',
				icon: Timer,
				hint: timerLabel,
				onSelect: () =>
					open([
						...TIMERS.map(([seconds, label]) => ({
							label: `Disappears after ${label}`,
							icon: Timer,
							hint: seconds === desk.expiresIn ? 'on' : undefined,
							onSelect: () => void (desk.expiresIn = seconds),
						})),
						'separator',
						{
							label: 'Stays',
							hint: desk.expiresIn ? undefined : 'on',
							onSelect: () => void (desk.expiresIn = 0),
						},
					]),
			},
		]);
	}

	// An emoji goes in at the caret (#2643) — a crew's own as the `:name:`
	// the line then draws — and the caret lands after it.
	let emojiButton = $state<HTMLButtonElement | null>(null);
	let emojiOpen = $state(false);
	async function insertEmoji(key: string) {
		emojiOpen = false;
		const at = box?.selectionStart ?? desk.text.length;
		const end = box?.selectionEnd ?? at;
		desk.text = desk.text.slice(0, at) + key + desk.text.slice(end);
		await tick();
		refocus();
		box?.setSelectionRange(at + key.length, at + key.length);
	}

	// A picked GIF is its own message, not something typed into the draft:
	// the URL IS the message, and MessageText draws it (#279, #878).
	function sendGif(gif: Gif) {
		gifOpen = false;
		desk.send({ text: gif.url, expiresIn: timer });
	}

	const tool =
		'icon-btn text-muted hover:text-ink hover:bg-ink/8 pointer-coarse:h-11 pointer-coarse:w-11';
</script>

{#snippet on(Icon: typeof Timer, words: string, off: string, stop: () => void)}
	<button
		type="button"
		onclick={stop}
		class="hover:text-ink relative inline-flex min-w-0 items-center gap-1.5 pointer-coarse:after:absolute pointer-coarse:after:-inset-3"
		aria-label="{words}. {off}"
		title={off}
	>
		<Icon size={13} class="text-neon shrink-0" />
		<span class="truncate">{words}</span>
		<X size={13} class="shrink-0" />
	</button>
{/snippet}

<div class="relative shrink-0 px-4 pb-3 sm:px-5 sm:pb-4">
	{#if gifOpen}
		<GifPicker onPick={sendGif} onClose={() => (gifOpen = false)} />
	{/if}
	{#if mention}
		<ul
			id={listId}
			role="listbox"
			aria-label="people to mention"
			class="panel absolute bottom-full left-4 z-30 max-w-[calc(100%-2rem)] min-w-48 p-1.5 shadow-xl shadow-black/25 sm:left-5"
		>
			{#each mention.hits as name, i (name)}
				<li>
					<!-- mousedown is swallowed so the input keeps focus for the next word.
					     tabindex -1 and ids (#1962): the input is the combobox and names
					     the active option; the buttons are not stops of their own. -->
					<button
						type="button"
						id={optionId(i)}
						role="option"
						tabindex="-1"
						aria-selected={i === pick}
						onmousedown={(e) => e.preventDefault()}
						onclick={() => complete(name)}
						class="block w-full truncate rounded px-3 py-2 text-left text-sm pointer-coarse:min-h-11 {i ===
						pick
							? 'bg-ink/8 text-ink'
							: 'text-muted hover:text-ink'}"
					>
						@{name}
					</button>
				</li>
			{/each}
		</ul>
	{/if}
	<!-- One line, always this tall. -->
	<div
		class="text-muted flex h-6 items-center gap-4 overflow-hidden px-1 text-xs whitespace-nowrap pointer-coarse:overflow-visible"
		data-testid="composer-note"
	>
		{#if desk.picture.problem}
			<span class="text-danger truncate" role="alert">
				{desk.picture.problem}
			</span>
		{:else if note}
			<span class="truncate" role="status" title={note}>{note}</span>
		{:else if !lock}
			{#if poke?.on}
				{@render on(
					BellRing,
					'Goes as a poke',
					'Send it as a message',
					poke.toggle,
				)}
			{/if}
			{#if timerLabel}
				{@render on(
					Timer,
					`Disappears after ${timerLabel}`,
					'Turn the timer off',
					() => (desk.expiresIn = 0),
				)}
			{/if}
			<DraftEmoji text={desk.text} />
		{/if}
	</div>
	{#if lock}
		<p class="bg-ink/4 text-muted rounded-xl px-4 py-3 text-sm">{lock}</p>
	{:else}
		<!-- The ring is the field's, so the box inside draws none of its own. -->
		<form
			class="bg-ink/6 ring-ink/10 has-[textarea:focus]:ring-ink/45 flex flex-wrap items-end rounded-xl p-0.5 ring-1 transition-shadow"
			onsubmit={(e) => {
				e.preventDefault();
				send();
			}}
		>
			{#if emojiOpen && emojiButton}
				<EmojiPicker
					anchor={emojiButton}
					{crewId}
					onPick={(key) => void insertEmoji(key)}
					onClose={() => (emojiOpen = false)}
				/>
			{/if}
			{#if desk.picture.current || desk.picture.reading}
				<div class="basis-full p-1.5 pb-0">
					<ImageChip
						preview={desk.picture.current?.preview}
						onClear={desk.picture.clear}
					/>
				</div>
			{/if}
			<button
				type="button"
				onclick={more}
				class={tool}
				aria-label="add to your message"
				aria-haspopup="menu"
				title="Picture, GIF, timer"
			>
				<Plus size={20} />
			</button>
			<input
				bind:this={files}
				type="file"
				accept="image/*"
				class="hidden"
				onchange={(e) => {
					desk.picture.pick(e.currentTarget.files?.[0]);
					e.currentTarget.value = '';
					if (!onTouch()) refocus();
				}}
			/>
			<!-- A textarea (#2642): a line break is something a rider writes, and a
			     long line wraps in view instead of sliding off the box's left edge.
			     The placeholder never wraps: a long channel name made the empty box
			     two lines tall. -->
			<textarea
				bind:this={box}
				bind:value={desk.text}
				{@attach fitsText(() => desk.text)}
				rows="1"
				onpaste={desk.picture.paste}
				onkeydown={onKey}
				role="combobox"
				aria-autocomplete="list"
				aria-expanded={!!mention}
				aria-controls={mention ? listId : undefined}
				aria-activedescendant={mention ? optionId(pick) : undefined}
				maxlength={MaxMessageChars}
				{placeholder}
				aria-label={placeholder}
				class="placeholder:text-muted field-sizing-content max-h-32 min-h-10 min-w-0 flex-1 resize-none overscroll-contain bg-transparent px-1.5 py-2 text-[15px] leading-6 outline-none! placeholder-shown:overflow-hidden placeholder-shown:text-ellipsis placeholder-shown:whitespace-nowrap pointer-coarse:min-h-11 pointer-coarse:py-2.5"
			></textarea>
			<button
				type="button"
				bind:this={emojiButton}
				onclick={() => (emojiOpen = !emojiOpen)}
				class="{tool} {emojiOpen ? 'text-ink' : ''}"
				aria-label="add an emoji"
				aria-expanded={emojiOpen}
				title="Emoji"
			>
				<Smile size={20} />
			</button>
			<!-- Quiet until there is something to send. The press leaves the focus
			     in the box: on a phone, losing it drops the keyboard and the
			     thread with it. -->
			<button
				disabled={!canSend}
				onmousedown={(e) => e.preventDefault()}
				class="icon-btn pointer-coarse:h-11 pointer-coarse:w-11"
				aria-label="Send"
				title="Send"
			>
				<span
					class="grid h-8 w-8 place-items-center rounded-full transition-colors {canSend
						? 'bg-ink text-paper'
						: ''}"
				>
					<ArrowUp size={18} />
				</span>
			</button>
		</form>
	{/if}
</div>
