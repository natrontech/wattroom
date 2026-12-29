import { api } from '#lib/api.ts';
import type { LiveCrew } from '#lib/crews-live.ts';
import type { Arrival } from '#lib/messages/announce.ts';
import { sessionPath } from '#lib/channel/address.ts';
import { rideName } from '#lib/road/profile.ts';
import { people } from '#lib/people.svelte.ts';
import { titleWithStatus } from '#lib/status-line/title.ts';

/** Every session running in the rider's crews, by id. */
export function runningSessions(crews: LiveCrew[]): Set<string> {
	const ids = new Set<string>();
	for (const crew of crews)
		for (const session of crew.sessions ?? []) ids.add(session.id);
	return ids;
}

export interface Where {
	/** The path the rider is on. */
	here: string;
	/** The voice channel the live connection holds, if any. */
	connected?: string;
	/** Who is reading — their own line is never news. */
	me?: string;
	/** The window is in front (ADR-0042's "looking"). */
	looking: boolean;
}

/**
 * What a crew read has to say (#2457): a session that was not running on the
 * last read, and a text channel with unread whose last line is someone
 * else's. The room list used to say both for rooms (#1910, #568); what a
 * room held is its crew's channels now, so the crew read says them — and a
 * click lands on the session or the channel.
 *
 * On the page of a call the session's coach is in, the Lounge's own line says
 * it, with its cue (SessionCallout), so this one steps aside for it.
 */
export function crewArrivals(
	crews: LiveCrew[],
	seen: ReadonlySet<string>,
	where: Where,
): Arrival[] {
	const out: Arrival[] = [];
	for (const crew of crews) {
		const call = crew.channels.find(
			(c) =>
				c.id === where.connected &&
				where.here.startsWith(`/crew/${crew.id}/v/${c.id}`),
		);
		for (const session of crew.sessions ?? []) {
			if (seen.has(session.id)) continue;
			const href = sessionPath(crew.id, session.id);
			// A session the reader started is not news to them (#2550): Start
			// now on the Schedule opens it before their page gets there.
			const inIt =
				session.coach === where.me ||
				where.here.startsWith(href) ||
				call?.occupants?.some((o) => o.id === session.coach);
			if (inIt) continue;
			out.push({
				kind: 'session',
				tag: `session:${session.id}`,
				// It starts once, so every tab claims the same moment.
				at: 1,
				title: crew.name,
				body: session.workout
					? `${rideName(session.workout)} is starting — saddle up`
					: 'The session is starting — saddle up',
				href,
				reading: false,
			});
		}
		for (const channel of crew.channels) {
			const last = channel.last;
			if (channel.kind !== 'text' || !channel.unread || !last) continue;
			if (last.fromId === where.me) continue;
			const href = `/crew/${crew.id}/c/${channel.id}`;
			out.push({
				kind: 'chat',
				tag: `chat-c:${channel.id}`,
				at: last.at,
				// Their status emoji after the name, as a DM's does (#2758).
				title: `${titleWithStatus(last.from, people.face(last.fromId)?.statusLine)} · ${channel.name}`,
				body: last.text || (last.hasImage ? 'sent an image' : ''),
				href,
				reading: where.looking && where.here === href,
				// ADR-0042's answer: the channel's own chat, the request its
				// page sends. A string back is the refusal, said out loud.
				reply: {
					placeholder: `Reply in ${channel.name}`,
					send: async (text) => {
						const res = await api(`/api/channels/${channel.id}/chat`, {
							method: 'POST',
							json: { text },
						});
						return res.ok ? null : res.error.message;
					},
				},
			});
		}
	}
	return out;
}
