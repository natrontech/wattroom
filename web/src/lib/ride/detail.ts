import type { RidePlace, RideRoad } from './list';
/**
 * One past ride, opened (#503). The Rides list is summaries; this is the
 * single blob read ADR-0016 keeps the samples for — the shape the server
 * sends, and the two calls the detail page and the list row share.
 */
import { api, type ApiResult } from '#lib/api.ts';
import type { Curve } from '#lib/progression.ts';
import type { RideFeel } from './feel';
import type { RideSample } from './stats';

export interface RideMedal {
	/** docs/SPEC.md kind — names come from $lib/medals, never retyped. */
	kind: string;
	/** The crew it was won in. */
	crewName: string;
	awardedAt: string;
}

/** A saved ride's per-second sample; hr and cadence only where it had them. */
export interface RideTraceSample extends RideSample {
	hr?: number;
	cadence?: number;
	/** On a road (#3639): metres along it and the height there — 0 left out. */
	m?: number;
	alt?: number;
	/** The workout second it was ridden at; 0, or no clock, left out. */
	clock?: number;
}

/** One block the ride was asked for, in watts (stats.Block); 0 to 0 asks for none. */
export interface RideBlock {
	/** The workout second it starts at, and how many it lasts. */
	s: number;
	n: number;
	f: number;
	t: number;
}

export interface RideDetail {
	id: string;
	workoutName: string;
	/** The name the rider gave the ride (#4209); absent where they gave none. */
	title?: string;
	/** The workout's own name where its road named the ride (#3055). */
	workoutOwnName?: string;
	startedAt: string;
	seconds: number;
	avgWatts: number;
	normWatts: number;
	kj: number;
	execution: number;
	/** #1143: false when the workout prescribed nothing to score. */
	executionScored?: boolean;
	/** Ridden in a session, whatever became of its crew (#2630). */
	inSession?: boolean;
	/** Whether the rider may still enter `crew` — named, not linked, if not. */
	crewMember?: boolean;
	ftp: number;
	xp: number;
	/** Per-ride opt-in (ADR-0024): shown and flipped on the page (#1691). */
	sharedWithFriends: boolean;
	/** The ride's own power curve (SPEC), absent when none was stored. */
	curve?: Curve;
	/** Where it was ridden (#2443); absent for a solo ride. */
	crew?: RidePlace;
	channel?: RidePlace;
	medals: RideMedal[];
	/** Empty when the stored blob could not be read — the numbers still hold. */
	samples: RideTraceSample[];
	/** The workout's blocks; absent on a ride without one, and on older rides. */
	blocks?: RideBlock[];
	/** A road ride's metres, the server's replay (#3053); absent off a road. */
	distanceM?: number;
	/** How it was ridden, ADR-0062's word (#3687); absent on older rides. */
	rideMode?: 'free' | 'workout' | 'bunch' | 'race' | 'game';
	/** The rider's own road it rode (#3874): its title and its way back. */
	road?: RideRoad;
	/** Where the ride was sent, if anywhere — absent when nobody tried (#799). */
	export?: RideExport;
	/**
	 * What the rider said about the ride (#2328) — both halves null until
	 * they do. This is the only read that carries them: ADR-0055 keeps the
	 * note off every surface but the owner's own and the account export.
	 */
	feel: RideFeel;
}

/** One destination's delivery, as the server durably remembers it. */
export interface RideExport {
	destination: string;
	state: 'pending' | 'delivered' | 'failed';
	/** The remote's own id, once it has one. */
	remoteId?: number;
	/** The last failure, while it is still failing. */
	error?: string;
	/**
	 * When the ride outgrew this delivery (#2281) — absent unless it did. A
	 * late reconnect can grow a ride after its session closed (#1536), and a
	 * delivery that already succeeded is never re-sent, so the remote keeps
	 * the shorter version from this moment on.
	 */
	staleSince?: string;
}

export function fetchRide(id: string): Promise<ApiResult<RideDetail>> {
	return api<RideDetail>(`/api/rides/${encodeURIComponent(id)}`);
}

/** Irreversible: the samples live nowhere else. Confirmed before it is called. */
export function deleteRide(id: string): Promise<ApiResult<void>> {
	return api<void>(`/api/rides/${encodeURIComponent(id)}`, {
		method: 'DELETE',
	});
}
