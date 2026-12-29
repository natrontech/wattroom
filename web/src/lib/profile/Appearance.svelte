<script lang="ts">
	// The Appearance section of the profile page (#331, ADR-0005 amended):
	// the palette, and the scheme toggle that lived on the room rail until
	// ADR-0020 retired it (#326). Split out of the page for size.
	import PalettePicker from '#lib/components/PalettePicker.svelte';
	import Segmented from '#lib/components/Segmented.svelte';
	import SettingRow from '#lib/components/SettingRow.svelte';
	import SettingsSection from '#lib/components/SettingsSection.svelte';
	import { prefersReducedMotion } from '#lib/motion/index.ts';
	import { theme, type ThemeChoice } from '#lib/theme.svelte.ts';
	import { STEADY_BUTTON } from '#lib/world/ride-view.ts';
	import {
		setWorldDiorama,
		setWorldMode,
		WORLD_MODES,
		worldDiorama,
		worldMode,
		type WorldMode,
	} from '#lib/world/mode.ts';
	import Monitor from '@lucide/svelte/icons/monitor';
	import Moon from '@lucide/svelte/icons/moon';
	import Sun from '@lucide/svelte/icons/sun';

	const SCHEMES: { value: ThemeChoice; label: string; icon: typeof Monitor }[] =
		[
			{ value: 'auto', label: 'Auto', icon: Monitor },
			{ value: 'dark', label: 'Dark', icon: Moon },
			{ value: 'light', label: 'Light', icon: Sun },
		];

	// The World control (#3214, ADR-0079): 3D or Flat on this device, and how
	// much the world moves. Never chosen is the world.
	let mode = $state<WorldMode>(worldMode() ?? 'full');
	let chosen = $state(worldMode() !== null);
	function choose(next: WorldMode) {
		mode = next;
		chosen = true;
		setWorldMode(next);
	}

	// Diorama 3D (diorama.ts): the world as a model railway with the lounge's people, until the rider picks Smooth.
	let diorama = $state(worldDiorama());
	function look(on: boolean) {
		diorama = on;
		setWorldDiorama(on);
	}
	const LOOKS = [
		{ value: true, label: 'Diorama' },
		{ value: false, label: 'Smooth' },
	];
	const WORLDS = WORLD_MODES.map((option) => ({
		value: option.mode,
		label: option.label,
		title: option.line,
	}));
	const sentence = (line: string) =>
		`${line.charAt(0).toUpperCase()}${line.slice(1)}.`;
	const modeLine = $derived(
		WORLD_MODES.find((option) => option.mode === mode)?.line ?? '',
	);
</script>

<!-- Full theme (#331, ADR-0005 amended): every colour moves together. -->
<SettingsSection title="Appearance">
	<PalettePicker />
	<!-- Auto follows the OS, a ride included; TV mode and the HUD stay dark
	     (#4160). -->
	<SettingRow
		label="Scheme"
		hint="Auto follows your system. TV mode stays dark."
		stack
	>
		<Segmented
			options={SCHEMES}
			value={theme.current}
			label="Scheme"
			onpick={(value) => theme.set(value)}
		/>
	</SettingRow>
	<SettingRow label="3D world" hint={sentence(modeLine)} stack>
		<Segmented options={WORLDS} value={mode} label="3D world" onpick={choose} />
	</SettingRow>
	{#if !chosen && prefersReducedMotion.current}
		<div class="py-3.5">
			<button onclick={() => choose('steady')} class="btn btn-secondary btn-lg">
				{STEADY_BUTTON}
			</button>
		</div>
	{/if}
	<!-- Only where 3D draws: Flat has no look to choose. -->
	{#if mode !== 'flat'}
		<SettingRow
			label="3D look"
			hint="{diorama
				? 'A model railway, with the lounge’s people.'
				: 'Plain 3D, for a slower machine.'} From your next ride."
			stack
		>
			<Segmented
				options={LOOKS}
				value={diorama}
				label="3D look"
				onpick={look}
			/>
		</SettingRow>
	{/if}
</SettingsSection>
