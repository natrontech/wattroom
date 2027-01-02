/**
 * What a rider wears in the cozy room, put together from parts in the
 * lounge's editor (LookEditor) and kept as one base-36 character per part, in
 * PARTS order: the server keeps the string's shape and the roster carries it.
 * A rider who picked nothing, or a character this build does not know, wears
 * the part seeded from their id, so every screen dresses them alike.
 */
import { HAIRS, SKINS } from '#lib/lounge/palette.ts';
import { unlockLevel } from '#lib/lounge/unlocks.ts';
import { fnv } from '#lib/world/loadout.ts';

/** What a top, trousers, shoes, a cap or a scarf may be dyed. */
export const CLOTHES = [
	{ name: 'Violet', hex: '#8b6cff' },
	{ name: 'Teal', hex: '#3de0d0' },
	{ name: 'Sun', hex: '#ffd27a' },
	{ name: 'Coral', hex: '#ff8a6a' },
	{ name: 'Red', hex: '#d8404a' },
	{ name: 'Rose', hex: '#e86aa8' },
	{ name: 'Sky', hex: '#5aa0e8' },
	{ name: 'Navy', hex: '#2b3a7a' },
	{ name: 'Forest', hex: '#2a8a6a' },
	{ name: 'Olive', hex: '#7a8a3a' },
	{ name: 'Cream', hex: '#f0e6d0' },
	{ name: 'Grey', hex: '#7a7488' },
	{ name: 'Black', hex: '#1a1424' },
] as const;

export const HAIR_NAMES = [
	'Short',
	'Long',
	'Bun',
	'Beanie',
	'Mohawk',
	'Curls',
	'Ponytail',
	'Bald',
	'Afro',
	'Braids',
	'Side part',
	'Top knot',
	'Mullet',
	'Pigtails',
	'Spiky',
] as const;
/** The hair style 3 was before hats came: the editor turns it into a beanie (hairOutOfBeanie). */
export const OLD_BEANIE = 3;
export const TOPS = [
	'Tee',
	'Hoodie',
	'Jersey',
	'Sweater',
	'Vest',
	'Rain jacket',
	'Overalls',
	'Track top',
] as const;
export const PATTERNS = [
	'Plain',
	'Stripes',
	'Polka dots',
	'Sash',
	'Rainbow',
	'Yoke',
] as const;
/** The pattern that brings its own colours, so it takes no accent. */
export const RAINBOW = 4;
export const GLASSES = ['None', 'Round', 'Shades', 'Sport', 'Hearts'] as const;
export const BEARDS = [
	'None',
	'Stubble',
	'Moustache',
	'Beard',
	'Handlebar',
	'Goatee',
] as const;
export const BADGES = [
	'None',
	'Star',
	'Heart',
	'Bolt',
	'Race bib',
	'Flower',
] as const;
export const PETS = [
	'None',
	'Dog',
	'Parrot',
	'Hamster',
	'Duck',
	'Snail',
	'Cat',
	'Dragon',
] as const;
/** What a hat is, worn when hatColour is not 0. */
export const HATS = [
	'Cap',
	'Beanie',
	'Headband',
	'Bucket hat',
	'Cycling cap',
	'Party hat',
	'Wizard hat',
	'Halo',
] as const;
export const LEGS = ['Trousers', 'Shorts', 'Skirt'] as const;
export const CHEEKS = ['None', 'Blush', 'Freckles'] as const;

/**
 * Every part, in the order the string keeps them, and how many choices it
 * has. A dyed part's 0 is its default (the road jersey's colour, the room's
 * trousers, dark shoes, no hat, no scarf, no socks, a pattern's own ink),
 * then CLOTHES in order. New parts go at the end and new choices at the end
 * of a part: a string written before them still reads the same.
 */
export const PARTS = {
	skin: SKINS.length,
	hair: HAIR_NAMES.length,
	hairColour: HAIRS.length,
	top: TOPS.length,
	topColour: CLOTHES.length + 1,
	pattern: PATTERNS.length,
	trousers: CLOTHES.length + 1,
	shoes: CLOTHES.length + 1,
	glasses: GLASSES.length,
	hatColour: CLOTHES.length + 1,
	scarf: CLOTHES.length + 1,
	beard: BEARDS.length,
	badge: BADGES.length,
	pet: PETS.length,
	socks: CLOTHES.length + 1,
	hat: HATS.length,
	legs: LEGS.length,
	cheeks: CHEEKS.length,
	accent: CLOTHES.length + 1,
} as const;
export type Part = keyof typeof PARTS;
export type Look = Record<Part, number>;
const ORDER = Object.keys(PARTS) as Part[];

/**
 * The look seeded from a rider's id: what everyone wore before the editor,
 * drawn from the swatches there were then, in a jersey the road's colour.
 */
export function seededLook(id: string): Look {
	const seed = fnv(id);
	return {
		skin: seed % 6,
		hair: (seed >>> 12) % 4,
		hairColour: (seed >>> 8) % 6,
		top: 2,
		topColour: 0,
		pattern: 0,
		trousers: 0,
		shoes: 0,
		glasses: 0,
		hatColour: 0,
		scarf: 0,
		beard: 0,
		badge: 0,
		pet: 0,
		socks: 0,
		hat: 0,
		legs: 0,
		cheeks: 0,
		accent: 0,
	};
}

