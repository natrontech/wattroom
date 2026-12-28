import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MenuItem } from '#lib/context-menu.svelte.ts';
import { friends, type Friend } from '#lib/friends/friends.svelte.ts';
import { personMenu } from '#lib/person-menu.ts';
import { mixer } from '#lib/sound/mixer.svelte.ts';

// The surface says who is in voice (#874); the fader writes through the voice
// channel's av when there is one.
const connection = vi.hoisted(() => ({
	current: null as null | {
		av: {
			voice: Record<string, 'live' | 'muted'>;
			setRiderGain: (id: string, gain: number, name?: string) => void;
		};
		live?: {
			tick?: {
				roster?: { id: string; name?: string; inSession?: boolean }[];
			};
			poke?: (id: string) => void;
			bottle?: (id: string) => void;
			cheer?: (emoji: string, to?: string) => void;
		};
	},
	get call() {
		return this.current;
	},
}));
vi.mock('#lib/channel/connection.svelte.ts', () => ({
	channelConnection: connection,
}));

const poked = vi.hoisted(() => [] as string[][]);
vi.mock('#lib/poke.ts', () => ({
	pokeFriend: (id: string, name: string) => poked.push([id, name]),
	threadOf: (id: string) => `/messages/dm/${id}`,
}));

const hidden = vi.hoisted(() => ({
	ids: new Set<string>(),
	calls: [] as string[][],
}));
vi.mock('#lib/hidden-riders.svelte.ts', () => ({
	hiddenRiders: {
		has: (id: string) => hidden.ids.has(id),
		hide: (id: string, name: string) => hidden.calls.push(['hide', id, name]),
		show: (id: string, name: string) => hidden.calls.push(['show', id, name]),
	},
}));

const opened = vi.hoisted(() => ({ id: null as string | null }));
vi.mock('#lib/channel/connection-info.svelte.ts', () => ({
	connectionInfo: {
		open: (id: string) => {
			opened.id = id;
		},
	},
}));

/** The entries you select; a fader is dragged and has no `onSelect`. */
const items = (entries: ReturnType<typeof personMenu>): MenuItem[] =>
	entries.filter(
		(entry): entry is MenuItem =>
			entry !== 'separator' && entry.kind !== 'slider',
	);

/** What the menu reads top to bottom; a separator reads as an em dash. */
const labels = (entries: ReturnType<typeof personMenu>): string[] =>
	entries.map((entry) => (entry === 'separator' ? '—' : entry.label));

const faders = (entries: ReturnType<typeof personMenu>) =>
	entries.filter((entry) => entry !== 'separator' && entry.kind === 'slider');

