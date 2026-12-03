import { expect, test, voicePath } from './crew';
import { pressInBar } from './bar';

/**
 * The ride sheet (#4616): in a call, every way into a ride asks with whom
 * first, and a row acts on tap. Here a rider in their crew's voice channel
 * presses the NowBar's Ride, and Start a session opens the session picker
 * with Each on their own at its top; then a workout's Ride, still in the
 * call, opens the sheet with that workout chosen, and Alone goes straight to
 * the ride card.
 */
test('in a call, Ride asks with whom, and each answer acts on tap', async ({
	riders,
	channels,
}) => {
	test.skip(
		!!process.env.PLAYWRIGHT_BASE_URL,
		'the ?as= dev provider only exists on a dev server',
	);
	const page = await riders('Ride Sheet Rider');
	await channels.open(page, `Ride Sheet ${Date.now() % 100000}`);

	await page.getByRole('button', { name: 'Ride', exact: true }).click();
	const sheet = page.getByRole('dialog', { name: 'Ride' });
	await expect(sheet.getByRole('button', { name: /^Alone/ })).toBeVisible();

	// Nobody rides here yet: the channel is started, not joined.
	await sheet.getByRole('button', { name: /^Start a session/ }).click();
	await expect(sheet).toBeHidden();
	await expect(
		page.getByRole('heading', { name: 'Start a session' }),
	).toBeVisible();
	await expect(
		page.getByRole('button', { name: /^Each on their own/ }),
	).toBeVisible();
	await page.keyboard.press('Escape');

	// A workout's Ride, still in the call: the sheet, with it chosen. Alone
	// asks nothing more and goes on to the ride card on that workout.
	// In-app, so the call stays: a reload would leave it. The sidebar is
	// the crew's here; your own row at its foot is the way to You.
	await page.getByTitle(/your own Home/).click();
	await page
		.getByRole('link', { name: 'Workouts', exact: true })
		.first()
		.click();
	await expect(page).toHaveURL(/\/workouts$/);
	const card = page.getByRole('listitem').filter({ hasText: 'Recovery Spin' });
	await card.getByRole('link', { name: 'Ride', exact: true }).first().click();
	await expect(sheet).toBeVisible();
	await sheet.getByRole('button', { name: /^Alone/ }).click();
	await expect(page).toHaveURL(/\/ride\?w=/);
	await expect(
		page.getByRole('heading', { name: 'Recovery Spin' }),
	).toBeVisible();
});

// In Each on their own the crew's Everest line sits under the numbers, and
// where they wrap it reached the setup card and took its clicks.
test('Each on their own: the setup card takes its clicks under the Everest line', async ({
	riders,
	channels,
}) => {
	test.skip(
		!!process.env.PLAYWRIGHT_BASE_URL,
		'the ?as= dev provider only exists on a dev server',
	);
	const page = await riders('Ride Sheet Together');
	const opened = await channels.open(
		page,
		`Ride Sheet Together ${Date.now() % 100000}`,
	);
	await page.goto(`${voicePath(opened)}/training`);
	await pressInBar(page, 'Start a session');
	await page.getByRole('button', { name: /^Each on their own/ }).click();
	// The voice channel's road carries into the session, and with it the line.
	await expect(page.getByTestId('everest-together')).toBeVisible({
		timeout: 15_000,
	});
	await page.setViewportSize({ width: 1024, height: 768 });
	const simulated = page.getByRole('button', { name: 'Ride simulated' });
	await simulated.click({ timeout: 10_000 });
	await expect(simulated, 'Ride simulated never took the click').toHaveCount(0);
});
