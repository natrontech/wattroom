/**
 * The rider's own plan (#4615): workouts on days, and the training plan those
 * days may belong to, seen by them alone and mailed to nobody. The crew
 * schedule is the plan a crew sees;
 * this is the one Home reads to offer today's ride. An agent writes it over
 * MCP too, so it reads again when the window comes back, as the shelf does.
 */
import { account } from '#lib/account.svelte.ts';
import { api } from '#lib/api.ts';

export type PlannedRide = {
	id: string;
	/** The rider's own date, YYYY-MM-DD. */
	day: string;
	/** On the rider's shelf, or `libraryId`: one of WattRoom's own. */
	workoutId?: string;
	libraryId?: string;
	workoutName: string;
	/** The workout's length; absent where a road decides it. */
	minutes?: number;
	/** The coach that planned it, e.g. "Claude"; absent for the rider's own. */
	coach?: string;
	/** The training plan it belongs to. */
	trainingId?: string;
};

/** What goes on a day: a shelf workout, or a library one as it is named now. */
export type PlanWhat =
	| { workoutId: string }
	| { libraryId: string; name: string; minutes: number; trainingId?: string };

/** The training plan a rider follows, or followed last. */
export type Following = {
	id: string;
	/** One of `trainingPlans`. */
	plan: string;
	startDay: string;
	endDay: string;
	/** Their FTP the day they started. */
	ftp: number;
};

/** A planned ride's own workout again, for an undo. */
export const planWhat = (ride: PlannedRide): PlanWhat =>
	ride.libraryId
		? {
				libraryId: ride.libraryId,
				name: ride.workoutName,
				minutes: ride.minutes ?? 1,
				trainingId: ride.trainingId,
			}
		: { workoutId: ride.workoutId ?? '' };

/** Whether the server still takes a ride on `day`: from its own yesterday on, in UTC. */
export const canPutBack = (day: string, now = Date.now()): boolean =>
	day >= new Date(now - 86_400_000).toISOString().slice(0, 10);

/** The week Home and Workouts show, today first. */
export const PLAN_DAYS = 7;
/** How far ahead a ride is planned (docs/spec/workouts.md "Your plan"). */
export const PLAN_AHEAD_DAYS = 92;

/** A date as the rider's own calendar names it, YYYY-MM-DD. */
export function localDay(at: Date): string {
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}

/** Today and the days after it, as local dates. */
export function weekFrom(today: Date, days = PLAN_DAYS): string[] {
	return Array.from({ length: days }, (_, i) =>
		localDay(
			new Date(today.getFullYear(), today.getMonth(), today.getDate() + i),
		),
	);
}

/** A local date as the moment it starts. */
export function dayStart(day: string): Date {
	const [y, m, d] = day.split('-').map(Number);
	return new Date(y, m - 1, d);
}

/** "Today", "Tomorrow", else the weekday and date, "Thu 19", and past a week the month too. */
export function dayLabel(day: string, today: Date): string {
	const week = weekFrom(today);
	if (day === week[0]) return 'Today';
	if (day === week[1]) return 'Tomorrow';
	const at = dayStart(day);
	return week.includes(day)
		? `${at.toLocaleDateString(undefined, { weekday: 'short' })} ${at.getDate()}`
		: at.toLocaleDateString(undefined, {
				weekday: 'short',
				day: 'numeric',
				month: 'short',
			});
}

/** The Monday of `at`'s week. */
export const mondayOf = (at: Date): Date =>
	new Date(
		at.getFullYear(),
		at.getMonth(),
		at.getDate() - ((at.getDay() + 6) % 7),
	);