/** A rider's look: what they picked, the seeded part wherever they picked nothing this build knows. */
export function lookOf(id: string, text?: string): Look {
	const look = seededLook(id);
	ORDER.forEach((part, i) => {
		const n = parseInt(text?.[i] ?? '', 36);
		if (n >= 0 && n < PARTS[part]) look[part] = n;
	});
	return look;
}

export const encodeLook = (look: Look): string =>
	ORDER.map((part) => look[part].toString(36)).join('');

/** Any look at all a rider of this level may wear: the editor's dice. */
export function shuffledLook(
	r: () => number = Math.random,
	level = Infinity,
): Look {
	return Object.fromEntries(
		ORDER.map((part) => {
			const n = Math.floor(r() * PARTS[part]);
			return [part, (unlockLevel(part, n) ?? 0) > level ? 0 : n];
		}),
	) as Look;
}

/** A dyed part's colour, or `fallback` for its 0. */
export const dyed = (n: number, fallback: string): string =>
	n > 0 ? CLOTHES[n - 1].hex : fallback;

/** A dyed part's number for a CLOTHES colour. */
const dye = (name: (typeof CLOTHES)[number]['name']): number =>
	CLOTHES.findIndex((c) => c.name === name) + 1;

/**
 * A look whose hair is the beanie it had before hats came: short hair under
 * a beanie, dyed as its top was or navy.
 */
export function hairOutOfBeanie(look: Look): Look {
	if (look.hair !== OLD_BEANIE) return look;
	return {
		...look,
		hair: 0,
		hat: HATS.indexOf('Beanie'),
		hatColour: look.hatColour || look.topColour || dye('Navy'),
	};
}

/** The parts an outfit changes: clothes only, never the face, the hair or the pet. */
export const OUTFIT_PARTS = [
	'top',
	'topColour',
	'pattern',
	'accent',
	'legs',
	'trousers',
	'socks',
	'shoes',
	'hat',
	'hatColour',
	'scarf',
] as const satisfies readonly Part[];

/** Whole outfits to start from, each a nod to a kit or a day out. */
export const OUTFITS: {
	name: string;
	look: Record<(typeof OUTFIT_PARTS)[number], number>;
}[] = [
	{
		name: 'Climber',
		look: {
			top: 2,
			topColour: dye('Cream'),
			pattern: PATTERNS.indexOf('Polka dots'),
			accent: dye('Red'),
			legs: 1,
			trousers: dye('Black'),
			socks: dye('Cream'),
			shoes: dye('Black'),
			hat: 0,
			hatColour: 0,
			scarf: 0,
		},
	},
	{
		name: 'Leader',
		look: {
			top: 2,
			topColour: dye('Sun'),
			pattern: 0,
			accent: 0,
			legs: 1,
			trousers: dye('Black'),
			socks: dye('Cream'),
			shoes: dye('Cream'),
			hat: 0,
			hatColour: 0,
			scarf: 0,
		},
	},
	{
		name: 'Champion',
		look: {
			top: 2,
			topColour: dye('Cream'),
			pattern: RAINBOW,
			accent: 0,
			legs: 1,
			trousers: dye('Black'),
			socks: dye('Cream'),
			shoes: dye('Black'),
			hat: 0,
			hatColour: 0,
			scarf: 0,
		},
	},
	{
		name: 'Retro',
		look: {
			top: 2,
			topColour: dye('Sky'),
			pattern: PATTERNS.indexOf('Yoke'),
			accent: dye('Navy'),
			legs: 1,
			trousers: dye('Black'),
			socks: dye('Cream'),
			shoes: dye('Black'),
			hat: HATS.indexOf('Cycling cap'),
			hatColour: dye('Cream'),
			scarf: 0,
		},
	},
	{
		name: 'Cozy',
		look: {
			top: 3,
			topColour: dye('Coral'),
			pattern: 0,
			accent: 0,
			legs: 0,
			trousers: dye('Grey'),
			socks: dye('Rose'),
			shoes: 0,
			hat: HATS.indexOf('Beanie'),
			hatColour: dye('Navy'),
			scarf: dye('Sun'),
		},
	},
	{
		name: 'Rainy day',
		look: {
			top: 5,
			topColour: dye('Sun'),
			pattern: 0,
			accent: 0,
			legs: 0,
			trousers: dye('Navy'),
			socks: 0,
			shoes: dye('Black'),
			hat: HATS.indexOf('Bucket hat'),
			hatColour: dye('Sun'),
			scarf: 0,
		},
	},
	{
		name: 'Weekend',
		look: {
			top: 0,
			topColour: dye('Teal'),
			pattern: PATTERNS.indexOf('Stripes'),
			accent: dye('Navy'),
			legs: 1,
			trousers: dye('Olive'),
			socks: dye('Cream'),
			shoes: dye('Cream'),
			hat: 0,
			hatColour: dye('Navy'),
			scarf: 0,
		},
	},
	{
		name: 'Workshop',
		look: {
			top: TOPS.indexOf('Overalls'),
			topColour: dye('Red'),
			pattern: 0,
			accent: 0,
			legs: 0,
			trousers: dye('Navy'),
			socks: 0,
			shoes: dye('Black'),
			hat: 0,
			hatColour: 0,
			scarf: 0,
		},
	},
];
