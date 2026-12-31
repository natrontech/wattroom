import { expect, type Page } from '@playwright/test';

/**
 * Presses one of the ride's controls in the now bar. The bar's row never
 * scrolls (#4567): a control it has no room for sits under More, so at the
 * suite's 1280 px a voice channel's ride keeps Start a session there.
 *
 * The row is measured again as its controls arrive, so one can go under More
 * between the look and the press (#4850): each try is short and looks afresh.
 */
export async function pressInBar(page: Page, name: string): Promise<void> {
	const row = page.getByTestId('ride-controls');
	const button = row.getByRole('button', { name, exact: true });
	const more = row.getByRole('button', { name: 'More ride controls' });
	const item = page.getByRole('menuitem', { name, exact: true });
	const soon = { timeout: 3000 };
	await expect(async () => {
		if (await button.isVisible()) return button.click(soon);
		// More pressed twice closes its menu.
		if (!(await item.isVisible())) await more.click(soon);
		await item.click(soon);
	}, `could not press "${name}" in the now bar`).toPass({ timeout: 30_000 });
}
