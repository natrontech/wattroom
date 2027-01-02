import type { Browser, BrowserContext, Page } from '@playwright/test';
import { expect, test, voicePath } from './crew';
import { signInAs } from './signin';

/**
 * A rider's phone is the remote of their ride wherever it started
 * (WATTROOM.md, #4425): the desk rides alone, the same rider's phone finds
 * the ride on the rider lane, and its Pause and Resume reach the riding
 * screen and come back as the phone's own answer.
 */

const RIDER = 'Phone Remote Rider';
/** The hub drops a press of the same control within 100 ms (`remoteMinGap`). */
const REMOTE_GAP_MS = 100;

async function screen(
	browser: Browser,
	baseURL: string | undefined,
	options: Parameters<Browser['newContext']>[0],
): Promise<BrowserContext> {
	const context = await browser.newContext({ baseURL, ...options });
	// Mute before you play (AGENTS.md), all four channels; and the flat
	// ride, since this tests the remote, not the world, on a runner with no GPU.
	await context.addInitScript(() => {
		localStorage.setItem(
			'wattroom.mixer.v1',
			JSON.stringify({ music: 0, cues: 0, board: 0, share: 0 }),
		);
		localStorage.setItem('wattroom.world.mode.v1', 'flat');
	});
	return context;
}

/** A page whose lobby socket, or the one at `path`, the test can cut and mend. Before it opens. */
async function cuttable(page: Page, path = /\/ws\/presence/) {
	let down = false;
	let drop = () => {};
	await page.routeWebSocket(path, (ws) => {
		if (down) return void ws.close();
		const server = ws.connectToServer();
		drop = () => {
			void server.close();
			void ws.close();
		};
	});
	return {
		cut() {
			down = true;
			drop();
		},
		mend() {
			down = false;
		},
	};
}

test('the same rider’s phone pauses and resumes a ride alone on the desk', async ({
	browser,
	baseURL,
}) => {
	const deskContext = await screen(browser, baseURL, {
		viewport: { width: 1440, height: 900 },
	});
	const phoneContext = await screen(browser, baseURL, {
		viewport: { width: 390, height: 844 },
		isMobile: true,
		hasTouch: true,
	});
	try {
		const desk = await deskContext.newPage();
		await signInAs(desk, RIDER, '/ride?w=smoke-test');
		await expect(
			desk.getByRole('heading', { name: 'Smoke Test' }),
		).toBeVisible();
		await desk.getByRole('button', { name: 'Ride simulated' }).click();
		await expect(
			desk.getByText('Simulated Trainer').locator('..').getByText(/\d+ W/),
		).toBeVisible({ timeout: 15_000 });
		await desk.getByRole('button', { name: 'Start the ride' }).click();
		const clock = desk.getByTestId('ride-clock');
		await expect(clock).toBeVisible({ timeout: 15_000 });

		// The phone, signed in as the same rider, is told where the ride is.
		const phone = await phoneContext.newPage();
		await signInAs(phone, RIDER, '/home');
		await expect(phone.getByTestId('ride-elsewhere')).toBeVisible({
			timeout: 15_000,
		});
		await phone.getByRole('button', { name: 'Use as your remote' }).click();
		const remote = phone.getByTestId('phone-remote');
		await expect(remote).toBeVisible();
		await expect(remote.getByTestId('remote-view')).not.toHaveText(
			'Waiting for your riding screen…',
			{ timeout: 15_000 },
		);

		// Pause from the phone: the desk pauses, and the phone's button turns
		// to Resume only once the riding screen says so.
		await remote.getByRole('button', { name: 'Pause', exact: true }).click();
		await expect(desk.getByText('Paused', { exact: true })).toBeVisible();
		const resume = remote.getByRole('button', { name: 'Resume', exact: true });
		await expect(resume).toHaveAttribute('aria-pressed', 'true');

		await resume.click();
		await expect(desk.getByText('Paused', { exact: true })).toHaveCount(0);
		await expect(
			remote.getByRole('button', { name: 'Pause', exact: true }),
		).toBeVisible();
		const at = await clock.innerText();
		await expect(clock).not.toHaveText(at, { timeout: 10_000 });

		// End takes a second tap on the phone; then the ride is over everywhere.
		const end = remote.getByRole('button', { name: 'End ride' });
		await end.click();
		await expect(end).toHaveText(/Tap again/);
		await end.click();
		await expect(phone.getByTestId('ride-elsewhere')).toHaveCount(0, {
			timeout: 15_000,
		});
		await expect(clock).toHaveCount(0);
	} finally {
		await deskContext.close();
		await phoneContext.close();
	}
});

