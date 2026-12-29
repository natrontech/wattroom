import {
	BikeKg,
	MaxRoadCatchUpSeconds,
	PaceDefaultCdA,
} from '#lib/protocol.ts';
import { gradeAt, heightAt } from '#lib/road/at-metre.ts';
import { createPace } from '#lib/road/pace.ts';
import { turnedRound, type Road } from '#lib/road/road.ts';
import { createRideGrade } from '#lib/ride/ride-grade.ts';

/** A second on the road: where the dot is, and what the trainer rides there. */
export interface RoadSecond {
	/** Metres along the road. */
	m: number;
	/** The road's height there. */
	alt: number;
	/** The dot's speed, m/s — the virtual speed "riding on a road" reads (#3056). */
	virtualMps: number;
	/** The road's own grade there, %. */
	roadPct: number;
	/** The grade the trainer rides: felt, a second ahead, slewed (#3025). */
	felt: number;
	/** The dot has reached the end of the way it rides (#3205). */
	atEnd: boolean;
	/** The wall second it stands for, ms epoch (#4831); absent before the first. */
	at?: number;
}

/**
 * A ride on a stored road (#3027, ADR-0062). The dot moves by the rider's
 * watts on the road's own grade — never by the trainer's speed or a gear
 * (ADR-0084) — stepped exactly as the server's replay steps it (ADR-0074),
 * so the metres a ride reports are the metres it keeps.
 */
export function createRoadRide(
	road: Road,
	opts: {
		/** The rider's weight, kg; the bike's is added, as the replay adds it. */
		kg: () => number;
		/** Where on the road the ride starts: a resumed ride's metre. */
		from?: number;
		/**
		 * Down the road from its far end — "Ride back the way you came"
		 * (#3205). `m` stays metres along the stored road, so it counts down.
		 */
		reverse?: boolean;
		/**
		 * The speed it starts at, m/s: a lap keeps the speed the one before
		 * it ended at, as the server's replay does (#3117).
		 */
		mps?: number;
		/** The felt grade's slew, kept from the lap before (#3025). */
		grade?: ReturnType<typeof createRideGrade>;
		/** Felt at 0 % while true, through the slew: a climb repeat's descent (#3193). */
		flat?: () => boolean;
	},
) {
	const ridden = opts.reverse ? turnedRound(road) : road;
	const onStored = (along: number) =>
		opts.reverse ? road.length - along : along;
	const start = Math.min(Math.max(opts.from ?? 0, 0), road.length);
	const from = opts.reverse ? road.length - start : start;
	const pace = createPace(opts.mps ?? 0);
	const grade = opts.grade ?? createRideGrade();
	let lastSecond: number | undefined;
	function place(seconds: number): RoadSecond {
		const along = Math.min(from + pace.distance, ridden.length);
		// The dot stops at the end of its way; what comes next is the
		// rider's pick (#3205).
		const atEnd = along >= ridden.length;
		const moving = atEnd ? 0 : pace.speed;
		const m = onStored(along);
		return {
			m,
			alt: heightAt(road, m),
			virtualMps: moving,
			roadPct: gradeAt(ridden, along),
			felt: opts.flat?.()
				? grade.relax(Math.max(1, seconds))
				: grade.road(ridden, along, moving, Math.max(1, seconds)),
			atEnd,
		};
	}
	return {
		road,
		from: start,
		/** The pace's speed, m/s, which `atEnd` reads as 0: what crossed the line. */
		get mps() {
			return pace.speed;
		},
		/** Where it stands before its first second: where the lap starts. */
		start: (at?: number): RoadSecond => ({ ...place(1), at }),
		/**
		 * One sample at `at` (ms). The dot moves by the wall seconds begun since
		 * the last, as the record counts them, so readings a little off 1 Hz
		 * add up to the time that passed (#4831). Held to
		 * 0–MaxRoadCatchUpSeconds: a tab the browser throttled catches up a
		 * little, and never teleports down the road.
		 */
		second(watts: number, at: number): RoadSecond {
			const second = Math.floor(at / 1000);
			const seconds =
				lastSecond === undefined
					? 1
					: Math.min(MaxRoadCatchUpSeconds, Math.max(0, second - lastSecond));
			lastSecond = second;
			for (let i = 0; i < seconds; i++) {
				const along = from + pace.distance;
				if (along >= ridden.length) break;
				pace.step(
					watts,
					gradeAt(ridden, along),
					opts.kg() + BikeKg,
					PaceDefaultCdA,
					0,
				);
			}
			return { ...place(seconds), at: second * 1000 };
		},
	};
}

/** A sample's place on the road, as the upload and the crash buffer keep it. */
export interface RoadSampleFields {
	m: number;
	alt: number;
	/** The lap (#3598); absent on the first. */
	lap?: number;
	/** On a lap's first sample: it runs down the stored road. */
	reverse?: true;
}

