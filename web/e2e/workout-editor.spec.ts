import { devices, expect, test } from '@playwright/test';
import { signInAs } from './signin';

/** On a phone a tapped step opens its fields under its row, and a delete can be undone. */
test.skip(
	!!process.env.PLAYWRIGHT_BASE_URL,
	'the ?as= dev provider only exists on a dev server',
);
const { viewport, hasTouch } = devices['iPhone 13'];
test.use({ viewport, hasTouch });

test('a phone edits the step it taps, and undoes only the delete it offers', async ({
	page,
}) => {
	await page.addInitScript(() =>
		localStorage.setItem(
			'wattroom.mixer.v1',
			JSON.stringify({ music: 0, cues: 0, board: 0, share: 0 }),
		),
	);
	await signInAs(page, 'Editor Rider', '/workouts/edit?from=cadence-pyramid');
	const rows = page.locator('main li[draggable] > button');
	const duration = page.getByLabel('Duration', { exact: true });
	await expect(rows).toHaveCount(11);

	await rows.nth(2).tap();
	await expect(rows.nth(2)).toBeInViewport({ ratio: 1 });
	await expect(duration).toBeInViewport({ ratio: 1 });

	// The verb stays under the finger while its step moves.
	const up = page.getByRole('button', { name: 'Move up', exact: true });
	const before = (await up.boundingBox())!.y;
	await duration.fill('7:30');
	// click() leaves the focus in the field, as a tap on iOS does.
	await up.evaluate((button: HTMLElement) => button.click());
	await expect(rows.nth(1)).toContainText('7:30');
	expect(Math.abs((await up.boundingBox())!.y - before)).toBeLessThan(2);

	const remove = page.getByRole('button', { name: 'Delete', exact: true });
	const undo = page
		.getByRole('region', { name: 'notifications' })
		.getByRole('button', { name: 'Undo' });
	await remove.tap();
	await expect(rows).toHaveCount(10);
	await undo.tap();
	await expect(rows).toHaveCount(11);
	await expect(rows.nth(1)).toContainText('7:30');
	await expect(undo).toHaveCount(0);

	// After another edit the toast would undo that one, so it is gone.
	await remove.tap();
	await expect(undo).toBeVisible();
	await duration.fill('3:00');
	await duration.blur();
	await expect(undo).toHaveCount(0);
	await expect(rows).toHaveCount(10);
});
