/**
 * Who sees a rider's live numbers, said once (#2824). Since sessions left the
 * voice channels (docs/SESSIONS.md) a call shows that someone rides, never
 * their numbers: those reach a session's screens alone. The door,
 * Your data and the privacy policy each promised the older, narrower rule, and
 * each drifted on its own; one sentence keeps them saying the same thing.
 *
 * Heart rate travels with the watts until the rider stops sharing it on the
 * riding screen (ADR-0008, #2804).
 */
export const liveNumbersLine =
	'A free ride’s numbers stay on your screen. In a session, the crew members who have it open see your live watts and cadence, and your heart rate until you stop sharing it.';

/**
 * What happens to a route a rider imports (ADR-0063, #3057), said once: the
 * importer says it at the moment of saving, and the privacy page says the
 * same thing in its list.
 */
export const routePrivacyLine =
	'A route’s map is sealed and only you can open it. If your rides upload to Strava, the map goes with them, without its first and last km, until you turn that off in your profile. A crew you ride it with sees its road — heights and turns, never where it is or its two ends — and a file from Strava rides with you alone. Deleting the route, or your account, erases it.';

/**
 * Where a route's name travels (#3055), beside the box that renames it: the
 * importer and the route's own page say it the same way. The quoted name is
 * one unbreakable unit, so a narrow column never splits a number from its unit.
 */
export const routeNameLine = (generated: string) =>
	`Only you see this name. Your crews, friends, calendars, emails and Strava see “${generated.replaceAll(' ', ' ')}”.`;
