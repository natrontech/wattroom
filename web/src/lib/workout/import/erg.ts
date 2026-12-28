import type { SteadyStep, WorkoutStep } from '../types';
import { LIMITS } from '../validate';
import type { ImportOutcome } from './types';
import { instructionsNote } from './zwo';

/**
 * The `.erg` course file into the docs/SPEC.md workout JSON (#2327), and the
 * `.mrc`, which is the same file in % of FTP.
 *
 * An .erg is a header and a list of `<minutes> <value>` rows: each pair of
 * consecutive rows is one block, and a pair sharing a timestamp is how the
 * format writes a step change rather than a block of no length. The header's
 * `MINUTES WATTS` / `MINUTES PERCENT` line (`MINUTES FTP` to some writers)
 * says which unit the second column is in — the file's own declaration, never
 * guessed from the numbers. A `<minutes> LAP` row between them marks a lap and
 * holds no power; GoldenCheetah writes them.
 *
 * Plain text, so there is no parser to attack; every number is checked finite
 * here and every bound comes from `validateWorkout`, which the editor and the
 * server already share.
 */

/** A `.erg` row: an absolute offset in whole seconds, and the column-two value. */
interface Row {
	at: number;
	value: number;
}

/** The two spellings of a course file; the header's unit wins over either. */
export type CourseFile = '.erg' | '.mrc';

interface Header {
	fields: Map<string, string>;
	/** What column two holds, as the file declared it; undefined when it did not. */
	unit?: 'watts' | 'percent';
}

function parseHeader(lines: string[]): Header {
	const header: Header = { fields: new Map() };
	for (const line of lines) {
		const unit = /^MINUTES\s+(WATTS|PERCENT|FTP)\b/i.exec(line);
		if (unit) {
			header.unit = unit[1].toUpperCase() === 'WATTS' ? 'watts' : 'percent';
			continue;
		}
		const at = line.indexOf('=');
		if (at < 0) continue;
		header.fields.set(
			line.slice(0, at).trim().toUpperCase().replace(/\s+/g, ' '),
			line.slice(at + 1).trim(),
		);
	}
	return header;
}

function parseRows(
	lines: string[],
	unit: Header['unit'],
	kind: CourseFile,
): { rows: Row[]; laps: number } | string {
	const rows: Row[] = [];
	let laps = 0;
	for (const line of lines) {
		if (/^[\d.]+\s*LAP\b/i.test(line)) {
			laps++;
			continue;
		}
		const parts = line.split(/\s+/);
		if (parts.length < 2)
			return `That ${kind} has a course-data line this reader cannot make sense of: “${line.slice(0, 40)}”. Every line holds a time and a value.`;
		const minutes = Number(parts[0]);
		// A percent file may sign each value too; in a watts one it is no number.
		const value = Number(
			unit === 'percent' ? parts[1].replace(/%$/, '') : parts[1],
		);
		if (!Number.isFinite(minutes) || !Number.isFinite(value) || minutes < 0)
			return `That ${kind} has a course-data line this reader cannot make sense of: “${line.slice(0, 40)}”. Every line holds a time and a value.`;
		rows.push({ at: Math.round(minutes * 60), value });
	}
	return { rows, laps };
}

/**
 * Sections are delimited by `[COURSE HEADER]` / `[COURSE DATA]` / `[COURSE
 * TEXT]` (messages shown mid-ride) and their `[END …]` partners. Anything
 * outside a section is ignored, which is what the format's own readers do with
 * trailing junk.
 */