/**
 * One ride along a road, lap by lap (#3205): at its end the rider rides back
 * the way they came or rides it again, and it stays one ride. Every sample
 * says its lap and a lap's first says which way it runs — what the server's
 * replay rides it by (#3598). A lap may start anywhere on the road: "Ride
 * with <name>" starts one at a channel-mate's metre (#3117). A loop has no
 * end (#4261): at the line the next lap starts by itself, at speed.
 *
 * Climb repeats (#3193): at either end the next lap turns back by itself,
 * and every lap down — against `repeats`, the way up — is felt at 0 %.
 */
export function createRoadLaps(
	road: Road,
	opts: { kg: () => number; from?: number; reverse?: boolean; loop?: boolean },
) {
	let reverse = !!opts.reverse;
	let loop = !!opts.loop;
	/** The way up while climb repeats are on (`reverse` of a lap up); null off. */
	let repeats: boolean | null = null;
	let ascents = 0;
	const flat = () => repeats !== null && reverse !== repeats;
	// A lap is numbered when its first sample is recorded, so a lap nothing
	// was recorded on is never numbered past: the server takes laps one after
	// another (#3598). Each second keeps the lap it was ridden in, since a
	// free ride records where its second began, which a loop's line may since
	// have put a lap behind (#4261).
	let riding = 0;
	/** The lap a sample was last recorded in, and its number; -1 before the first. */
	let kept = -1;
	let numbered = 0;
	const ridden = new WeakMap<RoadSecond, { lap: number; reverse: boolean }>();
	const tag = (here: RoadSecond) => {
		ridden.set(here, { lap: riding, reverse });
		return here;
	};
	const grade = createRideGrade();
	let ride = createRoadRide(road, { ...opts, grade, flat });
	let last: RoadSecond | null = null;
	/** The next lap from `from` on the stored road, `way` along it. */
	function next(from: number, way: boolean, carried?: number) {
		reverse = way;
		riding += 1;
		// From the start of its way a lap rides off from standstill; from
		// anywhere else, and anywhere on a loop, it keeps this one's speed, as
		// the replay does (#3117, #4261).
		const atStart = !loop && (way ? from >= road.length : from <= 0);
		const mps = atStart ? 0 : (carried ?? last?.virtualMps ?? 0);
		ride = createRoadRide(road, {
			kg: opts.kg,
			from,
			reverse,
			mps,
			grade,
			flat,
		});
	}
	/** The next lap, from the end this one reached (#3205). */
	function turn(way: 'back' | 'again') {
		const back = way === 'back' ? !reverse : reverse;
		next(back ? road.length : 0, back);
	}
	return {
		road,
		get from() {
			return ride.from;
		},
		/** The number this lap's samples go up with. */
		get lap() {
			return kept < 0 || kept === riding ? numbered : numbered + 1;
		},
		/** This lap runs back down the road, from its far end (#3205). */
		get reverse() {
			return reverse;
		},
		/** A workout changed mid-ride rides on by the clock, lapping a loop (#4257). */
		set loop(on: boolean) {
			loop = on;
		},
		/** Climb repeats' way up (#3193), or null when off. */
		get repeats() {
			return repeats;
		},
		set repeats(up: boolean | null) {
			repeats = loop ? null : up;
		},
		/** The tops a climb repeat turned at (#3193). */
		get ascents() {
			return ascents;
		},
		second(watts: number, at: number): RoadSecond {
			last = tag(ride.second(watts, at));
			if (loop && last.atEnd) {
				next(reverse ? road.length : 0, reverse, ride.mps);
				// The lap's first sample stands on the line (#3117).
				last = tag(ride.start(last.at));
			} else if (repeats !== null && last.atEnd) {
				if (reverse === repeats) ascents += 1;
				const { at: turned } = last;
				turn('back');
				last = tag(ride.start(turned));
			}
			return last;
		},
		/** Where this lap starts, before its first second. */
		start: (at?: number): RoadSecond => tag(ride.start(at)),
		turn,
		/** The next lap from metre `m`, `way` down the stored road or up it (#3117). */
		jump(m: number, way: boolean) {
			next(m, way);
		},
		/** The recorded fields of a sample at `here`, once per recorded second. */
		fields(here: RoadSecond): RoadSampleFields {
			const of = ridden.get(here) ?? { lap: riding, reverse };
			const opens = of.lap !== kept;
			if (opens && kept >= 0) numbered += 1;
			kept = of.lap;
			const out: RoadSampleFields = { m: here.m, alt: here.alt };
			if (numbered > 0) out.lap = numbered;
			if (opens && of.reverse) out.reverse = true;
			return out;
		},
	};
}
