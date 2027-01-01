import Armchair from '@lucide/svelte/icons/armchair';
import Beer from '@lucide/svelte/icons/beer';
import Bike from '@lucide/svelte/icons/bike';
import Coffee from '@lucide/svelte/icons/coffee';
import Flame from '@lucide/svelte/icons/flame';
import Headphones from '@lucide/svelte/icons/headphones';
import Moon from '@lucide/svelte/icons/moon';
import Music from '@lucide/svelte/icons/music';
import Skull from '@lucide/svelte/icons/skull';
import Sofa from '@lucide/svelte/icons/sofa';
import Sunrise from '@lucide/svelte/icons/sunrise';
import Users from '@lucide/svelte/icons/users';
import Zap from '@lucide/svelte/icons/zap';
import type { Icon } from '#lib/icons.ts';

/**
 * The achievement catalogue (#467) — the client's copy of
 * server/internal/gamify/catalogue.go. The server's catalogue_test.go holds
 * the two to the same keys, icons and XP, in the same order; the server
 * decides who earned what, this file only knows how to draw it. Every
 * number is docs/SPEC.md's.
 */
export interface AchievementMeta {
	key: string;
	name: string;
	how: string;
	icon: Icon;
	xp: number;
	/** What a progress count is in, when it is not simply a count. */
	unit?: string;
}

export const ACHIEVEMENTS: AchievementMeta[] = [
	{
		key: 'sunrise-club',
		name: 'Sunrise Club',
		how: '5 rides started before 07:00',
		icon: Sunrise,
		xp: 100,
	},
	{
		key: 'night-shift',
		name: 'Night Shift',
		how: '5 rides ended after 23:00',
		icon: Moon,
		xp: 100,
	},
	{
		key: '200-rides',
		name: '200 Rides',
		how: 'Ride 200 times',
		icon: Bike,
		xp: 500,
	},
	{
		key: 'sufferfest-survivor',
		name: 'Sufferfest Survivor',
		how: '45 minutes at FTP or above in one ride',
		icon: Skull,
		xp: 500,
	},
	{
		key: 'hot-end',
		name: 'Hot End',
		how: '3 minutes in Z6 in one ride',
		icon: Flame,
		xp: 250,
	},
	{
		key: 'espresso-ride',
		name: 'Espresso Ride',
		how: 'Under 25 minutes, 80 % of it above sweet spot',
		icon: Coffee,
		xp: 250,
	},
	{
		key: 'warm-seat',
		name: 'Warm Seat',
		how: '1 hour in voice in a lounge',
		icon: Armchair,
		xp: 100,
		unit: 'min',
	},
	{
		key: 'lounge-lizard',
		name: 'Lounge Lizard',
		how: '10 hours in voice in a lounge',
		icon: Headphones,
		xp: 250,
		unit: 'min',
	},
	{
		key: 'stammgast',
		name: 'Stammgast',
		how: '50 hours in voice in a lounge',
		icon: Beer,
		xp: 500,
		unit: 'min',
	},
	{
		key: 'part-of-the-furniture',
		name: 'Part of the Furniture',
		how: '200 hours in voice in a lounge',
		icon: Sofa,
		xp: 500,
		unit: 'min',
	},
	{
		key: 'dj',
		name: 'DJ',
		how: '50 tracks you queued, played to the end',
		icon: Music,
		xp: 250,
	},
	{
		key: 'crew-chief',
		name: 'Crew Chief',
		how: 'Coach 20 sessions of 3 or more',
		icon: Users,
		xp: 500,
	},
	{
		key: 'sprint-snob',
		name: 'Sprint Snob',
		how: 'Win 10 sprints on w/kg',
		icon: Zap,
		xp: 250,
	},
];
