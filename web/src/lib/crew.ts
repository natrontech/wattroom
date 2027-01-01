import { api, loadApi, type ApiResult } from '#lib/api.ts';
import { people } from '#lib/people.svelte.ts';
import { liveNumbersLine } from '#lib/privacy-copy.ts';
import type { SessionRecap, StatusLine } from '#lib/protocol.ts';
import type {
	BoardRow,
	CrewRef,
	RiderPrefs,
	Together,
} from '#lib/crew-types.ts';

/**
 * The crew's own surface (ADR-0038): identity, its people with their crew
 * roles, and — for the owner and admins — its bans. Nothing live: a crew
 * carries no voice, deck, session or metrics, so there is nothing else to
 * fetch.
 */
export type CrewRole = 'owner' | 'admin' | 'member';

export interface CrewPerson {
	id: string;
	displayName: string;
	avatarUrl?: string;
	role: CrewRole | 'banned';
	/** Joined the crew — or, on the ban list, banned on. */
	since: string;
	/** Medals the crew's sessions awarded them — on the Members read only (#2442). */
	medals?: number;
	/** Their status line (ADR-0060); null for none and on the ban list. */
	statusLine?: StatusLine | null;
	/** Lifetime XP, the level on their face; absent on the ban list. */
	totalXp?: number;
	/** WattRoom open on any screen now (docs/spec/crew.md); never on the ban list. */
	online?: boolean;
	/** When they last had it open, unix ms in five-minute steps; absent if never seen since. */
	lastActive?: number;
}

/**
 * Teach the face cache a crew's people (#807), their status lines with them
 * (ADR-0060): every surface that draws a crewmate's face or status reads
 * `people`, and a crew page is where those people arrive.
 */
export function learnCrewFaces(list: readonly CrewPerson[] | undefined): void {
	people.learn(
		(list ?? []).map((p) => ({
			...p,
			name: p.displayName,
			statusLine: p.statusLine ?? null,
		})),
	);
}

export interface Crew {
	id: string;
	name: string;
	icon?: string;
	/** The crew's logo (#1237), when one is set. */
	imageUrl?: string;
	/** The invite (#1236): the crew's code, shared as `/c/{code}`. */
	code?: string;
	/** What YOU are to it. */
	role: CrewRole;
	/** A person has named it (#1151); false while it carries the owner's name. */
	named?: boolean;
	ownerId: string;
	/**
	 * How many are in the crew — the door's number. `people` is the part of
	 * them you may see (#1135), shorter for a plain member.
	 */
	members?: number;
	people: CrewPerson[];
	/** Owner and admins only — a ban list is a moderation surface. */
	banned?: CrewPerson[];
	/** Owner and admins only: in the public directory (ADR-0039 amended). */
	listed?: boolean;
	/** The crew keeps a weekly board (ADR-0036 as amended by ADR-0058). */
	boardEnabled?: boolean;
	/** The crew's calendar feed token (#2441): every member's, for sharing. */
	icsToken?: string;
}

export function fetchCrew(
	id: string,
	fetcher: typeof fetch = fetch,
): Promise<ApiResult<Crew>> {
	return loadApi<Crew>(fetcher, `/api/crews/${id}`);
}

/**
 * Crew Settings' one write, owner or admin: the name the day-one screen
 * exists for (#1151) rides every call, and each other field is left as it is
 * when absent.
 */
export function updateCrew(
	id: string,
	patch: {
		name: string;
		icon?: string;
		boardEnabled?: boolean;
		listed?: boolean;
	},
): Promise<ApiResult<CrewRef>> {
	return api<CrewRef>(`/api/crews/${id}`, { method: 'PATCH', json: patch });
}

/**
 * admin | member | banned. `member` clears an admin grant or lifts the
 * crew's ban (#1150).
 */
export function setCrewRole(
	id: string,
	userId: string,
	role: 'admin' | 'member' | 'banned',
): Promise<ApiResult<void>> {
	return api<void>(`/api/crews/${id}/role`, {
		method: 'POST',
		json: { userId, role },
	});
}

/**
 * The deliberate hand-over (#1208): owner only, to someone in the crew. You
 * stay on as an admin; they become the one person nobody can demote.
 */
export function transferCrew(
	id: string,
	userId: string,
): Promise<ApiResult<CrewRef>> {
	return api<CrewRef>(`/api/crews/${id}/transfer`, {
		method: 'POST',
		json: { userId },
	});
}

/** What a share link shows before the join (#1236): the crew's name and mark,
 *  and nothing a stranger holding the code has no business learning — the
 *  headcount included (#1399). */
export interface CrewDoor {
	name: string;
	icon?: string;
	imageUrl?: string;
	/** Set only for someone already in the crew: the way in is the page. */
	inCrew?: boolean;
	id?: string;
	/** A member's to know, and only then (#1399): the roster shows it anyway. */
	members?: number;
	/** The crew removed you: no Join, the code will not get you back. */
	banned?: boolean;
	/** A signed-in stranger holding the code: the invite is theirs to keep,
	 *  and `rememberCrewDoor` is what keeps it (#2144, #2248). */
	invited?: boolean;
	/** The crew keeps a weekly board (ADR-0036 as amended by ADR-0058). */
	boardEnabled?: boolean;
}

