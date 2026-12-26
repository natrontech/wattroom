import { expect, test, type Page } from '@playwright/test';
import { signInAs } from './signin';

/**
 * The shell scrolls its page column, not the window, so Kit's own reset and
 * restore never reached it: a page opened halfway down, and Back lost the
 * rider's place.
 */
test.skip(
	!!process.env.PLAYWRIGHT_BASE_URL,
	'the ?as= dev provider only exists on a dev server',
);

const top = (page: Page) =>
	page.getByTestId('page-body').evaluate((el) => Math.round(el.scrollTop));
const scrollTo = (page: Page, y: number) =>
	page.getByTestId('page-body').evaluate((el, to) => (el.scrollTop = to), y);

/** What's new, as long as this and drawn only once its file came. */
async function longChangelog(page: Page, delay: () => number) {
	const text = Array.from(
		{ length: 60 },
		(_, i) => `## [2026.01.${60 - i}] - 2026-01-01\n\n### Fixed\n\n- A line\n`,
	).join('\n');
	await page.route('**/changelog.md', async (route) => {
		await new Promise((resolve) => setTimeout(resolve, delay()));
		await route.fulfill({
			body: `# Changelog\n\n${text}`,
			contentType: 'text/markdown',
		});
	});
}

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() =>
		localStorage.setItem(
			'wattroom.mixer.v1',
			JSON.stringify({ music: 0, cues: 0, board: 0, share: 0 }),
		),
	);
});

test('a new page opens at its top, and Back and Forward return to the place', async ({
	page,
}) => {
	await longChangelog(page, () => 0);
	await signInAs(page, 'Page Scroll Rider', '/whats-new');
	await expect(page.getByText('2026.01.1', { exact: true })).toBeAttached();
	await scrollTo(page, 900);

	await page.locator('a[href="/workouts"]').first().click();
	await expect(page).toHaveURL(/\/workouts$/);
	await expect.poll(() => top(page)).toBe(0);
	await scrollTo(page, 400);

	// The same page with another query stays where it is.
	await page.evaluate(() => {
		const link = document.createElement('a');
		link.href = '/workouts?q=x';
		document.getElementById('page-body')!.append(link);
		link.click();
		link.remove();
	});
	await expect(page).toHaveURL(/\/workouts\?q=x$/);
	expect(await top(page)).toBe(400);

	await page.goBack();
	await page.goBack();
	await expect(page).toHaveURL(/\/whats-new$/);
	await expect.poll(() => top(page)).toBe(900);
	await page.goForward();
	await expect(page).toHaveURL(/\/workouts$/);
	await expect.poll(() => top(page)).toBe(400);
});

test('a reload returns to the place once late content is there, unless the rider scrolled', async ({
	page,
}) => {
	let delay = 0;
	await longChangelog(page, () => delay);
	await signInAs(page, 'Page Scroll Rider', '/whats-new');
	const last = page.getByText('2026.01.1', { exact: true });
	await expect(last).toBeAttached();
	await scrollTo(page, 900);

	delay = 800;
	await page.reload();
	await expect(page.getByRole('heading', { name: "What's new" })).toBeVisible();
	await expect(last).toBeAttached();
	await expect.poll(() => top(page)).toBe(900);

	await page.reload();
	await expect(page.getByRole('heading', { name: "What's new" })).toBeVisible();
	await page.getByTestId('page-body').hover();
	await page.mouse.wheel(0, 10);
	await expect(last).toBeAttached();
	await page.waitForTimeout(300);
	expect(await top(page)).toBeLessThan(100);
});

test('Page Down, End and Home move a page just opened', async ({ page }) => {
	await signInAs(page, 'Page Scroll Rider', '/home');
	await page.locator('a[href="/workouts"]').first().click();
	await expect(page).toHaveURL(/\/workouts$/);
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

	await page.keyboard.press('PageDown');
	await expect.poll(() => top(page)).toBeGreaterThan(300);
	await page.keyboard.press('End');
	const end = await page
		.getByTestId('page-body')
		.evaluate((el) => el.scrollHeight - el.clientHeight);
	await expect.poll(() => top(page)).toBeGreaterThanOrEqual(end - 1);
	await page.keyboard.press('Home');
	await expect.poll(() => top(page)).toBe(0);
});

test('Page Down reaches the controller table on Devices, then stays to light its row', async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 600 });
	await signInAs(page, 'Page Scroll Rider', '/settings/equipment');
	const easier = page
		.getByTestId('controller-pad')
		.getByRole('row', { name: /^Easier/ });
	await expect(easier).toBeAttached();
	await expect(easier).not.toBeInViewport();

	await page.keyboard.press('PageDown');
	await expect.poll(() => top(page)).toBeGreaterThan(300);

	await easier.evaluate((row) => row.scrollIntoView({ block: 'center' }));
	const before = await top(page);
	await page.keyboard.down('PageDown');
	await page.keyboard.down('PageDown');
	await page.keyboard.up('PageDown');
	await expect(page.getByText('PageDown runs Easier.')).toBeVisible();
	expect(await top(page)).toBe(before);
});