describe('personMenu (#486)', () => {
	it('leads with what a click on the object already does', () => {
		expect(labels(personMenu('u1', () => {}))).toEqual([
			'Rider page',
			'Message',
			'Add friend',
			'Hide this rider',
		]);
		expect(labels(personMenu('u1', () => {}, { conversation: true }))).toEqual([
			'Open the conversation',
			'Rider page',
			'Add friend',
			'Hide this rider',
		]);
	});

	it('goes where the row already links', () => {
		const go = vi.fn();
		for (const item of items(personMenu('u1', go)).slice(0, 2)) item.onSelect();
		expect(go.mock.calls).toEqual([['/u/u1'], ['/messages/dm/u1']]);
	});

	it('offers no conversation and no friendship with yourself', () => {
		const [, message, friend] = items(
			personMenu('me', () => {}, { you: true }),
		);
		expect([message.disabled, friend.disabled]).toEqual([true, true]);
		const [, theirs, theirFriend] = items(personMenu('them', () => {}));
		expect(theirs.disabled).toBeFalsy();
		expect(theirFriend.disabled).toBeFalsy();
	});

	// A poke goes where it can land (#2721): a friend's from anywhere, as a
	// DM line, with words from the thread's own box; anyone else's only
	// across the voice channel you share; nobody's, no entry at all.
	it('offers a friend a poke, with or without words', () => {
		poked.length = 0;
		const go = vi.fn();
		const entries = items(personMenu('u1', go, { friendship: 'accepted' }));
		expect(entries.map((item) => item.label)).toEqual([
			'Rider page',
			'Message',
			'Poke',
			'Poke with a message…',
			'Hide this rider',
		]);
		entries[2].onSelect();
		entries[3].onSelect();
		expect(poked).toEqual([['u1', 'them']]);
		expect(go).toHaveBeenCalledWith('/messages/dm/u1?poke');
	});

	it('offers anyone else a poke only across the channel you share', () => {
		const poke = vi.fn();
		connection.current = {
			av: { voice: {}, setRiderGain: () => {} },
			live: { tick: { roster: [{ id: 'u1' }] }, poke },
		};
		try {
			const entries = items(personMenu('u1', () => {}));
			expect(entries.map((item) => item.label)).toContain('Poke');
			expect(entries.map((item) => item.label)).not.toContain(
				'Poke with a message…',
			);
			entries.find((item) => item.label === 'Poke')!.onSelect();
			expect(poke).toHaveBeenCalledWith('u1');
			expect(labels(personMenu('u2', () => {}))).not.toContain('Poke');
			expect(labels(personMenu('u1', () => {}, { you: true }))).not.toContain(
				'Poke',
			);
		} finally {
			connection.current = null;
		}
	});

	// A bottle lands only on a rider riding the session (#3022): the hub
	// refuses anyone else, so the menu never offers what would be refused.
	it('offers a bottle to a rider in the session, beside the poke', () => {
		const bottle = vi.fn();
		connection.current = {
			av: { voice: {}, setRiderGain: () => {} },
			live: {
				tick: {
					roster: [{ id: 'u1', inSession: true }, { id: 'u2' }],
				},
				poke: () => {},
				bottle,
			},
		};
		try {
			const entries = items(personMenu('u1', () => {}));
			const labelled = entries.map((item) => item.label);
			expect(labelled.indexOf('Hand up a bottle')).toBe(
				labelled.indexOf('Poke') + 1,
			);
			entries.find((item) => item.label === 'Hand up a bottle')!.onSelect();
			expect(bottle).toHaveBeenCalledWith('u1');
			expect(labels(personMenu('u2', () => {}))).not.toContain(
				'Hand up a bottle',
			);
			expect(labels(personMenu('u1', () => {}, { you: true }))).not.toContain(
				'Hand up a bottle',
			);
		} finally {
			connection.current = null;
		}
	});

	// A cheer for one rider (#3116) is drawn over their head in the world, so
	// only a rider on the session's road is offered one, by name.
	it('offers a cheer for a rider in the session, after the bottle', () => {
		const cheer = vi.fn();
		connection.current = {
			av: { voice: {}, setRiderGain: () => {} },
			live: {
				tick: {
					roster: [{ id: 'u1', name: 'Mia', inSession: true }, { id: 'u2' }],
				},
				poke: () => {},
				bottle: () => {},
				cheer,
			},
		};
		try {
			const entries = items(personMenu('u1', () => {}));
			const labelled = entries.map((item) => item.label);
			expect(labelled.indexOf('Cheer Mia')).toBe(
				labelled.indexOf('Hand up a bottle') + 1,
			);
			entries.find((item) => item.label === 'Cheer Mia')!.onSelect();
			expect(cheer).toHaveBeenCalledWith('thumbs-up', 'u1');
			expect(
				labels(personMenu('u2', () => {})).some((l) => l.startsWith('Cheer')),
			).toBe(false);
		} finally {
			connection.current = null;
		}
	});

	// One person, one menu: the tile used to append the ban itself, so the
	// roster row beside it offered no way to stop the same griefer (#951).
	it('ends on the ban, after a separator, and never on yourself', () => {
		const banned = vi.fn();
		const entries = personMenu('u1', () => {}, { ban: banned });
		expect(labels(entries)).toEqual([
			'Rider page',
			'Message',
			'Add friend',
			'Hide this rider',
			'—',
			'Ban from the crew',
		]);
		expect(entries.at(-1)).toMatchObject({ danger: true });
		items(entries).at(-1)!.onSelect();
		expect(banned).toHaveBeenCalledOnce();
		expect(
			labels(personMenu('me', () => {}, { you: true, ban: banned })),
		).not.toContain('Ban from the crew');
	});

	// Anyone but you can be hidden (#3202), and someone hidden shown again —
	// by name, for the toast that says so.
	it('hides a rider, or shows a hidden one again, and never you', () => {
		hidden.calls.length = 0;
		items(personMenu('u1', () => {}))
			.at(-1)!
			.onSelect();
		hidden.ids.add('u2');
		const again = items(personMenu('u2', () => {})).at(-1)!;
		expect(again.label).toBe('Show this rider again');
		again.onSelect();
		hidden.ids.clear();
		expect(hidden.calls).toEqual([
			['hide', 'u1', 'They'],
			['show', 'u2', 'They'],
		]);
		expect(labels(personMenu('me', () => {}, { you: true }))).not.toContain(
			'Hide this rider',
		);
	});

	// The menu never asks who is already a friend — the server's own refusal
	// is the answer, and it is a sentence worth showing (#532).
	it('asks the server to be friends, by id', async () => {
		const fetchMock = vi
			.fn()
			.mockResolvedValue(new Response('{}', { status: 200 }));
		vi.stubGlobal('fetch', fetchMock);
		const [, , friend] = items(personMenu('u2', () => {}));
		friend.onSelect();
		await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
		const [path, init] = fetchMock.mock.calls[0];
		expect(path).toBe('/api/friends');
		expect(init.method).toBe('POST');
		expect(JSON.parse(init.body)).toEqual({ userId: 'u2' });
		vi.unstubAllGlobals();
	});
});

