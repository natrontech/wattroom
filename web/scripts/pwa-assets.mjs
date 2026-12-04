// The installed app's own pictures: `make pwa-assets`.
//
// Draws, with the Playwright Chromium the e2e suite already installs:
//   static/icons/monochrome-*.png   the five bars alone, for a launcher's
//                                   themed icon and Android's status bar
//   static/icons/shortcut-*.png     the manifest's shortcuts: a glyph on the
//                                   home-screen tile
//   static/splash/<w>x<h>-<scheme>.png
//                                   iOS's launch screens: the boot frame
//                                   app.html draws (its surface, the mark at
//                                   40 px, centred), so the launch hands over
//                                   to the page without a jump
//
// The splash list is SPLASH below; app.html carries one <link> per entry and
// scheme, and manifest.test.ts holds the two to each other.
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('..', import.meta.url));

/** app.html's #boot colours, by scheme. */
const SCHEMES = {
	light: { surface: '#f6f2fa', mark: '#6f1ad1' },
	dark: { surface: '#0a0118', mark: '#8b2bff' },
};

/**
 * Portrait iPhones in use, by CSS size and pixel ratio. iOS shows a launch
 * screen only when one matches the device exactly.
 */
export const SPLASH = [
	[440, 956, 3], // 16 Pro Max, 17 Pro Max
	[402, 874, 3], // 16 Pro, 17 Pro
	[430, 932, 3], // 14 Pro Max, 15 Plus and Pro Max, 16 Plus
	[393, 852, 3], // 14 Pro, 15, 15 Pro, 16
	[428, 926, 3], // 12 and 13 Pro Max, 14 Plus
	[390, 844, 3], // 12, 13, 14, 16e
	[375, 812, 3], // X, XS, 11 Pro, 12 and 13 mini
	[414, 896, 3], // XS Max, 11 Pro Max
	[414, 896, 2], // XR, 11
	[375, 667, 2], // SE, 8
];

// Logo.svelte's letter, as app.html's boot mark draws it: five bars on a
// 64-unit grid, each 12.5 % wide, standing on 9.375 %.
const HEIGHTS = [71.875, 31.25, 53.125, 31.25, 71.875];
function bars(size, fill) {
	return HEIGHTS.map((h, i) => {
		const w = size * 0.125;
		const x = size * (i * 0.203125 + 0.03125);
		const height = (size * h) / 100;
		const y = size - size * 0.09375 - height;
		return `<rect x="${x}" y="${y}" width="${w}" height="${height}" rx="${w / 2}" fill="${fill}"/>`;
	}).join('');
}

// The home-screen tile of desktop/build/icon-full-bleed.svg.
const TILE = `<defs><linearGradient id="tile" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1a0736"/><stop offset="100%" stop-color="#0a0118"/></linearGradient></defs><rect width="24" height="24" fill="url(#tile)"/>`;

// Lucide's glyphs (ISC), at the icon set's own 24-unit grid.
const GLYPHS = {
	ride: '<circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/>',
	crew: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><path d="M16 3.128a4 4 0 0 1 0 7.744"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><circle cx="9" cy="7" r="4"/>',
	messages:
		'<path d="M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719"/>',
};

/** A glyph inside the 80 % circle a launcher's mask keeps. */
function shortcut(glyph) {
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${TILE}<g transform="translate(6 6) scale(0.5)" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${glyph}</g></svg>`;
}

/** The bars alone, white on nothing, inside the maskable safe circle. */
function monochrome() {
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><g transform="translate(16 16) scale(0.5)">${bars(64, '#ffffff')}</g></svg>`;
}

const browser = await chromium.launch();
async function draw(
	path,
	svgOrHtml,
	{ width, height, scale = 1, transparent = false },
) {
	const page = await browser.newPage({
		viewport: { width, height },
		deviceScaleFactor: scale,
	});
	await page.setContent(
		`<!doctype html><style>html,body{margin:0;background:transparent}svg{display:block;width:100vw;height:100vh}</style>${svgOrHtml}`,
	);
	await page.screenshot({ path, omitBackground: transparent });
	await page.close();
}

mkdirSync(`${web}static/icons`, { recursive: true });
mkdirSync(`${web}static/splash`, { recursive: true });

for (const size of [192, 512])
	await draw(`${web}static/icons/monochrome-${size}.png`, monochrome(), {
		width: size,
		height: size,
		transparent: true,
	});

for (const [name, glyph] of Object.entries(GLYPHS))
	await draw(`${web}static/icons/shortcut-${name}.png`, shortcut(glyph), {
		width: 192,
		height: 192,
	});

for (const [w, h, ratio] of SPLASH)
	for (const [scheme, { surface, mark }] of Object.entries(SCHEMES))
		await draw(
			`${web}static/splash/${w * ratio}x${h * ratio}-${scheme}.png`,
			`<div style="width:100vw;height:100vh;display:grid;place-items:center;background:${surface}"><svg style="width:40px;height:40px" viewBox="0 0 64 64">${bars(64, mark)}</svg></div>`,
			{ width: w, height: h, scale: ratio },
		);

await browser.close();
