// The ride: every rider is (distance along the route, speed). The world is
// drawn from that pair alone, which is also all a session would ever put
// on the wire per rider — one number more than today's tick.
import { MaxBridgedGap, PaceDefaultCdA } from '#lib/protocol.ts';
import { createPace, type Pace } from '#lib/road/pace.ts';
import { type Route } from '#lib/road/route.ts';
import { at, lastMetre } from '#lib/road/along.ts';
import { damp } from '#lib/motion/damp.ts';
import type { CheerLook } from './cheer';
import type { Loadout } from './loadout';

// What the trainer is told. Zwift's default "trainer difficulty" halves the
// grade so a 12 % ramp does not stall a rider on a direct-drive; descents
// are sent flat because a trainer cannot push the pedals.
// ponytail: the dev world's stand-in for rideGrade() (#3025).
function trainerGrade(routeGrade: number, difficulty = 0.5): number {
	return Math.max(0, routeGrade * difficulty);
}

export type SimRider = {
	id: string;
	name: string;
	mass: number;
	ftp: number;
	you: boolean;
	watts: number;
	d: number; // metres along the route
	v: number; // m/s
	lap: number;
	/** The shared pace model (#3048), stepped once a second. */
	pace: Pace;
	/** Where the last whole second left the rider, and how far into the next. */
	at: number;
	into: number;
	/** How a stand-in rides: its watts on this grade at this time. Only the dev gallery has them. */
	ride?: (r: SimRider, grade: number, t: number) => number;
	/** Metres left of the road's middle as the rider faces, from the bunch's formation (#3098); absent, crew.ts spreads riders abreast. */
	lane?: number;
	/** Riding the road back from its far end (#3205): `d` counts down, and the figure, its lane and the eye turn round (#4261). */
	reverse?: boolean;
	/** 0–1: below 1 the figure is dithered, arriving, leaving or landing somewhere new. */
	alpha?: number;
	/** Joined, but their screen has gone: drawn in greys. */
	faded?: boolean;
	/** The session's coach: wears the chevron. */
	coach?: boolean;
	/** Their live zone as a ring; false where you may not see their numbers (#3086, ADR-0059). */
	ring?: boolean;
	/** Talking in the voice channel now: their name tag shows, with its speaking ring (#3086). */
	speaking?: boolean;
	/** Their level, for their name tag (#3086); absent, the tag shows the name alone. */
	level?: number;
	/** What they wear (#3156); absent, a look seeded from their id. */
	look?: Loadout;
	/** Their trainer has gone quiet past SIGNAL_LOST_MS (#3766): the ring drops its zone and the trail stops, as the panels' numbers read "—". */
	silent?: boolean;
	/** A cheer for them, as it looks this frame (#3116). */
	cheer?: CheerLook | null;
	/** At the roadside, put out by a game (#3114): stopped on the verge, legs still. */
	stopped?: boolean;
};

export type Env = { difficulty: number };

export function advance(
	route: Route,
	riders: SimRider[],
	dt: number,
	t: number,
): void {
	for (const r of riders) {
		// Whole seconds through the pace model, as a session steps it; the
		// frames between them extrapolate at the last second's speed. Six
		// frames of a sixth sum to 0.999…, so a second is whole a hair early.
		for (r.into += dt; r.into > 1 - 1e-9; r.into -= 1) {
			const g = at(route, r.at).grade;
			if (r.ride) r.watts = r.ride(r, g, t);
			const before = r.pace.distance;
			r.pace.step(r.watts, g, r.mass, PaceDefaultCdA, 0);
			r.at += r.pace.distance - before;
			if (!route.loop) r.at = Math.min(r.at, route.length);
		}
		r.v = r.pace.speed;
		r.d = r.at + r.v * r.into;
		if (route.loop && r.d >= route.length * (r.lap + 1)) r.lap++;
		if (!route.loop) r.d = Math.min(r.d, route.length);
	}
}

export function trainerFor(route: Route, r: SimRider, env: Env): number {
	return trainerGrade(at(route, r.d).grade, env.difficulty);
}

/** A rider on the road, `d` metres along it, rolling at 8 m/s. */
export function simRider(o: {
	id: string;
	name: string;
	mass: number;
	ftp: number;
	you: boolean;
	watts: number;
	d: number;
}): SimRider {
	return { ...o, v: 8, lap: 0, pace: createPace(8), at: o.d, into: 0 };
}

/**
 * Where a ride has you on its road: metres from the road's first sample,
 * and metres a second. On a lap back down the road (#3205) `m` counts down
 * and `mps` is still a speed.
 */
export type RideMetre = {
	m: number;
	mps: number;
	reverse?: boolean;
	/** The wall second `m` stands for, ms epoch (#4831); absent, the moment it is heard. */
	at?: number;
};

/** A metre further off than this is a start or a seek: the figure goes there at once. */
export const JUMP_M = 50;
/** The half-life, in seconds, in which the figure settles onto the ride's metre. */
const SETTLE_S = 0.3;
/**
 * How long the figure rolls on with nothing new, in seconds: as long as a
 * silence the ride's record fills (#4831). Longer is a dropout, and it stands.
 */
const ROLL_S = MaxBridgedGap + 1;

/**
 * Your figure on the ride's own metre (#3663). The ride says where you are
 * about once a second; between its seconds the figure rolls on at the ride's
 * speed and eases onto each new metre as it lands, so it stands where the
 * Skyline's dot does and never jumps. A trainer's readings land unevenly
 * (#4831), so a metre counts from the second it stands for, not from when it
 * was heard, and a figure ahead of a rolling ride waits, never backs up. It
 * reads the ride and writes nothing back — rendering never drives the
 * trainer. On a lapped `route` a lap back starts at the road's end, its metre
 * the road's length: that end, never the next lap's start (#4261).
 */
export function followMetre(route?: Route) {
	let last = NaN;
	let since = 0;
	return (
		r: Pick<SimRider, 'd' | 'at' | 'v' | 'reverse'>,
		ride: RideMetre,
		real: number,
	) => {
		const first = Number.isNaN(last);
		if (ride.m !== last) {
			last = ride.m;
			const age = ride.at === undefined ? 0 : (Date.now() - ride.at) / 1000;
			since = age > 0 && age < ROLL_S ? age : 0;
		} else since += real;
		const way = ride.reverse ? -1 : 1;
		const target = ride.m + way * ride.mps * Math.min(since, ROLL_S);
		const off = target - r.d;
		if (first || Math.abs(off) > JUMP_M) r.d = target;
		else if (ride.mps === 0 || off * way > 0) r.d += off * damp(SETTLE_S, real);
		if (ride.reverse && route?.loop) r.d = Math.min(r.d, lastMetre(route));
		r.at = r.d;
		r.v = ride.mps;
		r.reverse = ride.reverse;
	};
}
