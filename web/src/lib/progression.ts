/**
 * The progression API's shapes and copy, shared by /history, profile and home
 * (#222). One fetch, one vocabulary — zone sentences describe the day, never
 * the rider (ADR-0016's tone rule), and every claim is WattRoom-rides-only.
 */
import { api, loadApi } from './api';
import type { Focus } from './workout/library';

export interface Curve {
	best5s: number;
	best1m: number;
	best5m: number;
	best20m: number;
}

/** The two-point pair CP and W′ are fitted from (#3261, $lib/road/cpw). */
export interface CPPair {
	best3m: number;
	best12m: number;
}

/**
 * The curve windows a rider is shown, in order: docs/SPEC.md's four, and the
 * only ones any surface may draw as a best. The server also keeps 3 and 12
 * minutes (#3261), the critical-power model's pair, and those are never shown
 * as a PR or used as a rank currency — which is why they are not here, and
 * why every surface takes its windows from here rather than its own list.
 */
export const SHOWN_WINDOWS = [
	{ key: 'best5s', label: '5 s' },
	{ key: 'best1m', label: '1 min' },
	{ key: 'best5m', label: '5 min' },
	{ key: 'best20m', label: '20 min' },
] as const satisfies readonly { key: keyof Curve; label: string }[];

export interface TrendRide {
	id: string;
	date: string;
	seconds: number;
	kj: number;
	execution: number;
	/** False for a ride whose workout prescribed nothing: not a trend point. */
	executionScored?: boolean;
	ftp: number;
	best20m: number;
	/**
	 * The FTP this ride PRODUCED, absent on every ride that produced none —
	 * which is all of them but a ramp test whose number the rider accepted
	 * (#1572). `ftp` above is the number the ride was SCORED against, so a
	 * ramp's own ride carries the old one.
	 */
	ftpAfter?: number;
}

export interface FormPoint {
	date: string;
	fitness: number;
	fatigue: number;
	form: number;
}

export interface Suggestion {
	intent: string;
	why: string;
}

export interface LoadSummary {
	building: boolean;
	fitness: number;
	fatigue: number;
	formPct: number;
	zone: string;
	series: FormPoint[];
	suggestion?: Suggestion;
}

export interface Progression {
	/** d90 also carries the critical-power model's pair (#3261), never shown. */
	curve: { d30: Curve; d90: Curve & CPPair; all: Curve };
	rides: TrendRide[];
	category: string;
	wkg: number;
	load?: LoadSummary;
}

export const FORM_SENTENCES: Record<string, string> = {
	transition: 'fresh but fading — a ride would land well',
	fresh: 'fresh — a good day to go hard',
	grey: 'steady — holding fitness',
	optimal: 'building nicely',
	high_risk: 'big load — recovery is where the gains land',
};

// SPEC's suggestion → workout-focus mapping. A badge, never a gate.
const INTENT_FOCUSES: Record<string, Focus[]> = {
	recover: ['Recovery'],
	restart: ['Endurance', 'Recovery'],
	// Cadence as far as it is light: lib/workout/suggest.ts.
	endurance: ['Endurance', 'Cadence'],
	intensity: ['Sweet spot', 'Threshold', 'VO₂ max'],
};

export const suggestedFocuses = (s: Suggestion | undefined | null): Focus[] =>
	s ? (INTENT_FOCUSES[s.intent] ?? []) : [];

export const fetchProgression = (fetcher?: typeof fetch) =>
	fetcher
		? loadApi<Progression>(fetcher, '/api/progression')
		: api<Progression>('/api/progression');
