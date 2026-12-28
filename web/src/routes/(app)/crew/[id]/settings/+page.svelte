<script lang="ts">
	// The crew's settings (#1237, #2454): what it is called and what it looks
	// like, its channels, its board, its listing and its own emoji — all that
	// a room's own settings page held before the room dissolved into the crew
	// (ADR-0058). Owner and admins; a member who lands here is told where the
	// roster is. The invite is not here: it is every member's to share, so its
	// one home is the crew page. Every control saves on change — no form, no
	// save button.
	import { page } from '$app/state';
	import Banner from '#lib/components/Banner.svelte';
	import CrewMark from '#lib/components/CrewMark.svelte';
	import IconPicker from '#lib/components/IconPicker.svelte';
	import SettingRow from '#lib/components/SettingRow.svelte';
	import SettingsSection from '#lib/components/SettingsSection.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import {
		clearCrewImage,
		fetchCrew,
		updateCrew,
		setCrewImage,
		type Crew,
		rotateCrewCode,
	} from '#lib/crew.ts';
	import { presence } from '#lib/presence.svelte.ts';
	import { toasts } from '#lib/toast.svelte.ts';
	import { untrack } from 'svelte';
	import type { PageData } from './$types';
	import { confirm } from '#lib/confirm.svelte.ts';
	import CrewChannels from './CrewChannels.svelte';
	import CrewEmoji from './CrewEmoji.svelte';
	import { provideCrewEmoji } from '#lib/emoji/crew-emoji.svelte.ts';

	let { data }: { data: PageData } = $props();
	let crew = $state<Crew | null>(untrack(() => data.crew));
	let error = $state<string | null>(untrack(() => data.error));
	let errorCode = $state<string | null>(untrack(() => data.errorCode));
	let saving = $state(false);
	/** The icon picked and not saved yet. */
	let wantedIcon = $state<string | null>(null);
	const busy = $derived(saving || wantedIcon !== null);
	let name = $state(untrack(() => data.crew?.name ?? ''));
	let nameError = $state<string | null>(null);
	// The browser caches the picture's URL; a bump after each change makes
	// the preview here reflect the upload without a reload.
	let bump = $state(0);

	provideCrewEmoji(() => crew?.id);

	const administers = $derived(
		crew?.role === 'owner' || crew?.role === 'admin',
	);

	async function reload() {
		if (!crew) return;
		const res = await fetchCrew(crew.id);
		if (res.ok) {
			crew = res.data;
			name = res.data.name;
		}
		presence.reload();
	}

	// The first load failed: ask again, from the id in the address — there
	// is no crew to reload from yet (errors.md: error-with-retry).
	async function retry() {
		error = null;
		const res = await fetchCrew(page.params.id ?? '');
		if (!res.ok) {
			error = res.error.message;
			errorCode = res.error.error;
			return;
		}
		crew = res.data;
		name = res.data.name;
	}

	async function saveName() {
		const next = name.trim();
		nameError = null;
		if (!crew) return;
		if (!next) {
			// Said under the field, not swallowed: an emptied box used to
			// stay empty with no word on why nothing saved (audit 2026-09-09).
			nameError = 'A crew needs a name.';
			return;
		}
		if (next === crew.name) return;
		saving = true;
		const res = await updateCrew(crew.id, { name: next });
		saving = false;
		if (!res.ok) {
			toasts.push(res.error.message, { tone: 'error' });
			name = crew.name;
			return;
		}
		await reload();
	}

	// The crew's switches, written whole with the name it has — the typed one
	// saves itself on change.
	async function saveSettings(patch: {
		boardEnabled?: boolean;
		listed?: boolean;
	}) {
		if (!crew) return;
		saving = true;
		const res = await updateCrew(crew.id, { name: crew.name, ...patch });
		saving = false;
		if (!res.ok) toasts.push(res.error.message, { tone: 'error' });
		await reload();
	}

	// The arrow keys walk the icons faster than a save answers, so the row stays
	// live: one save at a time, and the last icon picked is the one that stays.
	async function pickIcon(key: string) {
		if (!crew) return;
		const walking = wantedIcon !== null;
		wantedIcon = key;
		if (walking) return;
		let sent: string;
		do {
			sent = wantedIcon;
			// The name as typed, or an icon click would save the old one over it.
			const res = await updateCrew(crew.id, {
				name: name.trim() || crew.name,
				icon: sent,
			});
			if (res.ok) await reload();
			else toasts.push(res.error.message, { tone: 'error' });
		} while (wantedIcon !== sent);
		wantedIcon = null;
	}

	async function pickImage(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!crew || !file) return;
		saving = true;
		const res = await setCrewImage(crew.id, file);
		saving = false;
		if (!res.ok) {
			toasts.push(res.error.message, { tone: 'error' });
			return;
		}
		bump += 1;
		await reload();
	}

	async function rotateCode() {
		if (!crew) return;
		const ok = await confirm({
			title: 'Make a new invite link?',
			body: 'The old link and code stop working the moment you do. Anyone you already shared it with needs the new one.',
			action: 'Make a new link',
		});
		if (!ok) return;
		saving = true;
		const res = await rotateCrewCode(crew.id);
		saving = false;
		if (!res.ok) {
			toasts.push(res.error.message, { tone: 'error' });
			return;
		}
		toasts.push("New invite link — copy it from the crew's page.", {
			href: `/crew/${crew.id}`,
		});
		presence.reload();
	}

	// Asked first (errors.md, #2885): the upload is deleted server-side, for
	// every member and the directory, and nothing here can put it back.
	async function removeImage() {
		if (!crew) return;
		const ok = await confirm({
			title: "Remove the crew's picture?",
			body: 'Everyone in the crew, and the directory, stops seeing it. Putting it back takes the image file again.',
			action: 'Remove the picture',
		});
		if (!ok) return;
		saving = true;
		const res = await clearCrewImage(crew.id);
		saving = false;
		if (!res.ok) {
			toasts.push(res.error.message, { tone: 'error' });
			return;
		}
		bump += 1;
		await reload();
	}
