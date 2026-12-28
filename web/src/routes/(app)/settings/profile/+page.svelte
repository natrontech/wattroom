<script lang="ts">
	import { page } from '$app/state';
	import { withBack } from '#lib/back-link.ts';
	import { confirm } from '#lib/confirm.svelte.ts';
	import Banner from '#lib/components/Banner.svelte';
	import Avatar from '#lib/components/Avatar.svelte';
	import FtpPrompt from '#lib/components/FtpPrompt.svelte';
	import LthrPrompt from '#lib/components/LthrPrompt.svelte';
	import {
		declineSuggestion,
		declinedSuggestion,
		suggestionDeclined,
	} from '#lib/suggestion-decline.ts';
	import ProviderConnections from '#lib/components/ProviderConnections.svelte';
	import PasskeyList from '#lib/components/PasskeyList.svelte';
	import SettingRow from '#lib/components/SettingRow.svelte';
	import SettingsSection from '#lib/components/SettingsSection.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { account, unchosen } from '#lib/account.svelte.ts';
	import { EMAIL_IS_FOR } from '#lib/auth/address.ts';
	import { isLastWayIn } from '#lib/auth/last-way-in.ts';
	import { compressImage } from '#lib/chat/media.ts';
	import { levelFromXp, xpForLevel } from '#lib/level.ts';
	import { hrZoneRanges, ZONE_BG } from '#lib/components/zones.ts';
	import { toasts } from '#lib/toast.svelte.ts';
	import { createProfileStore, PROFILE_LIMITS } from '#lib/profile.svelte.ts';
	import { ownCachedLthr } from '#lib/profile-sync.svelte.ts';
	import FtpTrendChart from '#lib/components/FtpTrendChart.svelte';
	import SignOutElsewhere from './SignOutElsewhere.svelte';
	import LookEditor from '#lib/lounge/LookEditor.svelte';
	import type { PageData } from './$types';
	import { untrack } from 'svelte';

	let { data }: { data: PageData } = $props();

	const profile = createProfileStore();

	// The FTP number's story (#222) — decorative context under the field, so
	// on failure it simply doesn't render.
	let trend = $state(untrack(() => data.trend));

	let name = $state('');
	let email = $state('');
	let ftp = $state(profile.current.ftp);
	let kg = $state(profile.current.kg);

	// null = no anchor set; saving null clears it (ADR-0014, device-local).
	let lthr = $state<number | null>(profile.current.lthr ?? null);
	let status = $state<string | null>(null);
	let saveError = $state<{ message: string; field?: string } | null>(null);
	// The decline outlives the visit (#1552), keyed on the suggested value.
	let declined = $state(declinedSuggestion('ftp'));
	let applied = $state(false);
	const suggestionDismissed = $derived(
		applied || suggestionDeclined(account.me?.suggestedFtp, declined),
	);
	// The same, for the LTHR a hard ride suggests (#1620). Separate memory:
	// keeping an FTP says nothing about a heart rate.
	let lthrDeclined = $state(declinedSuggestion('lthr'));
	let lthrApplied = $state(false);
	const lthrSuggestionDismissed = $derived(
		lthrApplied || suggestionDeclined(account.me?.suggestedLthr, lthrDeclined),
	);

	// The root layout owns the server → localStorage pull; this only fills
	// the form fields.
	//
	// ONCE, guarded the way VerifyEmailGate guards its address: a later `me`
	// refresh cannot overwrite what the rider is typing (#2165). `me` is
	// replaced by things that are not this form — a picture upload, a
	// provider disconnect, a save from another panel — and each of them used
	// to put the server's numbers back over a typed FTP with no sign that
	// anything had happened. A save sets these fields itself, from what was
	// sent, so nothing needs re-filling after one.
	let filled = false;
	$effect(() => {
		const me = account.me;
		if (!me || filled) return;
		filled = true;
		ftp = me.ftpWatts;
		// The anchor follows the account too (#1571); an account without one
		// keeps what this browser holds as its own until the pull pushes it
		// up, and never another rider's (#2805).
		lthr = me.lthr ?? ownCachedLthr(profile.current, me) ?? null;
		kg = me.weightKg;
		name = me.displayName;
		// A pending address is the one the rider last asked for — show that,
		// not the confirmed one it is replacing (#781).
		email = me.emailPending ?? me.email ?? '';
	});

	async function save(nextFtp = ftp) {
		ftp = nextFtp;
		if (account.me) {
			// An emptied field is not a tidy-up (#1828): it removes a way in
			// and every account alarm, with no undo. The last way in cannot go
			// at all, and the server would refuse it: say so before asking.
			const had = account.me.emailPending ?? account.me.email ?? '';
			if (account.me.mailAvailable && had && email.trim() === '') {
				if (account.me.emailVerified && isLastWayIn(account.me)) {
					email = had;
					saveError = {
						message:
							'This address is the only way into your account. Add a passkey or connect a sign-in provider first.',
						field: 'email',
					};
					return;
				}
				const ok = await confirm({
					title: 'Remove your email address?',
					body: 'A code sent to it will no longer sign you in, and account alarms stop. Adding one again means confirming a new link.',
					action: 'Remove the address',
				});
				if (!ok) {
					email = had;
					return;
				}
			}
			const err = await account.save({
				// What the rider typed, not a fallback (#2166): `name ||
				// account.me.displayName` meant emptying the field said
				// "Saved." and refilled the old name, which is a refusal the
				// rider never saw. The server's "1-60 characters" reaches the
				// field now.
				displayName: name,
				ftpWatts: nextFtp,
				weightKg: kg,
				// On the account since #1571; an empty field clears it.
				lthr: lthr ?? 0,
				// Only where the section renders — an omitted field keeps the
				// server's current value. The address travels only when the
				// rider changed it: an unchanged one re-sent past the resend
				// window mints a new token and kills the link already in their
				// inbox, and a legacy unverified address was mailed on every
				// save (#824).
				...(account.me.mailAvailable &&
				email.trim() !== (account.me.emailPending ?? account.me.email ?? '')
					? { email: email.trim() }
					: {}),
			});
			// A refusal is not a status line (errors.md): it used to read
			// exactly like "Saved." in the same muted grey, and the field it
			// named was thrown away (audit 2026-09-09).
			saveError = err;
			if (!err) {
				// The account keeps whole numbers: 72.5 kg was saved as 73.
				ftp = account.me.ftpWatts;
				kg = account.me.weightKg;
				lthr = account.me.lthr ?? null;
			}
			status = err
				? null
				: (profile.update({
						ftp,
						kg,
						lthr: lthr ?? undefined,
					}) ?? 'Saved.');
			return;
		}
		status =
			profile.update({
				ftp: nextFtp,
				kg,
				lthr: lthr ?? undefined,
			}) ?? 'Saved.';
	}

	const measured = $derived(profile.current.ftpMeasuredAt);

	// Level header facts (#253) — docs/SPEC.md thresholds via $lib/level.
	const xp = $derived(account.me?.totalXp ?? 0);
	const level = $derived(levelFromXp(xp));

	// The rider's own picture (#1353). Shrunk here first: a phone photo is
	// several MB and the server caps an upload at 2; an avatar never draws
	// above 76px, so 512 on the long edge is plenty.
	let uploading = $state(false);
	// A refusal about the picture belongs beside the picture (errors.md), not
	// on the Save button's status line (#2166).
	let pictureError = $state<string | null>(null);
	async function pickPicture(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		uploading = true;
		pictureError = null;
		const image = await compressImage(file, 512);
		const err = image
			? await account.setAvatar(image)
			: { message: 'That file could not be read as a picture.' };
		uploading = false;
		pictureError = err ? err.message : null;
		if (!err) toasts.push('Picture saved.');
	}
	/** The lounge look's editor is open. */
	let dressing = $state(false);

	// What Save would keep, for where it stands: beside a changed address, and
	// stuck to the screen's edge for the rest.
	const emailChanged = $derived(
		!!account.me &&
			email.trim() !== (account.me.emailPending ?? account.me.email ?? ''),
	);
	const changed = $derived.by(() => {
		const kept = account.me
			? {
					ftp: account.me.ftpWatts,
					kg: account.me.weightKg,
					lthr: account.me.lthr,
				}
			: profile.current;
		return (
			(!!account.me && name !== account.me.displayName) ||
			ftp !== kept.ftp ||
			kg !== kept.kg ||
			(lthr ?? 0) !== (kept.lthr ?? 0)
		);
	});

	// Coming back from a provider lands on what came of it.
	$effect(() => {
		if (account.loaded && page.url.searchParams.has('link'))
			document.getElementById('sign-in')?.scrollIntoView();
	});

	/** The unit beside a number, one width so the fields line up. */
	const UNIT = 'text-muted w-8 text-[13px]';
