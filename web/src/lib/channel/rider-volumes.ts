interface Named {
	id: string;
	name: string;
}

/**
 * Who gets a fader: everyone else in the call by name, so a row stays put
 * while people talk, then the riders moved earlier who are not in it.
 */
export function inVoice(
	roster: readonly Named[],
	voice: Record<string, unknown>,
	moved: readonly Named[],
	me: string | undefined,
): Named[] {
	const here = roster
		.filter((r) => r.id !== me && voice[r.id])
		.map(({ id, name }) => ({ id, name }))
		.sort((a, b) => a.name.localeCompare(b.name));
	return [
		...here,
		...moved.filter((m) => !here.some((rider) => rider.id === m.id)),
	];
}
