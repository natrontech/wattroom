import type { Layout } from '../designed';

/**
 * The real places a world is being drawn from, by the id its route carries
 * (Route.scene), on this thread: the page's and its ground worker's each
 * keep their own, read from the same bytes.
 */
const scenes = new Map<string, Layout>();
/** A ride's place and the one before it, whose picture may still be drawn. */
const KEPT = 2;

export const realScene = (id: string | undefined): Layout | undefined =>
	id === undefined ? undefined : scenes.get(id);

export function keepScene(id: string, scene: Layout) {
	scenes.delete(id);
	scenes.set(id, scene);
	for (const old of scenes.keys()) {
		if (scenes.size <= KEPT) break;
		scenes.delete(old);
	}
}
