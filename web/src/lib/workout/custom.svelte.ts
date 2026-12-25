import { api } from '#lib/api.ts';
import { flatten } from './engine';
import { byReference } from './road-workout';
import type { Workout } from './types';
import { validateWorkout } from './validate';

/**
 * Rider-authored workouts, on the account since the login gate (ADR-0009):
 * the editor talks to /api/workouts, so a workout built on the desktop
 * exists on the laptop. localStorage remains only as the pre-account
 * shelf, imported once and then cleared.
 *
 * Every read is validated — the server bounds-checks, but the definition is
 * still data crossing a boundary, and one corrupt workout must not cost the
 * rest of the shelf.
 */
const LEGACY_KEY = 'wattroom.workouts.v1';

export interface CustomWorkout {
	id: string;
	workout: Workout;
	/** ms epoch, for ordering newest-first. */
	savedAt: number;
	/** The coach that saved it, e.g. "Claude"; absent for the rider's own. */
	coach?: string;
}

function parseEntry(value: unknown): CustomWorkout | null {
	if (typeof value !== 'object' || value === null) return null;
	const { id, workout, savedAt, coach } = value as Record<string, unknown>;
	if (typeof id !== 'string' || !id) return null;
	const result = validateWorkout(workout);
	if (!result.ok) return null;
	return {
		id,
		workout: result.workout,
		savedAt: typeof savedAt === 'number' ? savedAt : 0,
		...(typeof coach === 'string' && coach ? { coach } : {}),
	};
}

/** How long each block is, in order: what a road's pins were placed for. */
const blockLengths = (workout: Workout): string =>
	flatten(workout)
		.map((block) => block.seconds)
		.join();

/**
 * What goes up: the road by reference, as the server asks (#3051). Its pins
 * say where each block ends, so they stay only while the blocks are as long,
 * in the same order, as in the saved workout they came from. Without them the
 * blocks end by the clock.
 */
function forShelf(workout: Workout, shelf: CustomWorkout[]): Workout {
	const sent = byReference(workout);
	const pins = sent.road?.stepEndM?.join();
	if (!sent.road || !pins) return sent;
	const source = shelf.find((e) => e.workout.road?.stepEndM?.join() === pins);
	if (!source || blockLengths(source.workout) === blockLengths(workout))
		return sent;
	return { ...sent, road: { ...sent.road, stepEndM: undefined } };
}

/** The pre-account localStorage shelf, validated; junk entries dropped. */
function readLegacy(): CustomWorkout[] {
	if (typeof localStorage === 'undefined') return [];
	try {
		const raw = localStorage.getItem(LEGACY_KEY);
		if (!raw) return [];
		const parsed: unknown = JSON.parse(raw);
		if (!Array.isArray(parsed)) return [];
		return parsed.flatMap((entry) => parseEntry(entry) ?? []);
	} catch {
		return [];
	}
}

/** How long a read counts as current; tab-flipping inside it asks nothing. */
const FRESH_MS = 10_000;

