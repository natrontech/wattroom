import { expect, test, voicePath } from './crew';

/**
 * A new plate on the km stone is celebrated once on each screen, and a screen
 * new to the crew stays quiet (docs/spec/lounge.md). It used to go off on
 * every visit once a crew had ridden its first 1'000 km.
 */
test('the lounge celebrates a new km plate once, not on every visit', async ({
	riders,
	channels,
}) => {
	test.skip(
		!!process.env.PLAYWRIGHT_BASE_URL,
		'the ?as= dev provider only exists on a dev server',
	);

	const page = await riders('Lounge Plate Rider');
	let metres = 1_200_000;
	await page.route('**/api/crews/*/room', async (route) => {
		const response = await route.fetch();
		const room = await response.json();
		await route.fulfill({ response, json: { ...room, boardMetres: metres } });
	});
	const toast = page.getByText('A new plate on the km stone');
	/** Read once: toHaveCount(0) would wait until the toast left by itself. */
	const quiet = async (why: string) => expect(await toast.count(), why).toBe(0);

	/** Opens the lounge, and waits until it has read its km stone. */
	const visit = async (path: string) => {
		const read = page.waitForResponse('**/api/crews/*/room');
		await page.goto(path);
		await (await read).finished();
		// Long enough for the answer to draw: a toast stays far longer.
		await page.waitForTimeout(1_000);
	};

	const opened = await channels.open(page, `Plate ${Date.now() % 100000}`);
	await visit(voicePath(opened));
	await quiet('celebrated plates that were already there');

	metres = 2_100_000;
	await visit(voicePath(opened));
	await expect(toast, 'a new plate went by without a word').toBeVisible();

	await visit(voicePath(opened));
	await quiet('celebrated the same plate again');
});
