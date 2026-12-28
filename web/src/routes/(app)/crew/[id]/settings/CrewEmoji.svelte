<script lang="ts">
	// The crew's own emoji (#2643): any member adds one, the one who added it
	// or the crew's owner and admins take it down. A reaction as `:name:`, and
	// the same `:name:` inside a message.
	import RotateCw from '@lucide/svelte/icons/rotate-cw';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { account } from '#lib/account.svelte.ts';
	import { api } from '#lib/api.ts';
	import { compressImage } from '#lib/chat/media.ts';
	import Banner from '#lib/components/Banner.svelte';
	import SettingsSection from '#lib/components/SettingsSection.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { confirm } from '#lib/confirm.svelte.ts';
	import {
		crewEmoji,
		loadCrewEmoji,
		EMOJI_NAME,
		type CrewEmoji,
	} from '#lib/emoji/crew-emoji.svelte.ts';
	import {
		MaxCrewEmoji,
		MaxEmojiBytes,
		MaxEmojiNameChars,
		MinEmojiNameChars,
	} from '#lib/protocol.ts';
	import { toasts } from '#lib/toast.svelte.ts';

	let { crewId, administers }: { crewId: string; administers: boolean } =
		$props();

	const list = $derived(crewEmoji.list(crewId));
	const full = $derived(list.length >= MaxCrewEmoji);
	const FIRST = 12;
	let all = $state(false);
	const shown = $derived(all ? list : list.slice(0, FIRST));

	let loading = $state(true);
	let loadError = $state<string | null>(null);
	async function load() {
		loading = true;
		loadError = await loadCrewEmoji(crewId);
		loading = false;
	}
	void load();

	let name = $state('');
	let file = $state<File | null>(null);
	let nameError = $state<string | null>(null);
	let fileError = $state<string | null>(null);
	let busy = $state(false);
	let picker = $state<HTMLInputElement | null>(null);

	/** "Party Parrot!.gif" → "party_parrot": a name the rule accepts, from the file. */
	const nameFrom = (filename: string) =>
		filename
			.replace(/\.[^.]*$/, '')
			.toLowerCase()
			.replace(/[^a-z0-9_]+/g, '_')
			.replace(/^_+|_+$/g, '')
			.slice(0, MaxEmojiNameChars);

	function picked(chosen: File | undefined) {
		if (!chosen) return;
		file = chosen;
		fileError = null;
		if (!name) name = nameFrom(chosen.name);
	}

	async function add() {
		nameError = new RegExp(`^${EMOJI_NAME}$`).test(name)
			? null
			: `A name is ${MinEmojiNameChars}–${MaxEmojiNameChars} characters: a–z, 0–9 and _.`;
		if (!file) fileError = 'Pick a picture first.';
		if (nameError || !file) return;
		busy = true;
		// A still shrinks to the size it is drawn at; a GIF keeps its frames,
		// so it has to arrive small enough itself.
		const blob = await compressImage(file, 128);
		if (!blob || blob.size > MaxEmojiBytes) {
			busy = false;
			fileError = `An emoji is at most ${MaxEmojiBytes / 1024} KB. A still picture shrinks itself; a GIF has to be made smaller first.`;
			return;
		}
		const res = await api<CrewEmoji>(
			`/api/crews/${crewId}/emoji?name=${encodeURIComponent(name)}`,
			{ method: 'POST', body: blob, headers: { 'content-type': blob.type } },
		);
		busy = false;
		if (!res.ok) {
			if (res.error.field === 'name') nameError = res.error.message;
			else fileError = res.error.message;
			return;
		}
		toasts.push(`:${name}: is the crew's now.`);
		name = '';
		file = null;
		await loadCrewEmoji(crewId);
	}

	async function remove(emoji: CrewEmoji) {
		// Irreversible, and paid by others: every line and reaction that uses
		// it falls back to text (errors.md, #1493).
		const yes = await confirm({
			title: `Delete :${emoji.name}:?`,
			body: `Every reaction and message that uses it shows :${emoji.name}: as text instead. Anyone in the crew can add one by that name again.`,
			action: 'Delete it',
		});
		if (!yes) return;
		const res = await api(`/api/crews/${crewId}/emoji/${emoji.id}`, {
			method: 'DELETE',
		});
		if (!res.ok) toasts.push(res.error.message, { tone: 'error' });
		await loadCrewEmoji(crewId);
	}