function createPlanStore() {
	// From this week's Monday to as far ahead as a ride is planned.
	let rides = $state<PlannedRide[]>([]);
	let following = $state<Following | null>(null);
	let loaded = $state(false);
	let error = $state<string | null>(null);
	// Whose plan those above are. A sign-out reloads nothing, and a
	// passkey or the desktop shell signs the next rider in without a reload
	// either: they saw the last rider's week until their own read answered.
	let owner = $state<string | undefined>(undefined);
	let reading: { owner: string | undefined; done: Promise<void> } | null = null;
	let readAt = 0;
	const mine = () => owner === account.me?.id;

	async function read(asker: string | undefined): Promise<void> {
		const now = new Date();
		const res = await api<{ plans: PlannedRide[]; training?: Following }>(
			`/api/plan?from=${localDay(mondayOf(now))}&to=${weekFrom(now, PLAN_AHEAD_DAYS + 1).at(-1)}`,
		);
		// Signed out, or someone else signed in, while it was asked.
		if (asker !== account.me?.id) return;
		if (asker !== owner) {
			rides = [];
			following = null;
		}
		owner = asker;
		loaded = true;
		if (!res.ok) {
			error = res.error.message;
			return;
		}
		rides = res.data?.plans ?? [];
		following = res.data?.training ?? null;
		error = null;
	}

	/** One change to the plan, then the plan again. An error message, or null. */
	async function change(
		path: string,
		method: 'POST' | 'PUT' | 'DELETE',
		json?: unknown,
	): Promise<string | null> {
		const res = await api(path, { method, json });
		if (!res.ok) return res.error.message;
		await reading?.done;
		await refresh();
		return null;
	}

	function refresh(): Promise<void> {
		const asker = account.me?.id;
		if (reading && reading.owner === asker) return reading.done;
		const done = read(asker).finally(() => {
			if (reading?.done === done) reading = null;
			readAt = Date.now();
		});
		reading = { owner: asker, done };
		return done;
	}

	/** Reads unless a read of this rider's plan answered in the last 10 s. */
	function fresh(): Promise<void> {
		if (mine() && !reading && readAt && Date.now() - readAt < 10_000)
			return Promise.resolve();
		return refresh();
	}

	if (typeof window !== 'undefined')
		window.addEventListener('focus', () => void fresh());

	return {
		/** Today's and the six days' after it. */
		get rides(): PlannedRide[] {
			if (!mine()) return [];
			const week = weekFrom(new Date());
			return rides.filter((r) => r.day >= week[0] && r.day <= week.at(-1)!);
		},
		/** Every ride from this week's Monday on. */
		get all(): PlannedRide[] {
			return mine() ? rides : [];
		},
		get following(): Following | null {
			return mine() ? following : null;
		},
		get loaded(): boolean {
			return mine() && loaded;
		},
		get error(): string | null {
			return mine() ? error : null;
		},
		fresh,
		retry: refresh,
		on(day: string): PlannedRide[] {
			return mine() ? rides.filter((r) => r.day === day) : [];
		},
		// Each answers an error message, or null.
		plan: (what: PlanWhat, day: string) =>
			change('/api/plan', 'POST', { ...what, day }),
		move: (id: string, day: string) =>
			change(`/api/plan/${encodeURIComponent(id)}`, 'PUT', { day }),
		async remove(id: string): Promise<string | null> {
			const res = await api(`/api/plan/${encodeURIComponent(id)}`, {
				method: 'DELETE',
			});
			if (!res.ok) return res.error.message;
			rides = rides.filter((r) => r.id !== id);
			return null;
		},
		/** Another workout in a planned ride's place, on its day and in its plan. */
		async swap(ride: PlannedRide, what: PlanWhat): Promise<string | null> {
			const placed = await this.plan(
				'libraryId' in what ? { ...what, trainingId: ride.trainingId } : what,
				ride.day,
			);
			return placed ?? this.remove(ride.id);
		},
		/** Starts a training plan laid out by `layOut`. */
		follow: (laid: unknown) => change('/api/plan/training', 'POST', laid),
		stop: (id: string) =>
			change(
				`/api/plan/training/${encodeURIComponent(id)}?from=${localDay(new Date())}`,
				'DELETE',
			),
	};
}

let shared: ReturnType<typeof createPlanStore> | null = null;
/** One plan per app, read on first use. */
export function myPlan(): ReturnType<typeof createPlanStore> {
	if (!shared) {
		shared = createPlanStore();
		void shared.retry();
	}
	return shared;
}
