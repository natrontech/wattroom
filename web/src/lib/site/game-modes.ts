/**
 * The seven games as the public pages tell them. Every number is
 * docs/SPEC.md's "Game mode parameters" — tune there, then here, never
 * only here. The races are game modes too, listed below them.
 */
export type GameMode = {
	slug: string;
	name: string;
	/** The one line a card has room for. */
	line: string;
	/** How it plays, for /game-modes: what the line does not say. */
	rules: string;
};

export const GAME_MODE_LIST: readonly GameMode[] = [
	{
		slug: 'sprint-roulette',
		name: 'Sprint Roulette',
		line: 'A klaxon, three seconds, then everything you have.',
		rules:
			'Five sprints of 10–15 seconds, 3–8 minutes apart. The trainer lets go of ERG, and the best five seconds in W/kg win.',
	},
	{
		slug: 'points-race',
		name: 'Points Race',
		line: 'Intervals with sprints hidden in them. Every one scores.',
		rules:
			'Two-minute intervals with four sprints among them, for 5, 3, 2 and 1 points. The best-ridden interval earns three more, and each one you stay in the zone earns one.',
	},
	{
		slug: 'watt-golf',
		name: 'Watt Golf',
		line: 'Hit the number with the meter turned off.',
		rules:
			'Nine holes of “this many watts for 10 seconds, starting in 20”. The meter goes dark before you get there, and every watt you miss by is a stroke. Lowest round wins.',
	},
	{
		slug: 'backyard-ramp',
		name: 'Backyard Ramp',
		line: 'Three-minute rounds that keep getting harder. Last one pedalling wins.',
		rules:
			'It starts at 80 % of FTP and adds 5 % a round. Ten seconds below the band and you are out: you spin on at 50 % and cheer.',
	},
	{
		slug: 'collective-ramp',
		name: 'Collective Ramp',
		line: 'Backyard rules on the crew’s average. Nobody gets dropped alone.',
		rules:
			'The line starts at 75 % of FTP and rises 4 % a round. A strong rider can carry a tired one. The score is the rounds you survive together.',
	},
	{
		slug: 'floor-is-lava',
		name: 'Floor is Lava',
		line: 'A zone is called. Stay in it.',
		rules:
			'A new power zone every two minutes. More than five seconds outside it burns one of your three lives.',
	},
	{
		slug: 'team-relay',
		name: 'Team Relay',
		line: 'One rider on the front, everyone else recovering.',
		rules:
			'110 % of FTP on the front, 55 % behind, rotating every 60–90 seconds or on the call. The front work adds up to the crew’s distance.',
	},
];

/**
 * The three races (#3177): game modes on a road, on W/kg, placed per
 * Category. Every number is docs/spec/races.md's — tune there, then here.
 */
export const RACE_LIST: readonly GameMode[] = [
	{
		slug: 'race',
		name: 'Race',
		line: 'First over the line wins.',
		rules:
			'The whole road. Sit on a wheel to save your legs, attack on the climb, win your Category.',
	},
	{
		slug: 'last-light',
		name: 'Last Light',
		line: 'Farthest when the clock runs out.',
		rules:
			'10, 20 or 30 minutes. In the last one the fog closes in from 3 km to 150 m.',
	},
	{
		slug: 'wheelrace',
		name: 'Wheelrace',
		line: 'Head starts, so the whole field meets at the line.',
		rules:
			'A par of 15 to 45 minutes. The lower your race FTP, the bigger your head start. The line closes at par plus 15 %.',
	},
];