/** A press on a phone with no connection was lost without a word. */
test('the phone holds its controls while cut off, and catches up after', async ({
	browser,
	baseURL,
}) => {
	const rider = 'Phone Cut Off Rider';
	const deskContext = await screen(browser, baseURL, {
		viewport: { width: 1440, height: 900 },
	});
	const phoneContext = await screen(browser, baseURL, {
		viewport: { width: 390, height: 844 },
		isMobile: true,
		hasTouch: true,
	});
	try {
		const desk = await deskContext.newPage();
		const deskLine = await cuttable(desk);
		await signInAs(desk, rider, '/ride?w=smoke-test');
		await desk.getByRole('button', { name: 'Ride simulated' }).click();
		await desk.getByRole('button', { name: 'Start the ride' }).click();
		await expect(desk.getByTestId('ride-clock')).toBeVisible({
			timeout: 15_000,
		});

		const phone = await phoneContext.newPage();
		const phoneLine = await cuttable(phone);
		await signInAs(phone, rider, '/home');
		await phone
			.getByRole('button', { name: 'Use as your remote' })
			.click({ timeout: 15_000 });
		const remote = phone.getByTestId('phone-remote');
		const pause = remote.getByRole('button', { name: 'Pause', exact: true });
		await expect(pause).toBeEnabled({ timeout: 15_000 });

		phoneLine.cut();
		await expect(remote.getByRole('alert')).toContainText('No connection');
		await expect(pause).toBeDisabled();
		await expect(
			remote.getByRole('button', { name: 'Close the remote' }),
		).toBeEnabled();

		// Paused at the desk meanwhile: the phone knows once it is back.
		await desk.getByRole('button', { name: 'Pause', exact: true }).click();
		phoneLine.mend();
		await expect(
			remote.getByRole('button', { name: 'Resume', exact: true }),
		).toBeEnabled({ timeout: 15_000 });
		await expect(remote.getByRole('alert')).toHaveCount(0);

		// The desk's own drop takes the remote away only until it is back.
		deskLine.cut();
		await expect(remote).toHaveCount(0);
		deskLine.mend();
		await expect(
			remote.getByRole('button', { name: 'Resume', exact: true }),
		).toBeEnabled({ timeout: 15_000 });
	} finally {
		await deskContext.close();
		await phoneContext.close();
	}
});

/**
 * A phone that slept can hold a dead socket the browser still calls open: a
 * press went nowhere, and the remote looked fine.
 */
test('the phone dials again when nobody answers its press', async ({
	browser,
	baseURL,
}) => {
	const rider = 'Phone Slept Rider';
	const deskContext = await screen(browser, baseURL, {
		viewport: { width: 1440, height: 900 },
	});
	const phoneContext = await screen(browser, baseURL, {
		viewport: { width: 390, height: 844 },
		isMobile: true,
		hasTouch: true,
	});
	try {
		const desk = await deskContext.newPage();
		await signInAs(desk, rider, '/ride?w=smoke-test');
		await desk.getByRole('button', { name: 'Ride simulated' }).click();
		await desk.getByRole('button', { name: 'Start the ride' }).click();
		await expect(desk.getByTestId('ride-clock')).toBeVisible({
			timeout: 15_000,
		});

		const phone = await phoneContext.newPage();
		// The first socket can be muted both ways; it never closes.
		let sockets = 0;
		let asleep = false;
		await phone.routeWebSocket(/\/ws\/presence/, (ws) => {
			const first = ++sockets === 1;
			const server = ws.connectToServer();
			ws.onMessage((m) => {
				if (!(first && asleep)) server.send(m);
			});
			server.onMessage((m) => {
				if (!(first && asleep)) ws.send(m);
			});
		});
		await signInAs(phone, rider, '/home');
		await phone
			.getByRole('button', { name: 'Use as your remote' })
			.click({ timeout: 15_000 });
		const remote = phone.getByTestId('phone-remote');
		const pause = remote.getByRole('button', { name: 'Pause', exact: true });
		await expect(pause).toBeEnabled({ timeout: 15_000 });

		asleep = true;
		await pause.click();
		await expect(remote.getByTestId('remote-view')).toHaveText(
			'Connected again',
			{ timeout: 15_000 },
		);
		await expect(desk.getByText('Paused', { exact: true })).toHaveCount(0);
		await pause.click();
		await expect(desk.getByText('Paused', { exact: true })).toBeVisible();
	} finally {
		await deskContext.close();
		await phoneContext.close();
	}
});