</script>

<SettingsSection
	title="Emoji"
	id="emoji"
	hint="The crew's own, for reactions and as :name: in chat. Any member adds one."
>
	{#if loading && list.length === 0}
		<div class="py-4"><Skeleton rows={2} class="h-10" /></div>
	{:else if loadError && list.length === 0}
		<div class="py-3.5">
			<Banner tone="error">
				{loadError}
				{#snippet action()}
					<button onclick={() => void load()} class="btn btn-secondary btn-xs">
						<RotateCw size={12} /> Retry
					</button>
				{/snippet}
			</Banner>
		</div>
	{:else if list.length > 0}
		<ul
			class="grid grid-cols-1 gap-x-6 py-2 min-[26rem]:grid-cols-2 lg:grid-cols-3"
		>
			{#each shown as emoji (emoji.id)}
				<li class="flex min-h-10 min-w-0 items-center gap-2.5">
					<img
						src="/api/crews/{crewId}/emoji/{emoji.id}"
						alt=""
						width="24"
						height="24"
						class="shrink-0 object-contain"
					/>
					<span
						class="min-w-0 flex-1 truncate font-mono text-[13px]"
						title=":{emoji.name}:"
					>
						:{emoji.name}:
					</span>
					{#if administers || emoji.userId === account.me?.id}
						<button
							onclick={() => void remove(emoji)}
							class="icon-btn text-muted-dim hover:text-danger h-8 w-8 pointer-coarse:h-11 pointer-coarse:w-11"
							aria-label="delete :{emoji.name}:"
							title="Delete :{emoji.name}:"
						>
							<Trash2 size={14} />
						</button>
					{/if}
				</li>
			{/each}
			{#if list.length > FIRST}
				<li class="flex min-h-10 items-center">
					<button
						onclick={() => (all = !all)}
						aria-expanded={all}
						class="btn btn-ghost btn-xs -ml-3"
					>
						{all ? 'Show fewer' : `Show all ${list.length}`}
					</button>
				</li>
			{/if}
		</ul>
	{/if}

	<div class="py-4">
		{#if full}
			<p class="text-muted text-[13px]">
				The crew has {MaxCrewEmoji}. Take one down to add another.
			</p>
		{:else}
			<form
				class="flex flex-wrap items-start gap-2"
				onsubmit={(e) => {
					e.preventDefault();
					void add();
				}}
			>
				<input
					bind:this={picker}
					type="file"
					accept="image/png,image/gif,image/webp,image/jpeg"
					class="hidden"
					onchange={(e) => {
						picked(e.currentTarget.files?.[0]);
						e.currentTarget.value = '';
					}}
				/>
				<button
					type="button"
					onclick={() => picker?.click()}
					class="btn btn-secondary btn-xs max-w-full max-sm:w-full"
				>
					<span class="truncate">{file ? file.name : 'Pick a picture'}</span>
				</button>
				<label class="flex min-w-0 flex-1 basis-40 items-center gap-1">
					<span class="text-muted font-mono text-sm">:</span>
					<input
						bind:value={name}
						maxlength={MaxEmojiNameChars}
						placeholder="name"
						aria-label="emoji name"
						aria-invalid={!!nameError}
						class="input input-xs min-w-0 flex-1 font-mono"
					/>
					<span class="text-muted font-mono text-sm">:</span>
				</label>
				<button disabled={busy} class="btn btn-secondary btn-xs">Add</button>
			</form>
			{#if nameError}
				<p class="text-danger mt-1.5 text-[13px]" role="alert">{nameError}</p>
			{/if}
			{#if fileError}
				<p class="text-danger mt-1.5 text-[13px]" role="alert">{fileError}</p>
			{/if}
			<p class="text-muted mt-2 text-[13px]">
				<span class="num">{list.length}</span> of {MaxCrewEmoji}. Square works
				best; a GIF up to {MaxEmojiBytes / 1024} KB.
			</p>
		{/if}
	</div>
</SettingsSection>
