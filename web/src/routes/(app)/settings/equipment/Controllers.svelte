<script lang="ts">
	// Controllers (#4236, #4563): one way to set a Zwift controller up, and
	// one table of what WattRoom does, the key and the Click V2 button that
	// run it, a press of either lighting its row. The table is open where
	// there are keys, folded on a touch screen.
	import SettingsSection from '#lib/components/SettingsSection.svelte';
	import { device } from '#lib/device.svelte.ts';
	import { shifterSlot } from '#lib/ble/controller-slot.svelte.ts';
	import { obcNet } from '#lib/ble/obc-net.svelte.ts';
	import { isTyping } from '#lib/keys.ts';
	import { pressOfController, pressOfKey } from '#lib/ride/controller-test.ts';
	import { controlsTable, keystrokeMap } from '#lib/ride/controls-table.ts';

	const ROWS = controlsTable();
	const KEYSTROKES = keystrokeMap();
	/** One key's cap. */
	const KEY = 'num bg-ink/8 inline-block rounded px-1.5 text-center';

	let lit = $state<string | null>(null);
	let from = $state('');
	let timer: ReturnType<typeof setTimeout> | undefined;
	function light(does: string, source: string) {
		lit = does;
		from = source;
		clearTimeout(timer);
		timer = setTimeout(() => (lit = null), 1200);
	}
	let rows = $state<HTMLTableSectionElement>();
	/** Whether the row a press lights is on screen. */
	function shows(does: string): boolean {
		const row = rows?.rows[ROWS.findIndex((r) => r.does === does)];
		if (!row) return false;
		const box = row.getBoundingClientRect();
		return box.bottom > 0 && box.top < window.innerHeight;
	}
	$effect(() => {
		const down = (event: KeyboardEvent) => {
			if (isTyping(event)) return;
			const does = pressOfKey(event);
			if (!does) return;
			// A clicker's keys: the row they light stays in view, held or not.
			// Further up or down they scroll, or the page would be stuck there.
			if ((event.key === 'PageUp' || event.key === 'PageDown') && shows(does))
				event.preventDefault();
			if (!event.repeat) light(does, event.key === ' ' ? 'Space' : event.key);
		};
		window.addEventListener('keydown', down);
		const off = shifterSlot.onAction((action, edge) => {
			if (edge === 'down') light(pressOfController(action), 'The controller');
		});
		return () => {
			window.removeEventListener('keydown', down);
			off();
			clearTimeout(timer);
		};
	});
</script>

<SettingsSection title="Controllers" id="controllers">
	<details>
		<summary class="cursor-pointer py-3.5 text-sm font-medium">
			Connect a Zwift Click, Play or Ride
		</summary>
		<div class="text-muted pb-4 pl-5 text-[13px] leading-relaxed">
			<ol class="list-decimal space-y-1 pl-4">
				<li>Install BikeControl and pair your controllers to it.</li>
				<li>Turn on its OpenBikeControl network mode.</li>
				<li>
					{#if obcNet.available}
						Pair Network shifter in Sensors, above.
					{:else}
						Pair Network shifter in the <a href="/download" class="btn-link">
							desktop app
						</a>.
					{/if}
				</li>
			</ol>
			<p class="mt-2">
				BikeControl is free for a few days, then 15 presses a day until you buy
				it. A Click V2 or Ride V2 also needs Zwift's own app once a day.
			</p>
		</div>
	</details>

	<details>
		<summary class="cursor-pointer py-3.5 text-sm font-medium">
			BikeControl without network mode
		</summary>
		<div class="text-muted pb-4 pl-5 text-[13px] leading-relaxed">
			<p>
				In its keystroke mode, take the Rouvy or TrainingPeaks Virtual preset
				and give the Click V2's buttons these keys.
			</p>
			<table class="mt-2">
				<thead class="text-left">
					<tr>
						<th class="pr-6 font-normal">Button</th>
						<th class="font-normal">Key</th>
					</tr>
				</thead>
				<tbody class="text-ink">
					{#each KEYSTROKES as [button, key] (button)}
						<tr>
							<td class="num pr-6">{button}</td>
							<td><kbd class="num">{key}</kbd></td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</details>

	<details open={!device.coarse}>
		<summary class="cursor-pointer py-3.5 text-sm font-medium">
			Keys and buttons
		</summary>
		<div class="pb-4">
			<p class="text-muted pl-5 text-[13px]">
				<span class="text-ink" aria-live="polite">
					{#if lit}{from} runs {lit}.{/if}
				</span>
				{#if !lit}Press one to see what it runs.{/if}
			</p>
			<table
				class="mt-2 w-full text-left text-[13px]"
				data-testid="controller-pad"
			>
				<thead class="text-muted">
					<tr>
						<th class="py-1 pr-3 pl-5 font-normal">Runs</th>
						<th class="py-1 pr-3 font-normal">Key</th>
						<!-- A word instead of a button: what any other OpenBikeControl
						     controller sends for it. -->
						<th class="py-1 font-normal">Click V2</th>
					</tr>
				</thead>
				<tbody bind:this={rows}>
					{#each ROWS as row (row.does)}
						{@const on = lit === row.does}
						<tr class={on ? 'bg-neon/15' : ''}>
							<td class="rounded-l py-1 pr-3 pl-5">{row.does}</td>
							<td class="py-1 pr-3 whitespace-nowrap">
								{#if row.key}
									<kbd class={KEY}>{row.key}</kbd>
								{:else}<span class="text-muted-dim">–</span>{/if}
							</td>
							<td
								class="rounded-r py-1 whitespace-nowrap max-[359px]:whitespace-normal"
							>
								{#each row.controller as button (button)}
									<kbd class="mr-1 min-w-6 {KEY}">{button}</kbd>
								{:else}
									<span class="text-muted-dim">
										{row.sends.join(', ') || '–'}
									</span>
								{/each}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</details>
</SettingsSection>