/**
 * A ramp test measures an FTP, so the phone has nothing that moves its clock:
 * one tap on Skip once ended a warm-up and the test with it. Its End stops the
 * test into the cool-down, and the ride only on two more taps.
 */
test('the phone stops a ramp test on purpose, never by a stray tap', async ({
	browser,
	baseURL,
}) => {
	const rider = 'Phone Ramp Rider';
	const deskContext = await screen(browser, baseURL, {
		viewport: { width: 1440, height: 900 },
	});
	const phoneContext = await screen(browser, baseURL, {
		viewport: { width: 390, height: 844 },
		isMobile: true,
		hasTouch: true,
	});
	try {
		const desk = await deskContext.newPage();
		await signInAs(desk, rider, '/ramp');
		await desk.getByRole('button', { name: 'Ride simulated' }).click();
		await desk.getByRole('button', { name: 'Start ramp test' }).click();
		await expect(desk.getByRole('button', { name: "I'm done" })).toBeVisible({
			timeout: 15_000,
		});

		const phone = await phoneContext.newPage();
		await signInAs(phone, rider, '/home');
		await phone
			.getByRole('button', { name: 'Use as your remote' })
			.click({ timeout: 15_000 });
		const remote = phone.getByTestId('phone-remote');
		const tv = remote.getByRole('button', { name: 'TV mode' });
		const end = remote.getByRole('button', { name: 'End ride' });
		await expect(tv).toBeEnabled({ timeout: 15_000 });
		await expect(end).toBeVisible();
		for (const name of ['Pause', 'One more minute', 'Skip block'])
			await expect(remote.getByRole('button', { name })).toHaveCount(0);

		await tv.click();
		await expect(tv).toHaveAttribute('aria-pressed', 'true');
		await phone.waitForTimeout(REMOTE_GAP_MS + 50);
		await tv.click();
		await expect(tv).toHaveAttribute('aria-pressed', 'false');

		// Two taps stop the test, and End is gone for the taps after them.
		await end.click();
		await end.click();
		const over = desk.getByText('Test over · cool-down', { exact: true });
		await expect(over).toBeVisible();
		await expect(end).toHaveCount(0);

		await expect(end).toBeVisible();
		await end.click();
		await end.click();
		await expect(over).toHaveCount(0);
		await expect(phone.getByTestId('ride-elsewhere')).toHaveCount(0, {
			timeout: 15_000,
		});
	} finally {
		await deskContext.close();
		await phoneContext.close();
	}
});

/**
 * A free ride in a voice channel (#4816): the phone opens the channel's
 * Training page and is offered the remote there, as a session offers it.
 */
test('the phone ends a free ride in a voice channel', async ({
	browser,
	baseURL,
	riders,
	channels,
}) => {
	const rider = 'Phone Channel Rider';
	const desk = await riders(rider);
	const opened = await channels.open(desk, `Remote ${Date.now() % 100000}`);
	const training = `${voicePath(opened)}/training`;
	const deskLine = await cuttable(desk, /\/ws\/channels\//);
	await desk.goto(training);
	await desk
		.getByRole('button', { name: 'Ride simulated' })
		.click({ timeout: 15_000 });
	const end = desk.getByRole('button', { name: 'End ride' });
	await expect(end).toBeVisible({ timeout: 15_000 });

	const phoneContext = await screen(browser, baseURL, {
		viewport: { width: 390, height: 844 },
		isMobile: true,
		hasTouch: true,
	});
	try {
		const phone = await phoneContext.newPage();
		await signInAs(phone, rider, training);
		await phone
			.getByRole('button', { name: 'Use as your remote' })
			.click({ timeout: 15_000 });
		const remote = phone.getByTestId('phone-remote');
		const remoteEnd = remote.getByRole('button', { name: 'End ride' });
		await expect(remoteEnd).toBeEnabled({ timeout: 15_000 });
		// A crew to cheer.
		await expect(remote.getByRole('button', { name: 'Cheer' })).toBeEnabled();

		// The desk's own drop takes the remote away only until it is back.
		deskLine.cut();
		await expect(remote).toHaveCount(0);
		deskLine.mend();
		await expect(remoteEnd).toBeEnabled({ timeout: 15_000 });

		await remoteEnd.click();
		await remoteEnd.click();
		await expect(end).toHaveCount(0);
	} finally {
		await phoneContext.close();
	}
});