/**
 * What the crew's door says before the join (#2456). ADR-0036 wants a board
 * "turned on ... visibly", before anyone is inside: joining is the moment
 * that publishes a rider's week to the crew, and a ride is private by
 * default. The copy lives here, not in the markup, because it is a privacy
 * disclosure an ADR requires — the reasoning the room's door gave, before
 * this replaced it.
 *
 * No door-time choice (ux.md, the 95% rule): the opt-out is the crew's
 * `on_board` switch on the other side, so the line names it.
 */
export function crewDoorDisclosure(door: { boardEnabled?: boolean }): {
	board?: string;
	privacy: string;
} {
	return door.boardEnabled
		? {
				board:
					"This crew keeps a weekly board: your kJ and time are ranked beside everyone else's in your category, and it starts fresh every Monday. You can take yourself off it once you are in.",
				privacy: liveNumbersLine,
			}
		: // "Shows nobody your numbers" is true only of a crew with no board.
			{ privacy: `Joining shows nobody your numbers. ${liveNumbersLine}` };
}

export function crewDoor(
	code: string,
	fetcher: typeof fetch = fetch,
): Promise<ApiResult<CrewDoor>> {
	return loadApi<CrewDoor>(
		fetcher,
		`/api/crew-doors/${encodeURIComponent(code)}`,
	);
}

/** Keep this door's invite on the account (#2144), so a sign-up that finishes
 *  in another tab still lands on the crew. Its own call because the door's
 *  read must not write: a GET carries no Origin check, so any page could have
 *  set a rider's pending invite by linking them at it (#2248). */
export function rememberCrewDoor(code: string): Promise<ApiResult<void>> {
	return api<void>(`/api/crew-doors/${encodeURIComponent(code)}/remember`, {
		method: 'POST',
	});
}

/** The one way in (ADR-0038 amended, #1236): the crew, by its code. */
export function joinCrew(code: string): Promise<ApiResult<CrewRef>> {
	return api<CrewRef>('/api/crews/join', { method: 'POST', json: { code } });
}

/**
 * A crew of your own (#2480): you own it, and it opens with a text and a voice
 * channel. Refused past docs/SPEC.md's founding cap.
 */
export function foundCrew(name: string): Promise<ApiResult<CrewRef>> {
	return api<CrewRef>('/api/crews', { method: 'POST', json: { name } });
}

/** A new invite (#1930): the old code and every link carrying it stop working. */
export function rotateCrewCode(
	id: string,
): Promise<ApiResult<{ code: string }>> {
	return api<{ code: string }>(`/api/crews/${id}/code`, { method: 'POST' });
}

/**
 * Out of the crew and every private channel it named you into, in one move
 * (#1228, #1236).
 */
export function leaveCrew(id: string): Promise<ApiResult<void>> {
	return api<void>(`/api/crews/${id}/leave`, { method: 'POST' });
}

/**
 * The crew's door (#1236): the one page that joins, because it is where the
 * board is disclosed first (ADR-0036 as amended by ADR-0058, #2810).
 */
export function crewDoorPath(code: string): string {
	return `/c/${encodeURIComponent(code)}`;
}

/** The share link a code becomes. */
export function inviteLink(code: string): string {
	return `${location.origin}${crewDoorPath(code)}`;
}

/** The code in what a rider puts in the code box: the invite link, or the code. */
export function typedCode(text: string): string {
	const linked = /\/c\/([A-Z0-9]+)/i.exec(text)?.[1];
	return linked ?? text.replace(/[\s-]/g, '');
}

/** The crew's picture (#1237): owner and admins; the same reader as a pasted image. */
export function setCrewImage(
	id: string,
	image: Blob,
): Promise<ApiResult<{ imageUrl: string }>> {
	return api<{ imageUrl: string }>(`/api/crews/${id}/image`, {
		method: 'POST',
		body: image,
		headers: { 'content-type': image.type },
	});
}

export function clearCrewImage(id: string): Promise<ApiResult<void>> {
	return api<void>(`/api/crews/${id}/image`, { method: 'DELETE' });
}

/**
 * What the crew shows about its members (#2442, ADR-0036 as amended by
 * ADR-0058): the roster with medals, the bans for its owner and admins, your
 * own switches, the crew streak, its sessions against its own last month, and
 * the weekly board while the crew keeps one.
 */
export interface CrewMembers {
	members: CrewPerson[];
	banned?: CrewPerson[];
	me: RiderPrefs;
	/** UTC weeks with a session in any voice channel; pays nothing. */
	streakWeeks: number;
	together?: Together;
	boardEnabled: boolean;
	board?: BoardRow[];
}

export function fetchCrewMembers(
	id: string,
	fetcher: typeof fetch = fetch,
): Promise<ApiResult<CrewMembers>> {
	return loadApi<CrewMembers>(fetcher, `/api/crews/${id}/members`);
}

/** Sessions of the last 90 days in channels you may enter (docs/SPEC.md). */
export function fetchCrewRecaps(
	id: string,
	fetcher: typeof fetch = fetch,
): Promise<ApiResult<{ recaps: SessionRecap[] }>> {
	return loadApi<{ recaps: SessionRecap[] }>(
		fetcher,
		`/api/crews/${id}/recaps`,
	);
}
