/**
 * The crew's album of rare visitors (moments.ts): each one's name and its
 * cryptic hint, and the crew's list of who has come by.
 */
import { api } from '#lib/api.ts';
import type { Visitor } from '#lib/lounge/moments.ts';

export interface Sighting {
	kind: string;
	seenAt: string;
}

export const VISITOR_NOTES: Record<Visitor, { name: string; hint: string }> = {
	fox: { name: 'Fox', hint: 'Snow falls, and everyone has gone to bed.' },
	cow: { name: 'Cow', hint: 'A clear day. Listen for the bell.' },
	star: { name: 'Shooting star', hint: 'Clear nights are for wishing.' },
	rainbow: { name: 'Rainbow', hint: 'Rain on a bright day.' },
	snail: { name: 'Snail', hint: 'It likes the sill wet and the light low.' },
	hedgehog: { name: 'Hedgehog', hint: 'Autumn, once the light goes.' },
	mouse: { name: 'Mouse', hint: 'Turn the lamp off and sit still.' },
	ibex: { name: 'Ibex', hint: 'A snow day. Look up.' },
	sleigh: { name: 'Sleigh', hint: 'One night of the year.' },
	bat: { name: 'Bat', hint: 'The week before Halloween, after dark.' },
	drone: { name: 'Delivery drone', hint: 'Friday night. Somebody ordered.' },
	marmot: { name: 'Marmot', hint: 'Spring wakes the sleepers.' },
};

/** What a crew did together that the album keeps (protocol LoungeMoments). */
export const MOMENTS = ['proscht'] as const;
export type AlbumMoment = (typeof MOMENTS)[number];

export const MOMENT_NOTES: Record<AlbumMoment, { name: string; hint: string }> =
	{
		proscht: {
			name: 'Proscht!',
			hint: 'Three mugs raised within five seconds.',
		},
	};

/** Who comes by on the floor: everyone else passes the window. */
const ON_THE_FLOOR: readonly Visitor[] = ['hedgehog', 'mouse'];
/** The shooting star crosses the window in the first fifth of its stay (draw-visitors.ts). */
const STAR_SHOWS = 0.2;

/**
 * Whether a visitor is on screen now, so the album only keeps what was
 * there to see: a shooting star only while it streaks, and nothing at the
 * window while a picture on the wall hides it.
 */
export function sighted(v: { kind: Visitor; f: number }, cinema: boolean) {
	if (cinema && !ON_THE_FLOOR.includes(v.kind)) return false;
	return v.kind !== 'star' || v.f < STAR_SHOWS;
}

export async function fetchAlbum(crew: string): Promise<Sighting[]> {
	const res = await api<{ sightings: Sighting[] }>(
		`/api/crews/${crew}/sightings`,
	);
	return res.ok ? res.data.sightings : [];
}

export const saveSighting = (crew: string, kind: Visitor | AlbumMoment) =>
	api(`/api/crews/${crew}/sightings`, { method: 'POST', json: { kind } });
