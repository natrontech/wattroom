<script lang="ts">
	// Your look (look.ts): a stage that shows you on the sofa, standing or on
	// the bike, and the parts in tabs, every choice drawn on you before you
	// pick it. Saved, it reaches every voice channel you stand in on the next
	// tick, and the road once your sprite is drawn again.
	import Modal from '#lib/components/Modal.svelte';
	import Banner from '#lib/components/Banner.svelte';
	import Armchair from '@lucide/svelte/icons/armchair';
	import Ban from '@lucide/svelte/icons/ban';
	import Bike from '@lucide/svelte/icons/bike';
	import Dices from '@lucide/svelte/icons/dices';
	import Lock from '@lucide/svelte/icons/lock';
	import Face from '@lucide/svelte/icons/face-slightly-smiling';
	import Footprints from '@lucide/svelte/icons/footprints';
	import PawPrint from '@lucide/svelte/icons/paw-print';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import Scissors from '@lucide/svelte/icons/scissors';
	import Shirt from '@lucide/svelte/icons/shirt';
	import Standing from '@lucide/svelte/icons/person-arms-spread';
	import Undo from '@lucide/svelte/icons/undo-2';
	import Wand from '@lucide/svelte/icons/wand-sparkles';
	import X from '@lucide/svelte/icons/x';
	import { account } from '#lib/account.svelte.ts';
	import { levelFromXp } from '#lib/level.ts';
	import { unlockLevel } from '#lib/lounge/unlocks.ts';
	import { palette } from '#lib/palette.svelte.ts';
	import { toasts } from '#lib/toast.svelte.ts';
	import {
		HAIRS,
		LOUNGE,
		SKINS,
		applyLoungeTheme,
	} from '#lib/lounge/palette.ts';
	import {
		BADGES,
		BEARDS,
		CHEEKS,
		CLOTHES,
		GLASSES,
		HAIR_NAMES,
		HATS,
		LEGS,
		OLD_BEANIE,
		OUTFITS,
		PATTERNS,
		PETS,
		RAINBOW,
		TOPS,
		encodeLook,
		hairOutOfBeanie,
		lookOf,
		shuffledLook,
		type Look,
		type Part,
	} from '#lib/lounge/look.ts';
	import { dress } from '#lib/lounge/figures.ts';
	import {
		LEG,
		drawFigure,
		stripeOn,
		type Pose,
	} from '#lib/lounge/draw-people.ts';
	import { outlined, rect } from '#lib/lounge/pixel.ts';
	import { PEDAL_FRAMES, drawCyclist } from '#lib/lounge/draw-rider.ts';
	import { hexOf, seededLoadout } from '#lib/world/loadout.ts';

	let { onclose }: { onclose: () => void } = $props();

	const id = account.me?.id ?? '';
	const level = $derived(levelFromXp(account.me?.totalXp ?? 0));
	const saved = hairOutOfBeanie(lookOf(id, account.me?.loungeLook));
	let look = $state<Look>(saved);
	let history = $state<Look[]>([]);
	let saving = $state(false);
	let error = $state('');
	const changed = $derived(encodeLook(look) !== encodeLook(saved));

	type Tab = 'outfits' | 'face' | 'hair' | 'top' | 'legs' | 'extras';
	const TABS = [
		{ id: 'outfits', label: 'Outfits', icon: Wand },
		{ id: 'face', label: 'Face', icon: Face },
		{ id: 'hair', label: 'Hair', icon: Scissors },
		{ id: 'top', label: 'Top', icon: Shirt },
		{ id: 'legs', label: 'Legs', icon: Footprints },
		{ id: 'extras', label: 'Extras', icon: PawPrint },
	] as const;
	let tab = $state<Tab>('outfits');

	type Stage = Pose | 'bike';
	const STAGES = [
		{ id: 'sofa', label: 'Sofa', icon: Armchair },
		{ id: 'stand', label: 'Standing', icon: Standing },
		{ id: 'bike', label: 'Bike', icon: Bike },
	] as const;
	let stage = $state<Stage>('sofa');

	const HAIR_COLOUR_NAMES = [
		'Dark brown',
		'Black',
		'Blond',
		'Red',
		'Brown',
		'Grey',
		'White',
		'Pink',
		'Violet',
		'Blue',
		'Green',
	];
	const SKIN_SWATCHES = SKINS.map((hex, i) => ({ name: `Tone ${i + 1}`, hex }));
	const HAIR_SWATCHES = HAIRS.map((hex, i) => ({
		name: HAIR_COLOUR_NAMES[i],
		hex,
	}));
	/** Every hair style but the beanie it was before hats came. */
	const HAIR_STYLES = HAIR_NAMES.map((_, n) => n).filter(
		(n) => n !== OLD_BEANIE,
	);
	/** A hat picked with none on comes in a colour that shows on any wall. */
	const HAT_DEFAULT = CLOTHES.findIndex((c) => c.name === 'Coral') + 1;
	/** The jersey the road seeds you: a top left at its default wears its colour. */
	const jersey =
		hexOf.get(String(seededLoadout(id).colours?.jerseyA)) ?? LOUNGE.shirt;

	function set(changes: Partial<Look>) {
		history = [...history.slice(-40), look];
		look = { ...look, ...changes };
	}
	function undo() {
		const last = history.at(-1);
		if (!last) return;
		history = history.slice(0, -1);
		look = last;
	}
	/** A hat shape: on, in the colour it had or coral; or none. */
	const hatOf = (n: number): Partial<Look> =>
		n < 0
			? { hatColour: 0 }
			: { hat: n, hatColour: look.hatColour || HAT_DEFAULT };

	async function save() {
		saving = true;
		error = '';
		const failed = await account.setLoungeLook(encodeLook(look));
		saving = false;
		if (failed) {
			error = failed.message;
			return;
		}
		toasts.push('Your new look is on, in the lounge and on the road.');
		onclose();
	}

	// ---- Drawing -----------------------------------------------------------

	const figureOf = (l: Look) =>
		dress({ id, name: '', loungeLook: encodeLook(l) });

	/** A part of the figure in art pixels, from its x and seat row: what a tile shows. */
	type Crop = {
		pose: Pose;
		x: number;
		y: number;
		w: number;
		h: number;
		scale: number;
	};
	const HEAD: Crop = { pose: 'sofa', x: -10, y: -27, w: 20, h: 21, scale: 3 };
	const UPPER: Crop = { pose: 'sofa', x: -10, y: -18, w: 20, h: 21, scale: 3 };
	const LOWER: Crop = { pose: 'stand', x: -10, y: -8, w: 20, h: 21, scale: 3 };
	const WHOLE: Crop = { pose: 'stand', x: -10, y: -26, w: 20, h: 37, scale: 3 };
	/** Wide enough for a dog at the feet, tall enough for a duck on a hat. */
	const PETS_CROP: Crop = {
		pose: 'stand',
		x: -9,
		y: -32,
		w: 26,
		h: 43,
		scale: 3,
	};

	const reduced =
		typeof matchMedia === 'function' &&
		matchMedia('(prefers-reduced-motion: reduce)').matches;

	/** A tile's picture: the figure in `l`, cut to `crop`, on the lounge's wall. */
	function thumb(l: Look, crop: Crop) {
		return (canvas: HTMLCanvasElement) => {
			applyLoungeTheme(palette.active);
			const g = canvas.getContext('2d')!;
			g.fillStyle = LOUNGE.wall;
			g.fillRect(0, 0, crop.w, crop.h);
			g.fillStyle = LOUNGE.wallLight;
			g.fillRect(0, crop.h - 3, crop.w, 3);
			drawFigure(g, figureOf(l), -crop.x, -crop.y, crop.pose);
		};
	}

	/** The stage, in art pixels. */
	const SW = 60;
	const SH = 52;
	const FLOOR = 44;
	/** The stage: you where you picked, blinking, the bike's pedals turning. */
	function drawStage(canvas: HTMLCanvasElement) {
		applyLoungeTheme(palette.active);
		const g = canvas.getContext('2d')!;
		const f = figureOf(look);
		const where = stage;
		let frame = 0;
		const paint = (t?: number) => {
			const C = LOUNGE;
			rect(g, 0, 0, SW, SH, C.wall);
			for (let x = 2; x < SW; x += 6) rect(g, x, 0, 1, FLOOR, C.wallLight);
			rect(g, 0, FLOOR, SW, SH - FLOOR, C.floor);
			rect(g, 0, FLOOR, SW, 1, C.floorLight);
			if (where === 'sofa') {
				// A stretch of the room's sofa, its seat at the figure's base.
				const r = SW - 4;
				outlined(
					g,
					[
						[10, 19, SW - 20, 12, C.sofa],
						[12, 31, SW - 24, 12, C.sofa],
						[4, 23, 8, 22, C.sofa],
						[r - 8, 23, 8, 22, C.sofa],
					],
					C.ink,
				);
				rect(g, 10, 19, SW - 20, 2, C.sofaLight);
				rect(g, 12, 31, SW - 24, 1, C.sofaTop);
				rect(g, 12, 32, SW - 24, 3, C.sofaLight);
				rect(g, 12, 41, SW - 24, 2, C.sofaDark);
				for (const x of [4, r - 8]) {
					rect(g, x, 23, 8, 2, C.sofaTop);
					rect(g, x, 43, 8, 2, C.sofaDark);
				}
				drawFigure(g, f, SW / 2, 36, 'sofa', t);
			} else if (where === 'stand') {
				drawFigure(g, f, SW / 2, FLOOR + 2 - LEG, 'stand', t);
			} else {
				const stroke = t === undefined ? 0 : Math.floor(t * 10) % PEDAL_FRAMES;
				drawCyclist(g, f, 'side', stroke, SW / 2 - 1, FLOOR + 2, {
					shadow: true,
				});
			}
		};
		paint(reduced ? undefined : 0);
		if (reduced) return;
		const start = performance.now();
		let last = 0;
		const tick = (now: number) => {
			frame = requestAnimationFrame(tick);
			// A dozen frames a second: the room's own pace.
			if (now - last < 80) return;
			last = now;
			paint((now - start) / 1000);
		};
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	}
</script>