// A rider's volume travels with the rider instead of living on the two rows
// that used to render a speaker (#874).
describe('personMenu volume', () => {
	const setRiderGain = vi.fn();

	it('offers no fader for someone not in voice, and none on yourself', () => {
		expect(faders(personMenu('u1', () => {}))).toEqual([]);
		expect(
			faders(personMenu('me', () => {}, { you: true, volume: { name: 'me' } })),
		).toEqual([]);
	});

	it('sets the level itself when there is no voice connection', () => {
		connection.current = null;
		const [fader] = faders(
			personMenu('u3', () => {}, { volume: { name: 'Ruben' } }),
		);
		if (fader?.kind !== 'slider')
			throw new Error('no fader for a rider in voice');
		fader.onInput(50);
		expect(mixer.riderGain('u3')).toBe(0.5);
		mixer.setRiderGain('u3', 1);
	});

	it('reads the rider back at their stored level and writes through av', () => {
		connection.current = { av: { voice: { u1: 'live' }, setRiderGain } };
		mixer.setRiderGain('u1', 1.4, 'Ada');
		const entries = personMenu('u1', () => {}, { volume: { name: 'Ada' } });
		const [fader] = faders(entries);
		if (fader?.kind !== 'slider')
			throw new Error('no fader for a rider in voice');
		expect([fader.value, fader.format(fader.value), fader.max]).toEqual([
			140,
			'140%',
			200,
		]);
		// Before the friendship, after the voice channel's own verbs.
		expect(labels(entries)).toEqual([
			'Rider page',
			'Message',
			'Volume, yours only',
			'Add friend',
			'Hide this rider',
		]);
		fader.onInput(80);
		expect(setRiderGain).toHaveBeenCalledWith('u1', 0.8, 'Ada');
		mixer.setRiderGain('u1', 1);
	});
});