</script>

<!-- The Profile section of Settings (#1330): who you are, the numbers every
     ride scales from, and the ways into the account. The other sections are
     routes beside this one. -->
{#if !account.loaded}
	<div class="panel panel-xl mt-8">
		<Skeleton class="h-4 w-40" />
		<Skeleton class="mt-3 h-9" rows={3} />
	</div>
{:else}
	<!-- Said under the field it names (errors.md, #2166): the server says which
	     one, and a refusal that names none stands by Save. -->
	{@const refused = (field: string) =>
		saveError?.field === field ? saveError.message : null}

	<SettingsSection title="Profile">
		{#if account.me}
			<!-- The ring round the picture is the road to the next level (#253). -->
			<div class="setting-row max-sm:flex-wrap">
				<div class="flex min-w-0 items-center gap-4">
					<Avatar
						name={account.me.displayName}
						avatarUrl={account.me.avatarUrl}
						{xp}
						size={64}
					/>
					<div class="min-w-0">
						<p class="text-sm font-medium">
							Level <span class="num">{level}</span>
						</p>
						<p class="text-muted mt-0.5 text-[13px]">
							<span class="num">
								{(xpForLevel(level + 1) - xp).toLocaleString()}
							</span>
							XP to level {level + 1}
						</p>
						{#if pictureError}
							<p class="text-danger mt-1 text-[13px]" role="alert">
								{pictureError}
							</p>
						{/if}
					</div>
				</div>
				<label
					class="btn btn-secondary btn-xs has-focus-visible:outline-ink shrink-0 cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
				>
					{uploading
						? 'Uploading…'
						: account.me.avatarUrl
							? 'Replace picture'
							: 'Upload a picture'}
					<input
						type="file"
						accept="image/png,image/jpeg,image/gif,image/webp"
						onchange={pickPicture}
						disabled={uploading}
						class="sr-only"
						aria-label="Picture"
					/>
				</label>
			</div>
		{/if}
		<SettingRow
			label="Display name"
			for="display-name"
			error={refused('displayName')}
			stack
		>
			<input
				id="display-name"
				bind:value={name}
				maxlength="60"
				aria-invalid={refused('displayName') ? 'true' : undefined}
				class="input w-full sm:w-72"
			/>
		</SettingRow>
		{#if account.me}
			<SettingRow label="Lounge look" hint="Your hair, clothes and extras.">
				<button
					type="button"
					onclick={() => (dressing = true)}
					class="btn btn-secondary btn-xs shrink-0"
				>
					Change your look
				</button>
			</SettingRow>
		{/if}
	</SettingsSection>
	{#if dressing}<LookEditor onclose={() => (dressing = false)} />{/if}

	<SettingsSection title="Riding numbers" bare>
		{#if account.me && ((account.me.suggestedFtp && !suggestionDismissed) || account.me.weightConfirmDue)}
			<div class="mb-3">
				<FtpPrompt
					current={account.me.ftpWatts}
					suggested={suggestionDismissed ? null : account.me.suggestedFtp}
					best20={account.me.best20m ?? 0}
					weightKg={account.me.weightConfirmDue ? account.me.weightKg : null}
					onApply={() => {
						void save(account.me?.suggestedFtp ?? ftp);
						applied = true;
					}}
					onKeep={() => {
						const kept = account.me?.suggestedFtp ?? 0;
						declineSuggestion('ftp', kept);
						declined = kept;
					}}
				/>
			</div>
		{/if}
		{#if account.me?.suggestedLthr && account.me.lthr && !lthrSuggestionDismissed}
			<div class="mb-3">
				<LthrPrompt
					current={account.me.lthr}
					suggested={account.me.suggestedLthr}
					onApply={() => {
						lthr = account.me?.suggestedLthr ?? lthr;
						void save();
						lthrApplied = true;
					}}
					onKeep={() => {
						const kept = account.me?.suggestedLthr ?? 0;
						declineSuggestion('lthr', kept);
						lthrDeclined = kept;
					}}
				/>
			</div>
		{/if}

		<div class="panel panel-flush divide-frame divide-y px-4 sm:px-5">
			<SettingRow label="FTP" for="ftp" error={refused('ftpWatts')}>
				{#snippet hint()}
					{#if measured}
						Measured by a ramp test on {new Date(
							measured,
						).toLocaleDateString()}.
					{:else}
						{#if unchosen(account.me?.ftpSource)}
							<!-- Said where it is fixed, too (#1484): the field showed
							     200 W with nothing to say nobody chose it. -->
							Everyone starts at 200 W.
						{/if}
						<a href={withBack('/ramp', '/settings/profile')} class="btn-link">
							Measure it with a ramp test
						</a>
					{/if}
				{/snippet}
				<span class="flex shrink-0 items-center gap-2">
					<input
						id="ftp"
						type="number"
						bind:value={ftp}
						min={PROFILE_LIMITS.minFtp}
						max={PROFILE_LIMITS.maxFtp}
						aria-invalid={refused('ftpWatts') ? 'true' : undefined}
						class="input num w-24 text-right"
					/>
					<span class={UNIT}>W</span>
				</span>
			</SettingRow>
			{#if trend.length >= 2}
				<div class="py-4"><FtpTrendChart rides={trend} height={130} /></div>
			{/if}
			<SettingRow
				label="Weight"
				hint="For your w/kg."
				for="weight"
				error={refused('weightKg')}
			>
				<span class="flex shrink-0 items-center gap-2">
					<input
						id="weight"
						type="number"
						bind:value={kg}
						min={PROFILE_LIMITS.minKg}
						max={PROFILE_LIMITS.maxKg}
						aria-invalid={refused('weightKg') ? 'true' : undefined}
						class="input num w-24 text-right"
					/>
					<span class={UNIT}>kg</span>
				</span>
			</SettingRow>
			<SettingRow
				label="Threshold heart rate (LTHR)"
				hint={lthr
					? 'Sets your heart-rate zones.'
					: 'Sets your heart-rate zones. A ramp test with a strap suggests it.'}
				for="lthr"
				error={refused('lthr')}
			>
				<span class="flex shrink-0 items-center gap-2">
					<input
						id="lthr"
						type="number"
						bind:value={lthr}
						min={PROFILE_LIMITS.minLthr}
						max={PROFILE_LIMITS.maxLthr}
						placeholder="—"
						aria-invalid={refused('lthr') ? 'true' : undefined}
						class="input num w-24 text-right"
					/>
					<span class={UNIT}>bpm</span>
				</span>
			</SettingRow>
			{#if lthr && lthr >= PROFILE_LIMITS.minLthr && lthr <= PROFILE_LIMITS.maxLthr}
				<ul
					class="grid grid-cols-5 gap-1.5 py-4 max-sm:grid-cols-[repeat(5,auto)] max-sm:gap-1"
					aria-label="Your heart-rate zones"
				>
					{#each hrZoneRanges(lthr) as range (range.zone)}
						<li class="min-w-0">
							<span
								class="block h-1.5 rounded-full {ZONE_BG[range.zone]}"
								aria-hidden="true"
							></span>
							<p class="mt-2 truncate text-xs" title={range.name}>
								<span class="font-semibold">Z{range.zone}</span>
								<span class="text-muted max-sm:sr-only">{range.name}</span>
							</p>
							<p class="num text-xs whitespace-nowrap sm:text-[13px]">
								{range.zone === 1
									? `≤ ${range.high}`
									: range.high !== undefined
										? `${range.low}–${range.high}`
										: `${range.low}+`}
							</p>
						</li>
					{/each}
				</ul>
			{/if}
		</div>

		<!-- The end of what Save keeps: the name above and these numbers. It
		     stays on screen while something typed is not kept yet. -->
		<div
			class="flex flex-wrap items-center justify-end gap-3 py-3 {changed
				? 'bg-surface/95 sticky bottom-0 z-10'
				: ''}"
		>
			{#if saveError}
				<div class="min-w-0 flex-1 basis-60">
					<Banner tone="error">{saveError.message}</Banner>
				</div>
			{:else if status && !changed}
				<span class="text-muted text-sm" role="status">{status}</span>
			{:else if changed}
				<span class="text-muted text-sm">Not saved yet</span>
			{/if}
			<button
				onclick={() => save()}
				class="btn {changed ? 'btn-primary' : 'btn-secondary'}"
			>
				Save
			</button>
		</div>
	</SettingsSection>

	<SettingsSection title="Sign-in" id="sign-in">
		{#if account.me?.mailAvailable}
			<!-- A refusal that names no field stands here too while the address is
			     what was being saved: Save's own banner is a panel up. -->
			<SettingRow
				label="Email"
				for="email"
				error={refused('email') ??
					(emailChanged && saveError && !saveError.field
						? saveError.message
						: null)}
				stack
			>
				{#snippet hint()}
					{#if account.me?.emailPending}
						Open the link sent to
						<span class="text-ink break-words">{account.me.emailPending}</span>.
						It works once, for a day.
					{:else if account.me?.emailVerified}
						<span class="text-ok">Confirmed.</span>
						{EMAIL_IS_FOR}
					{:else}
						We send a link to confirm it. {EMAIL_IS_FOR}
					{/if}
				{/snippet}
				<span class="flex w-full shrink-0 items-center gap-2 sm:w-72">
					<input
						id="email"
						type="email"
						bind:value={email}
						maxlength="254"
						aria-invalid={refused('email') ? 'true' : undefined}
						class="input min-w-0 flex-1"
					/>
					<!-- The same Save, where this field is. -->
					{#if emailChanged}
						<button
							onclick={() => save()}
							class="btn btn-primary"
							aria-label="Save email"
						>
							Save
						</button>
					{/if}
				</span>
			</SettingRow>
		{/if}
		<ProviderConnections
			onUploadToggle={async (on) => {
				// The account's stored values, not the form's live ones,
				// the way Notifications sends them (#2165): a checkbox
				// commits a checkbox. It used to PATCH whatever was in
				// the name, FTP and weight boxes — so ticking it saved
				// edits the rider had not pressed Save on, and a
				// half-typed FTP made the checkbox fail with an FTP
				// error about a field nobody had submitted.
				const me = account.me;
				if (!me) return null;
				// The refusal goes back to the checkbox (#2181), not into
				// this form's banner: it is the box that is wrong now.
				const err = await account.save({
					displayName: me.displayName,
					ftpWatts: me.ftpWatts,
					weightKg: me.weightKg,
					stravaUpload: on,
				});
				return err?.message ?? null;
			}}
		/>
		<PasskeyList />
		<SettingRow label="This device">
			<button
				onclick={() => account.signOut()}
				class="btn btn-secondary btn-xs shrink-0"
			>
				Sign out
			</button>
		</SettingRow>
		<SignOutElsewhere />
	</SettingsSection>
{/if}
