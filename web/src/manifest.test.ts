import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The installed web app (ADR-0090). Nothing in a browser tab shows a wrong
 * manifest: a narrow scope only surfaces as Safari's back and forward bar on
 * a home-screen WattRoom, and a transparent touch icon as a black frame.
 */
const web = join(import.meta.dirname, '..');
const read = (path: string) => readFileSync(join(web, path));
const shell = read('src/app.html').toString();

type Icon = { src: string; sizes: string; type: string; purpose: string };
const manifest = JSON.parse(read('static/manifest.webmanifest').toString()) as {
	id: string;
	start_url: string;
	scope: string;
	display: string;
	theme_color: string;
	icons: Icon[];
	shortcuts: { url: string; icons: Omit<Icon, 'purpose'>[] }[];
	screenshots: { src: string; sizes: string; form_factor: string }[];
};

// The size and colour type from a PNG's IHDR chunk.
function png(path: string) {
	const bytes = read(join('static', path));
	expect(bytes.subarray(1, 4).toString(), path).toBe('PNG');
	return {
		width: bytes.readUInt32BE(16),
		height: bytes.readUInt32BE(20),
		// 2 is RGB, 6 is RGBA (PNG §11.2.2).
		opaque: bytes[25] === 2,
	};
}

// The canvas size from a WebP's first chunk (RFC 9649 §2.5 to §2.7).
function webp(path: string) {
	const bytes = read(join('static', path));
	expect(bytes.subarray(8, 12).toString(), path).toBe('WEBP');
	const chunk = bytes.subarray(12, 16).toString();
	if (chunk === 'VP8X')
		return `${bytes.readUIntLE(24, 3) + 1}x${bytes.readUIntLE(27, 3) + 1}`;
	if (chunk === 'VP8L') {
		const bits = bytes.readUInt32LE(21);
		return `${(bits & 0x3fff) + 1}x${((bits >> 14) & 0x3fff) + 1}`;
	}
	expect(chunk, path).toBe('VP8 ');
	return `${bytes.readUInt16LE(26) & 0x3fff}x${bytes.readUInt16LE(28) & 0x3fff}`;
}

describe('the web app manifest', () => {
	it('scopes the app to the whole origin', () => {
		expect(manifest.scope).toBe('/');
		expect(manifest.id).toBe('/');
		expect(manifest.start_url.startsWith(manifest.scope)).toBe(true);
		expect(manifest.display).toBe('standalone');
	});

	it('names icons that exist at the sizes it claims', () => {
		for (const icon of manifest.icons) {
			const { width, height } = png(icon.src);
			expect(`${width}x${height}`, icon.src).toBe(icon.sizes);
			expect(icon.type).toBe('image/png');
		}
		const has = (purpose: string, sizes: string) =>
			manifest.icons.some((i) => i.purpose === purpose && i.sizes === sizes);
		// What Chrome asks for to install, and what a launcher's mask needs.
		expect(has('any', '192x192') && has('any', '512x512')).toBe(true);
		expect(has('maskable', '512x512')).toBe(true);
	});

	it('gives maskable and home-screen icons no transparency to fill black', () => {
		const touch = /<link rel="apple-touch-icon" href="([^"]+)"/.exec(
			shell,
		)?.[1];
		expect(touch).toBeDefined();
		expect(png(touch!)).toEqual({ width: 180, height: 180, opaque: true });
		for (const icon of manifest.icons.filter((i) => i.purpose === 'maskable'))
			expect(png(icon.src).opaque, icon.src).toBe(true);
	});

	it('draws monochrome icons on transparency, for the launcher to tint', () => {
		const mono = manifest.icons.filter((i) => i.purpose === 'monochrome');
		expect(mono.length).toBeGreaterThan(0);
		for (const icon of mono) expect(png(icon.src).opaque, icon.src).toBe(false);
	});

	it('points its shortcuts inside the app, with icons that exist', () => {
		expect(manifest.shortcuts.map((s) => s.url)).toEqual([
			'/ride?alone',
			'/enter',
			'/messages',
		]);
		for (const shortcut of manifest.shortcuts)
			for (const icon of shortcut.icons) {
				const { width, height } = png(icon.src);
				expect(`${width}x${height}`, icon.src).toBe(icon.sizes);
			}
	});

	it('shows install screenshots at the sizes it claims, for both form factors', () => {
		for (const shot of manifest.screenshots)
			expect(webp(shot.src), shot.src).toBe(shot.sizes);
		const factors = new Set(manifest.screenshots.map((s) => s.form_factor));
		expect([...factors].sort()).toEqual(['narrow', 'wide']);
	});
});

describe("iOS's startup images", () => {
	// Safari draws a startup image only when it is exactly the screen's size
	// in device pixels; any other size and the launch is a white screen.
	const links = [
		...shell.matchAll(
			/<link\s+rel="apple-touch-startup-image"\s+href="([^"]+)"\s+media="\(device-width: (\d+)px\) and \(device-height: (\d+)px\) and \(-webkit-device-pixel-ratio: (\d)\) and \(prefers-color-scheme: (light|dark)\)"/g,
		),
	];

	it('come in both schemes for every phone', () => {
		expect(links.length).toBeGreaterThan(0);
		expect(links.length).toBe(
			shell.split('rel="apple-touch-startup-image"').length - 1,
		);
		const schemes = links.map((m) => m[5]);
		expect(schemes.filter((s) => s === 'dark').length).toBe(links.length / 2);
	});

	it('match the screen they are for, pixel for pixel', () => {
		for (const [, href, w, h, ratio] of links) {
			const { width, height } = png(href);
			expect(`${width}x${height}`, href).toBe(`${+w * +ratio}x${+h * +ratio}`);
		}
	});
});