// Their connection, as numbers (#2131). The entry is on `personMenu` so that
// every surface drawing a person offers it, which makes "only where the voice
// channel can answer" the menu's job rather than each caller's.
describe('personMenu connection (#2131)', () => {
	beforeEach(() => {
		connection.current = null;
		opened.id = null;
	});

	it('is absent off a voice channel, where nothing could fill the panel', () => {
		expect(labels(personMenu('u1', () => {}))).not.toContain('Connection');
	});

	it('is absent for someone who is not in the voice channel you are in', () => {
		connection.current = {
			av: { voice: {}, setRiderGain: () => {} },
			live: { tick: { roster: [{ id: 'someone-else' }] } },
		};
		expect(labels(personMenu('u1', () => {}))).not.toContain('Connection');
	});

	it('is offered for a rider on the roster, and opens their panel', () => {
		connection.current = {
			av: { voice: {}, setRiderGain: () => {} },
			live: { tick: { roster: [{ id: 'u1' }] } },
		};
		const entries = personMenu('u1', () => {});
		expect(labels(entries)).toContain('Connection');
		items(entries)
			.find((item) => item.label === 'Connection')
			?.onSelect();
		expect(opened.id).toBe('u1');
	});

	// The one entry that is NOT disabled on your own row: everything else on
	// this menu is about another person, and your address is about you.
	it('is offered on your own row, and is not disabled there', () => {
		connection.current = {
			av: { voice: {}, setRiderGain: () => {} },
			live: { tick: { roster: [{ id: 'me' }] } },
		};
		const mine = items(personMenu('me', () => {}, { you: true })).find(
			(item) => item.label === 'Connection',
		);
		expect(mine).toBeDefined();
		expect(mine?.disabled).toBeFalsy();
	});

	// A voice channel joined but not yet ticking has no roster to ask, and
	// reading through it must not throw the whole menu away.
	it('survives a voice channel that has no tick yet', () => {
		connection.current = { av: { voice: {}, setRiderGain: () => {} } };
		expect(() => personMenu('u1', () => {})).not.toThrow();
		expect(labels(personMenu('u1', () => {}))).not.toContain('Connection');
	});

	// DMs are friends-only, so the sidebar's head is a friend or an ex-friend
	// (#1814) — it offered "Add friend" to both, and the server refuses it for
	// the first. A surface that knows the standing says so (#2169).
	it('leaves out "Add friend" for someone already connected', () => {
		expect(
			labels(personMenu('u1', () => {}, { friendship: 'accepted' })),
		).not.toContain('Add friend');
		expect(
			labels(personMenu('u1', () => {}, { friendship: 'pending_out' })),
		).not.toContain('Add friend');
		expect(
			labels(personMenu('u1', () => {}, { friendship: 'pending_in' })),
		).not.toContain('Add friend');
		// Nobody the friends list names: the ask belongs there.
		expect(labels(personMenu('u1', () => {}))).toContain('Add friend');
	});

	it('knows a friend from the friends list where the surface says nothing', () => {
		const list = vi
			.spyOn(friends, 'list', 'get')
			.mockReturnValue([
				{ id: 'u1', name: 'Kit', status: 'accepted' } as Friend,
				{ id: 'u2', name: 'Noa', status: 'pending_out' } as Friend,
			]);
		expect(labels(personMenu('u1', () => {}))).not.toContain('Add friend');
		expect(labels(personMenu('u2', () => {}))).not.toContain('Add friend');
		expect(labels(personMenu('u3', () => {}))).toContain('Add friend');
		list.mockRestore();
	});

	// The fader sits before the friendship, and still sits last when there is
	// no friendship entry to sit before.
	it('keeps the volume fader in the list when Add friend is gone', () => {
		const withFriend = labels(
			personMenu('u1', () => {}, { volume: { name: 'Ruben' } }),
		);
		expect(withFriend.slice(-2)).toEqual(['Add friend', 'Hide this rider']);
		expect(withFriend).toContain('Volume, yours only');
		const without = labels(
			personMenu('u1', () => {}, {
				volume: { name: 'Ruben' },
				friendship: 'accepted',
			}),
		);
		expect(without).toContain('Volume, yours only');
		expect(without).not.toContain('Add friend');
	});
});