{#snippet heading(label: string, value?: string)}
	<h3 class="mb-2 flex items-baseline gap-2">
		<span class="text-sm font-semibold">{label}</span>
		{#if value}<span class="text-muted text-[13px]">{value}</span>{/if}
	</h3>
{/snippet}

<!-- Choices drawn on you: each tile is you wearing it. -->
{#snippet tiles(
	label: string,
	options: {
		n: number;
		name: string;
		changes: Partial<Look>;
		/** The level it opens at, for what not everybody has. */
		opensAt?: number;
	}[],
	current: number,
	crop: Crop,
)}
	<section>
		{@render heading(label, options.find((o) => o.n === current)?.name)}
		<div
			class="grid gap-2"
			style:grid-template-columns="repeat(auto-fill, minmax({crop.w *
				crop.scale +
				12}px, 1fr))"
		>
			{#each options as o (o.n)}
				{@const locked = (o.opensAt ?? 0) > level}
				<button
					type="button"
					onclick={() => set(o.changes)}
					disabled={locked}
					aria-pressed={current === o.n}
					title={locked ? `${o.name}: opens at level ${o.opensAt}` : o.name}
					class="group flex flex-col items-center gap-1 rounded-lg p-1.5 transition-colors {current ===
					o.n
						? 'bg-ink/15'
						: 'enabled:hover:bg-ink/6'}"
				>
					<canvas
						{@attach thumb({ ...look, ...o.changes }, crop)}
						width={crop.w}
						height={crop.h}
						aria-hidden="true"
						class="rounded-sm [image-rendering:pixelated] {locked
							? 'opacity-50'
							: ''}"
						style:width="{crop.w * crop.scale}px"
						style:height="{crop.h * crop.scale}px"
					></canvas>
					<span
						class="w-full text-center text-xs leading-tight text-balance {current ===
						o.n
							? 'text-ink'
							: 'text-muted group-hover:text-ink'}"
					>
						{o.name}
						{#if locked}<span class="flex items-center justify-center gap-1">
								<Lock size={11} aria-hidden="true" /> Level {o.opensAt}
							</span>{/if}
					</span>
				</button>
			{/each}
		</div>
	</section>
{/snippet}

<!-- Colours as swatches. `zero` is what 0 is: none, or a default colour. -->
{#snippet swatches(
	label: string,
	part: Part,
	colours: readonly { name: string; hex: string }[],
	zero?: { name: string; hex?: string; icon?: typeof Bike },
)}
	{@const n = look[part]}
	{@const offset = zero ? 1 : 0}
	{@const name = zero && n === 0 ? zero.name : colours[n - offset]?.name}
	<section>
		{@render heading(label, name)}
		<div class="flex flex-wrap gap-2">
			{#if zero}
				<button
					type="button"
					onclick={() => set({ [part]: 0 })}
					aria-pressed={n === 0}
					aria-label={zero.name}
					title={zero.name}
					class="swatch grid place-items-center {zero.hex ? '' : 'bg-ink/5'}"
					style:background={zero.hex}
				>
					{#if !zero.hex}<Ban size={16} class="text-muted" />
					{:else if zero.icon}<zero.icon
							size={16}
							color={stripeOn(zero.hex)}
						/>{/if}
				</button>
			{/if}
			{#each colours as c, i (c.name)}
				<button
					type="button"
					onclick={() => set({ [part]: i + offset })}
					aria-pressed={n === i + offset}
					aria-label={c.name}
					title={c.name}
					class="swatch"
					style:background={c.hex}
				></button>
			{/each}
		</div>
	</section>
{/snippet}

<Modal label="Your look" {onclose} class="max-w-5xl">
	<div
		class="flex h-[min(48rem,calc(100dvh-5rem-var(--safe-top)-var(--safe-bottom)))] flex-col gap-4"
	>
		<header class="flex items-start justify-between gap-4">
			<div>
				<h2 class="section-title">Your look</h2>
				<p class="text-muted text-[13px]">In the lounge and on the road.</p>
			</div>
			<button
				type="button"
				onclick={onclose}
				aria-label="Close"
				class="icon-btn icon-btn-sm btn-ghost -mt-1 -mr-1"
			>
				<X size={18} />
			</button>
		</header>

		<div class="flex min-h-0 flex-1 flex-col gap-4 md:flex-row md:gap-6">
			<!-- The stage. -->
			<div class="flex shrink-0 flex-col items-center gap-3 md:w-[300px]">
				<canvas
					{@attach drawStage}
					width={SW}
					height={SH}
					aria-label={stage === 'bike'
						? 'You on the bike, as you look now'
						: stage === 'stand'
							? 'You standing, as you look now'
							: 'You on the sofa, as you look now'}
					class="w-[180px] rounded-lg [image-rendering:pixelated] md:w-[300px]"
					style:aspect-ratio="{SW} / {SH}"
				></canvas>
				<div
					role="radiogroup"
					aria-label="Where the preview shows you"
					class="bg-ink/6 flex rounded-lg p-0.5"
				>
					{#each STAGES as s (s.id)}
						<button
							type="button"
							role="radio"
							aria-checked={stage === s.id}
							onclick={() => (stage = s.id)}
							class="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] pointer-coarse:min-h-11 {stage ===
							s.id
								? 'bg-ink/15 text-ink'
								: 'text-muted hover:text-ink'}"
						>
							<s.icon size={14} />
							{s.label}
						</button>
					{/each}
				</div>
				<div class="flex gap-1 max-md:hidden">
					<button
						type="button"
						onclick={() =>
							set(
								hairOutOfBeanie({
									...shuffledLook(Math.random, level),
									skin: look.skin,
								}),
							)}
						class="btn btn-ghost btn-sm"
					>
						<Dices size={14} /> Surprise me
					</button>
					<button
						type="button"
						onclick={undo}
						disabled={!history.length}
						class="btn btn-ghost btn-sm"
					>
						<Undo size={14} /> Undo
					</button>
				</div>
			</div>

			<!-- The parts. -->
			<div class="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
				<div
					role="tablist"
					aria-label="Parts of your look"
					class="border-frame -mx-1 flex gap-1 overflow-x-auto border-b px-1"
				>
					{#each TABS as t (t.id)}
						<button
							type="button"
							role="tab"
							aria-selected={tab === t.id}
							onclick={() => (tab = t.id)}
							class="-mb-px flex min-w-0 flex-1 flex-col items-center gap-0.5 border-b-2 px-1 py-1.5 text-xs font-medium md:flex-none md:flex-row md:gap-1.5 md:px-3 md:py-2 md:text-sm pointer-coarse:min-h-11 {tab ===
							t.id
								? 'border-ink text-ink'
								: 'text-muted hover:text-ink border-transparent'}"
						>
							<t.icon size={16} />
							{t.label}
						</button>
					{/each}
				</div>

				<div role="tabpanel" class="-mr-2 min-h-0 flex-1 overflow-y-auto pr-2">
					<div class="grid gap-5 pb-2">
						{#if tab === 'outfits'}
							<p class="text-muted text-sm">
								One tap for the clothes. Your face and hair stay.
							</p>
							{@render tiles(
								'Outfits',
								OUTFITS.map((o, n) => ({ n, name: o.name, changes: o.look })),
								OUTFITS.findIndex((o) =>
									Object.entries(o.look).every(
										([k, v]) => look[k as Part] === v,
									),
								),
								WHOLE,
							)}
						{:else if tab === 'face'}
							{@render swatches('Skin', 'skin', SKIN_SWATCHES)}
							{@render tiles(
								'Cheeks',
								CHEEKS.map((name, n) => ({ n, name, changes: { cheeks: n } })),
								look.cheeks,
								HEAD,
							)}
							{@render tiles(
								'Glasses',
								GLASSES.map((name, n) => ({
									n,
									name,
									changes: { glasses: n },
								})),
								look.glasses,
								HEAD,
							)}
							{@render tiles(
								'Beard',
								BEARDS.map((name, n) => ({ n, name, changes: { beard: n } })),
								look.beard,
								HEAD,
							)}
						{:else if tab === 'hair'}
							{@render tiles(
								'Style',
								HAIR_STYLES.map((n) => ({
									n,
									name: HAIR_NAMES[n],
									changes: { hair: n },
								})),
								look.hair,
								HEAD,
							)}
							{@render swatches('Colour', 'hairColour', HAIR_SWATCHES)}
							{#if look.hatColour}
								<p class="text-muted -mt-2 text-[13px]">
									Your hat cuts tall styles short.
									<button
										type="button"
										class="btn-link"
										onclick={() => set({ hatColour: 0 })}
									>
										Take it off
									</button>
								</p>
							{/if}
						{:else if tab === 'top'}
							{@render tiles(
								'Style',
								TOPS.map((name, n) => ({ n, name, changes: { top: n } })),
								look.top,
								UPPER,
							)}
							{@render swatches('Colour', 'topColour', CLOTHES, {
								name: 'Your road jersey',
								hex: jersey,
								icon: Bike,
							})}
							{@render tiles(
								'Pattern',
								PATTERNS.map((name, n) => ({
									n,
									name,
									changes: { pattern: n },
								})),
								look.pattern,
								UPPER,
							)}
							{#if look.pattern && look.pattern !== RAINBOW}
								{@render swatches('Pattern colour', 'accent', CLOTHES, {
									name: 'Black or white, whichever shows',
									hex: 'linear-gradient(135deg, #f0ecff 50%, #1a1424 50%)',
								})}
							{/if}
							{@render tiles(
								'Badge',
								BADGES.map((name, n) => ({ n, name, changes: { badge: n } })),
								look.badge,
								UPPER,
							)}
						{:else if tab === 'legs'}
							{@render tiles(
								'Style',
								LEGS.map((name, n) => ({ n, name, changes: { legs: n } })),
								look.legs,
								LOWER,
							)}
							{@render swatches('Colour', 'trousers', CLOTHES, {
								name: 'Plain',
								hex: LOUNGE.pants,
							})}
							{@render swatches('Socks', 'socks', CLOTHES, { name: 'None' })}
							{@render swatches('Shoes', 'shoes', CLOTHES, {
								name: 'Dark',
								hex: LOUNGE.ink,
							})}
						{:else}
							{@render tiles(
								'Hat',
								[
									{ n: -1, name: 'None', changes: hatOf(-1) },
									...HATS.map((name, n) => ({
										n,
										name,
										changes: hatOf(n),
										opensAt: unlockLevel('hat', n),
									})),
								],
								look.hatColour ? look.hat : -1,
								HEAD,
							)}
							{#if look.hatColour}
								{@render swatches('Hat colour', 'hatColour', CLOTHES)}
							{/if}
							{@render swatches('Scarf', 'scarf', CLOTHES, { name: 'None' })}
							{@render tiles(
								'Pet',
								PETS.map((name, n) => ({
									n,
									name,
									changes: { pet: n },
									opensAt: unlockLevel('pet', n),
								})),
								look.pet,
								PETS_CROP,
							)}
						{/if}
					</div>
				</div>
			</div>
		</div>

		{#if error}<Banner tone="error">{error}</Banner>{/if}
		<footer
			class="border-frame flex flex-wrap items-center gap-2 border-t pt-3"
		>
			<div class="flex gap-1 md:hidden">
				<button
					type="button"
					onclick={() =>
						set(
							hairOutOfBeanie({
								...shuffledLook(Math.random, level),
								skin: look.skin,
							}),
						)}
					aria-label="Surprise me"
					class="icon-btn btn-ghost"
				>
					<Dices size={18} />
				</button>
				<button
					type="button"
					onclick={undo}
					disabled={!history.length}
					aria-label="Undo"
					class="icon-btn btn-ghost"
				>
					<Undo size={18} />
				</button>
			</div>
			{#if changed}
				<button
					type="button"
					onclick={() => set(saved)}
					class="btn btn-ghost btn-xs max-sm:hidden"
				>
					<RotateCcw size={14} /> Back to saved
				</button>
			{/if}
			<div class="ml-auto flex gap-2">
				<button type="button" onclick={onclose} class="btn btn-ghost">
					Cancel
				</button>
				<button
					type="button"
					onclick={() => void save()}
					disabled={saving || !id || !changed}
					class="btn btn-primary"
				>
					{saving ? 'Saving…' : 'Save look'}
				</button>
			</div>
		</footer>
	</div>
</Modal>

<style>
	.swatch {
		width: 2.25rem;
		height: 2.25rem;
		border-radius: 9999px;
		border: 1px solid color-mix(in oklab, var(--color-muted) 30%, transparent);
		transition: box-shadow var(--dur-quick);
	}
	@media (pointer: coarse) {
		.swatch {
			width: 2.75rem;
			height: 2.75rem;
		}
	}
	.swatch[aria-pressed='true'] {
		box-shadow:
			0 0 0 2px var(--color-surface-raised),
			0 0 0 4px var(--color-ink);
	}
</style>
