/**
 * One clock for every "12m" and "active 2 h ago" on screen: the time, moved
 * on twice a minute. Started by the first read and never stopped.
 * ponytail: one interval for the page's life; stop it when something
 * measures it.
 */
let now = $state(Date.now());
let started = false;

export const minuteClock = {
	get now() {
		if (!started) {
			started = true;
			setInterval(() => (now = Date.now()), 30_000);
		}
		return now;
	},
};