</script>

<svelte:head>
	<title>{crew ? `${crew.name} · settings` : 'Crew settings'} · WattRoom</title>
</svelte:head>

<main class="page">
	{#if error && errorCode === 'not_found'}
		<Banner tone="error">
			{error}
			{#snippet action()}
				<a href="/home" class="btn-link text-xs">Home</a>
			{/snippet}
		</Banner>
	{:else if error}
		<Banner tone="error">
			{error}
			{#snippet action()}
				<button onclick={() => void retry()} class="btn-link text-xs">
					Retry
				</button>
			{/snippet}
		</Banner>
	{:else if !crew}
		<Skeleton class="h-8 w-48" />
		<Skeleton class="mt-6 h-40" />
	{:else if !administers}
		<!-- Capability gating (ux.md): a member gets the one line and the way
		     back, never a page of controls that refuse. -->
		<h1 class="page-title">{crew.name}</h1>
		<p class="page-sub">
			The crew's settings are its owner's and admins'. <a
				href="/crew/{crew.id}"
				class="underline"
			>
				Back to the crew
			</a>.
		</p>
		<!-- The one section every member may use (#2643): any of them adds an
		     emoji, so the list lives where each of them can reach it. -->
		<CrewEmoji crewId={crew.id} administers={false} />
	{:else}
		<h1 class="page-title">Crew settings</h1>
		<a
			href="/crew/{crew.id}"
			class="page-sub hover:text-ink inline-block max-w-full truncate py-1"
			title={crew.name}
		>
			{crew.name}
		</a>

		<SettingsSection title="Name and mark">
			<SettingRow label="Crew name" for="crew-name" error={nameError} stack>
				<input
					id="crew-name"
					bind:value={name}
					onchange={saveName}
					disabled={busy}
					maxlength="60"
					aria-invalid={nameError ? 'true' : undefined}
					class="input w-full sm:w-80"
				/>
			</SettingRow>

			<div class="setting-row max-sm:flex-wrap">
				<div class="flex min-w-0 items-center gap-4">
					{#key bump}
						<CrewMark
							name={crew.name}
							icon={crew.icon}
							imageUrl={crew.imageUrl
								? `${crew.imageUrl}?v=${bump}`
								: undefined}
							size={56}
							class="shrink-0 rounded-xl"
						/>
					{/key}
					<div class="min-w-0">
						<p class="text-sm font-medium" id="crew-picture-label">Picture</p>
						<p class="text-muted mt-0.5 text-[13px]">Up to 2 MB.</p>
					</div>
				</div>
				<div class="ml-auto flex shrink-0 items-center gap-2">
					{#if crew.imageUrl}
						<button
							onclick={removeImage}
							disabled={busy}
							class="btn btn-ghost btn-xs"
						>
							Remove
						</button>
					{/if}
					<label
						class="btn btn-secondary btn-xs has-focus-visible:outline-ink cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
					>
						{crew.imageUrl ? 'Replace picture' : 'Upload a picture'}
						<input
							type="file"
							accept="image/png,image/jpeg,image/gif,image/webp"
							onchange={pickImage}
							disabled={busy}
							class="sr-only"
							aria-labelledby="crew-picture-label"
						/>
					</label>
				</div>
			</div>

			<div class="py-3.5">
				<p class="text-sm font-medium" id="crew-icon-label">Icon</p>
				<p class="text-muted mt-0.5 text-[13px]">Where there is no picture.</p>
				<div class="mt-2 -ml-2">
					<IconPicker
						value={wantedIcon ?? crew.icon ?? ''}
						onpick={pickIcon}
						labelledby="crew-icon-label"
					/>
				</div>
			</div>
		</SettingsSection>

		<CrewChannels {crew} />

		<CrewEmoji crewId={crew.id} administers />

		<!-- Off is the default and turning it on is a deliberate act (ADR-0036,
		     amended by ADR-0058): being in a crew must not put a rider on a
		     board. The copy says what appears and to whom before it appears. -->
		<SettingsSection title="Weekly board">
			<SettingRow
				label="Run the weekly board"
				hint="Ranks this week's kJ and time on Members, by category. Only the crew sees it, and any rider can take themselves off."
				for="crew-board"
			>
				<input
					id="crew-board"
					type="checkbox"
					class="switch"
					checked={!!crew.boardEnabled}
					onchange={async ({ currentTarget: box }) => {
						await saveSettings({ boardEnabled: !crew?.boardEnabled });
						// Refused, nothing changed that would put the switch back.
						box.checked = !!crew?.boardEnabled;
					}}
					disabled={busy}
				/>
			</SettingRow>
		</SettingsSection>

		<!-- Finding is not joining and it is not reading (#1204): the listing
		     says what it publishes, including the half riders assume it does
		     not — the entry is a door. -->
		<SettingsSection title="Joining">
			<SettingRow
				label="List the crew in the directory"
				hint="Its name, picture and invite link are public: anyone can walk in. What is said and ridden stays in the crew."
				for="crew-listed"
			>
				<input
					id="crew-listed"
					type="checkbox"
					class="switch"
					checked={!!crew.listed}
					onchange={async ({ currentTarget: box }) => {
						await saveSettings({ listed: !crew?.listed });
						box.checked = !!crew?.listed;
					}}
					disabled={busy}
				/>
			</SettingRow>
			<!-- The invite's one home is the crew's page (ADR-0020); re-keying it
			     is a setting, and the one destructive one here — a confirm, since
			     there is no undo for a link already shared (errors.md). -->
			<SettingRow
				label="Invite link"
				hint="A new one stops the old one at once."
				stack
			>
				<button
					onclick={() => void rotateCode()}
					disabled={busy}
					class="btn btn-secondary btn-xs shrink-0"
				>
					Make a new invite link
				</button>
			</SettingRow>
		</SettingsSection>

		<p class="text-muted mt-8 max-w-prose text-[13px] leading-relaxed">
			Admins, bans and handing the crew on are in
			<a href="/crew/{crew.id}/members" class="btn-link">Members</a>.
			{#if crew.role === 'owner'}
				<!-- A crew with people in it passes to one of them rather than going
				     with your account (#1935); an empty one goes (#2837). -->
				With others in it, a crew is handed on, never deleted. With nobody else, it
				goes with its last channel.
			{/if}
		</p>
	{/if}
</main>
