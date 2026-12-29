import { describe, expect, it, vi } from 'vitest';
import type { MenuItem } from '#lib/context-menu.svelte.ts';

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('#lib/account.svelte.ts', () => ({
	account: { me: { homeCrewId: 'main' } },
}));
vi.mock('#lib/presence.svelte.ts', () => ({ presence: { crews: [{}, {}] } }));
vi.mock('#lib/crew-flows.ts', () => ({ MAIN_CREW_LABEL: 'Main' }));

const { crewMenu } = await import('./crew-menu');

const items = (c: Parameters<typeof crewMenu>[0]) =>
	crewMenu(c).filter((e): e is MenuItem => e !== 'separator');
const crew = { id: 'c1', name: 'Pain Cave', code: 'ABC123' };

describe('crewMenu', () => {
	it('gives a member the way out, and no settings', () => {
		const labels = items({ ...crew, role: 'member' }).map((e) => e.label);
		expect(labels).not.toContain('Settings');
		expect(labels).toContain('Main');
		expect(items({ ...crew, role: 'member' }).at(-1)).toMatchObject({
			label: 'Leave the crew',
			disabled: false,
		});
	});

	it('offers no main crew where this one is it', () => {
		const labels = items({ ...crew, id: 'main' }).map((e) => e.label);
		expect(labels).not.toContain('Main');
	});

	it('tells the owner how to get out instead (#2837)', () => {
		const leave = (members: number) =>
			items({ ...crew, role: 'owner', members }).at(-1);
		expect(leave(3)).toMatchObject({
			disabled: true,
			hint: 'hand the crew on first',
		});
		expect(leave(1)?.hint).toBe('delete its channels instead');
	});
});
