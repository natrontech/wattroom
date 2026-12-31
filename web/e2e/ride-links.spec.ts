import { expect, test } from '@playwright/test';
import { signInAs } from './signin';

/**
 * "Carry on from km …" on a road's closing card and "Resume at km …" on a
 * recovered ride are links from /ride to /ride: the road and the metre they
 * name are what the setup opens on.
 */
test('a link from the ride page to another ride opens that ride', async ({
	page,
}) => {
	await signInAs(page, 'Ride Links', '/ride?w=smoke-test');
	await expect(page.getByRole('heading', { name: 'Smoke Test' })).toBeVisible();

	// A link, not a goto: the router's own navigation, which keeps the page.
	await page.evaluate(() => {
		const a = document.createElement('a');
		a.href = '/ride?road=urnsee&from=1000';
		document.body.append(a);
		a.click();
		a.remove();
	});
	await expect(page.getByRole('button', { name: 'From km 1.0' })).toBeVisible({
		timeout: 15_000,
	});
});