function sections(source: string): {
	header: string[];
	data: string[];
	text: string[];
} {
	const header: string[] = [];
	const data: string[] = [];
	const text: string[] = [];
	let into: string[] | null = null;
	for (const raw of source.split(/\r?\n/)) {
		const line = raw.trim();
		if (/^\[COURSE HEADER\]$/i.test(line)) {
			into = header;
			continue;
		}
		if (/^\[COURSE DATA\]$/i.test(line)) {
			into = data;
			continue;
		}
		if (/^\[COURSE TEXT\]$/i.test(line)) {
			into = text;
			continue;
		}
		if (/^\[END /i.test(line)) {
			into = null;
			continue;
		}
		if (into && line !== '') into.push(line);
	}
	return { header, data, text };
}

/** Three decimals is finer than any trainer resolves, and keeps the JSON readable. */
function fraction(watts: number, ftp: number): number {
	return Math.round((watts / ftp) * 1000) / 1000;
}

/**
 * `riderFtp` converts the file's watts into the fractions a ramp is written
 * in, and is only consulted when the file declares no FTP of its own and
 * actually ramps. A steady block keeps its watts exactly — docs/SPEC.md lets
 * a step carry absolute watts, so nothing is scaled that need not be.
 */
export function parseErg(
	source: string,
	fallbackName: string,
	riderFtp: number | null,
	kind: CourseFile = '.erg',
): ImportOutcome {
	const { header: headerLines, data: dataLines, text } = sections(source);
	if (dataLines.length === 0)
		return {
			ok: false,
			error: `That ${kind} has no [COURSE DATA] section, so there is nothing to ride.`,
		};

	const header = parseHeader(headerLines);
	const unit = header.unit ?? (kind === '.mrc' ? 'percent' : 'watts');
	const course = parseRows(dataLines, unit, kind);
	if (typeof course === 'string') return { ok: false, error: course };
	const { rows, laps } = course;
	if (rows.length < 2)
		return {
			ok: false,
			error: `That ${kind} has a single course-data point. A block needs a start and an end.`,
		};

	const notes: string[] = [];
	if (!header.unit)
		notes.push(
			`The header does not name its units. An ${kind} holds ${unit === 'percent' ? '% of FTP' : 'watts'}, and the blocks were read that way.`,
		);

	const headerFtp = Number(header.fields.get('FTP'));
	const rampFtp =
		Number.isFinite(headerFtp) && headerFtp > 0 ? headerFtp : riderFtp;

	const steps: WorkoutStep[] = [];
	let ramps = 0;
	for (let i = 0; i < rows.length - 1; i++) {
		const seconds = rows[i + 1].at - rows[i].at;
		// Two rows at the same second are how the format writes a step change.
		if (seconds <= 0) continue;
		const from = rows[i].value;
		const to = rows[i + 1].value;
		if (from === to) {
			const block: SteadyStep =
				unit === 'percent'
					? { type: 'steady', seconds, target: from / 100 }
					: { type: 'steady', seconds, watts: from };
			// Some writers put a row every minute or second through one block.
			const last = steps.at(-1);
			if (
				last?.type === 'steady' &&
				last.watts === block.watts &&
				last.target === block.target &&
				last.seconds + seconds <= LIMITS.maxSeconds
			)
				last.seconds += seconds;
			else steps.push(block);
			continue;
		}
		ramps++;
		if (unit === 'percent') {
			steps.push({ type: 'ramp', seconds, from: from / 100, to: to / 100 });
			continue;
		}
		if (!rampFtp || rampFtp <= 0)
			return {
				ok: false,
				error:
					'That file ramps between two wattages, and WattRoom ramps in % of FTP. The file states no FTP and neither does your profile — set your FTP in Settings, or add an `FTP = <watts>` line to the file’s header.',
			};
		steps.push({
			type: 'ramp',
			seconds,
			from: fraction(from, rampFtp),
			to: fraction(to, rampFtp),
		});
	}

	if (steps.length === 0)
		return {
			ok: false,
			error: `Every block in that ${kind} is zero seconds long.`,
		};

	if (ramps > 0 && unit === 'watts' && rampFtp) {
		notes.push(
			Number.isFinite(headerFtp) && headerFtp > 0
				? `The file's ramps are written in watts and WattRoom ramps in % of FTP, so they were converted at the ${headerFtp} W FTP the file states.`
				: `The file's ramps are written in watts and WattRoom ramps in % of FTP, so they were converted at your ${rampFtp} W FTP. Change your FTP later and those ramps move with it; the steady blocks hold their watts.`,
		);
	}
	if (laps > 0)
		notes.push(
			`${laps === 1 ? 'One lap marker was' : `${laps} lap markers were`} left out — a WattRoom workout has no laps to mark.`,
		);
	if (text.length > 0) notes.push(instructionsNote(text.length));
	if (header.fields.get('DESCRIPTION'))
		notes.push(
			'The file’s description was left out — a WattRoom workout has a name and its steps, nothing else.',
		);

	// FILE NAME holds the name of a file, extension and all.
	const stated = header.fields.get('FILE NAME')?.replace(/\.(erg|mrc)$/i, '');
	const named = (stated || fallbackName).trim();
	if (named.length > LIMITS.nameLength)
		notes.push(
			`The name was longer than ${LIMITS.nameLength} characters and was cut to fit.`,
		);

	return {
		ok: true,
		imported: {
			workout: {
				name: (named || fallbackName).slice(0, LIMITS.nameLength),
				steps,
			},
			notes,
		},
	};
}