export function createCustomStore() {
	let entries = $state<CustomWorkout[]>([]);
	let loaded = $state(false);
	// Why the last read failed, until one succeeds: a shelf that could not
	// be read is not an empty shelf (errors.md), and every surface that draws
	// it used to say "nothing yet" (audit 2026-09-09).
	let error = $state<string | null>(null);
	// Entries the server holds that this client refused to read — a shape
	// from an older version, or written through the API before the server
	// bounded steps (#1393). Counted and said, never silently eaten.
	let dropped = $state(0);
	// docs/SPEC.md's shelf ceiling, as the server reports it (#1414) — never
	// a second copy of the number here. 0 until the first read answers, which
	// reads as "no ceiling known yet" and gates nothing.
	let max = $state(0);

	// The shelf is paged (#1414): the server answers 100 at a time and hands
	// back the cursor for the next page, so a rider whose shelf predates the
	// 200-workout ceiling still sees all of it. Every page or none — a
	// half-read shelf shown as the whole shelf is the silent hiding the
	// paging exists to end.
	//
	// A runaway guard, an order of magnitude above the ceiling: reaching it
	// means a server that keeps saying "more" or a cursor that stopped
	// advancing, never a rider with two thousand workouts.
	const MAX_PAGES = 20;

	// One read at a time: a focus landing while Workouts opens asks once.
	let reading: Promise<void> | null = null;
	let readAt = 0;
	function refresh(): Promise<void> {
		return (reading ??= read().finally(() => {
			reading = null;
			readAt = Date.now();
		}));
	}

	// After a write: a read already under way may predate it, so wait it
	// out and read once more.
	async function reread(): Promise<void> {
		await reading;
		await refresh();
	}

	async function read(): Promise<void> {
		const collected: unknown[] = [];
		let query = '';
		for (let page = 0; page < MAX_PAGES; page++) {
			const res = await api<{
				workouts: unknown[];
				more?: boolean;
				nextBefore?: string;
				nextBeforeId?: string;
				max?: number;
			}>(`/api/workouts${query}`);
			if (!res.ok) {
				error = res.error.message;
				loaded = true;
				return;
			}
			// data can be null on a malformed body — the shelf shows empty, not a crash
			collected.push(...(res.data?.workouts ?? []));
			const { more, nextBefore, nextBeforeId } = res.data ?? {};
			max = res.data?.max ?? max;
			if (!more || !nextBefore || !nextBeforeId) break;
			query = `?before=${encodeURIComponent(nextBefore)}&beforeId=${encodeURIComponent(nextBeforeId)}`;
		}
		entries = collected.flatMap((entry) => parseEntry(entry) ?? []);
		dropped = collected.length - entries.length;
		error = null;
		loaded = true;
	}

	// One-time import: everything that was on this device moves to the
	// account; only what actually landed is removed, so a failed upload
	// retries on the next visit instead of vanishing.
	async function migrate(): Promise<void> {
		const legacy = readLegacy();
		if (legacy.length === 0) return;
		const stranded: CustomWorkout[] = [];
		for (const entry of legacy) {
			const res = await api<{ id: string }>('/api/workouts', {
				method: 'POST',
				json: { workout: entry.workout },
			});
			if (!res.ok) stranded.push(entry);
		}
		try {
			if (stranded.length === 0) localStorage.removeItem(LEGACY_KEY);
			else localStorage.setItem(LEGACY_KEY, JSON.stringify(stranded));
		} catch {
			// storage refusing writes cannot strand data that already uploaded
		}
	}

	void migrate().then(refresh);

	// The shelf is written from outside this app too (#4614): an agent over
	// the MCP, another device. Coming back to the window reads it again, so
	// a workout made elsewhere shows without a restart.
	if (typeof window !== 'undefined')
		window.addEventListener('focus', () => void fresh());

	/** Reads again unless a read answered in the last FRESH_MS. */
	function fresh(): Promise<void> {
		if (reading) return reading;
		if (readAt && Date.now() - readAt < FRESH_MS) return Promise.resolve();
		return refresh();
	}

	return {
		/** False until the first fetch answers — screens hold their skeletons on it. */
		get loaded(): boolean {
			return loaded;
		},
		/** The last read's failure, or null; `retry()` reads again. */
		get error(): string | null {
			return error;
		},
		/** Saved workouts this version could not read, and does not show. */
		get dropped(): number {
			return dropped;
		},
		/** docs/SPEC.md's ceiling, as the server reports it; 0 until loaded. */
		get max(): number {
			return max;
		},
		/**
		 * True when a new save would be refused with a 429. Editing an
		 * existing workout is never refused, so only the surfaces that create
		 * one gate on this.
		 */
		get full(): boolean {
			return max > 0 && entries.length + dropped >= max;
		},
		retry: refresh,
		/** Reads again when the last read is older than a few seconds. */
		fresh,
		get all(): CustomWorkout[] {
			return [...entries].sort((a, b) => b.savedAt - a.savedAt);
		},
		byId(id: string): CustomWorkout | undefined {
			return entries.find((entry) => entry.id === id);
		},
		/** Returns the new id, or an error message the caller shows. */
		async save(
			workout: Workout,
			id?: string,
		): Promise<{ id: string; error: string | null }> {
			const result = validateWorkout(workout);
			if (!result.ok) return { id: id ?? '', error: result.error };
			const res = await api<{ id: string }>(
				id ? `/api/workouts/${id}` : '/api/workouts',
				{
					method: id ? 'PUT' : 'POST',
					json: { workout: forShelf(result.workout, entries) },
				},
			);
			if (!res.ok) return { id: id ?? '', error: res.error.message };
			await reread();
			return { id: res.data.id, error: null };
		},
		/** Returns an error message, or null. */
		async remove(id: string): Promise<string | null> {
			const res = await api(`/api/workouts/${id}`, { method: 'DELETE' });
			if (!res.ok) return res.error.message;
			await reread();
			return null;
		},
	};
}

// One shelf per app, not per surface (#1711): four surfaces each built their
// own store, each re-running the legacy migration — two alive at once
// uploaded the same workouts twice — and each fetching the shelf again.
let shared: ReturnType<typeof createCustomStore> | null = null;
export function customWorkouts(): ReturnType<typeof createCustomStore> {
	return (shared ??= createCustomStore());
}
