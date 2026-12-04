import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import {
	appendFileSync,
	mkdirSync,
	readFileSync,
	writeFileSync,
} from 'node:fs';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { parseChangelog, releasedOnly } from './src/lib/changelog.ts';

/**
 * Dev-only sink for hardware-session telemetry (#10). The GATT log used to live in
 * page memory, so every HMR reload threw away the evidence from the ride that just
 * happened. Writing it to a file survives reloads, browser restarts and the rider
 * closing the laptop, and it can be read without touching the browser at all.
 */
function hardwareLog(): Plugin {
	return {
		name: 'wattroom-hardware-log',
		configureServer(server) {
			server.middlewares.use('/__hwlog', (req, res) => {
				if (req.method !== 'POST') {
					res.statusCode = 405;
					return res.end();
				}
				let body = '';
				req.on('data', (chunk) => (body += chunk));
				req.on('end', () => {
					try {
						mkdirSync('.hwlog', { recursive: true });
						appendFileSync('.hwlog/session.jsonl', `${body.trim()}\n`);
					} catch {
						// Logging must never take the dev server down mid-ride.
					}
					res.statusCode = 204;
					res.end();
				});
			});
		},
	};
}

/**
 * #1516: the eager shell used to arrive as 122 modulepreload hints, 98 of them
 * under 2 KB. SvelteKit declares every route node as its own rolldown entry, so
 * Rolldown's default chunking splits shared code by exact entry-reference-set —
 * 72 entries produce a long tail of one-module chunks, and 122 separate gzip
 * streams cost 27 KB more than one. Rolldown's `$initial` tag cannot be used to
 * name the eager set for the same reason (it matches 4518 of 4534 modules), and
 * `experimentalMinChunkSize` is a Rollup option Rolldown ignores.
 *
 * So compute the eager set instead: the static-import closure of the modules
 * the SPA fallback actually preloads — kit's client runtime, the generated
 * app, and route node 0 (the root layout). `buildEnd` runs after the module
 * graph is complete and before chunk assignment, so the set is populated by the
 * time `codeSplitting.groups[].test` is consulted.
 *
 * SvelteKit 3 starts in two steps: client/entry.js sets the payload, then
 * imports client/client-entry.js dynamically, so the runtime evaluates after
 * the payload is set. Two things keep that order here:
 * - Kit's runtime matches no group by itself. Grouped, entry.js and
 *   client-entry.js shared a chunk, the dynamic import vanished, and the
 *   build stopped with "Could not find the client runtime chunk".
 * - What start.js imports statically, payload.js and Vite's preload helper,
 *   gets a group of its own, first. A group takes its members' dependencies
 *   along, so eager-app had pulled in $app/navigation, client.js and both of
 *   those with it. start.js then evaluated the whole runtime before `init`:
 *   the version read empty, every error page found an "update", and an
 *   unknown path reloaded itself forever instead of showing the 404.
 * client-entry.js seeds the set instead of entry.js, whose static closure is
 * only the payload.
 *
 * PERF-09: a signed-out visitor on a (site) page used to load all of it, 145 KB
 * gzip of signed-in shell. So a second closure, from what a (site) page
 * starts: the generated app, the runtime, nodes 0 and 1 (kit loads the root
 * error page at start too) and the (site) routes. What both closures hold goes
 * to eager-vendor, kit's runtime included, and the rest of the app's closure to
 * eager-app, which no (site) page loads (scripts/bundle-check.mjs). A module
 * that matches no group lands in the chunk of a group member that imports it,
 * which is how node 1 once pulled in eager-app through `$app/state`.
 */
const startsKit = (id: string) =>
	id.endsWith('/kit/src/runtime/client/payload.js') ||
	id.includes('vite/preload-helper');

function eagerShell(): {
	plugin: Plugin;
	vendor: (id: string) => boolean;
	app: (id: string) => boolean;
	appFile: () => string;
} {
	const eager = new Set<string>();
	const site = new Set<string>();
	let appFile = '';
	const kitRuntime = (id: string) => id.includes('/kit/src/runtime/');
	const startsKitTwoStep = (id: string) =>
		id.endsWith('/kit/src/runtime/client/entry.js') ||
		id.endsWith('/kit/src/runtime/client/client-entry.js');
	const startsAll = (id: string) =>
		id.endsWith('/client-optimized/app.js') ||
		id.endsWith('/kit/src/runtime/client/client-entry.js');
	const seeds = (id: string) =>
		startsAll(id) || id.endsWith('/src/routes/(app)/+layout.svelte');
	const siteSeeds = (id: string) =>
		startsAll(id) ||
		/\/client-optimized\/nodes\/[01]\.js$/.test(id) ||
		id.includes('/src/routes/(site)/');
	const both = (id: string) =>
		eager.has(id) && site.has(id) && !startsKitTwoStep(id);
	const appOnly = (id: string) =>
		eager.has(id) && !kitRuntime(id) && !site.has(id);

	return {
		vendor: (id) => both(id) || (appOnly(id) && id.includes('/node_modules/')),
		app: (id) => appOnly(id) && !id.includes('/node_modules/'),
		appFile: () => appFile,
		plugin: {
			name: 'wattroom-eager-shell',
			applyToEnvironment: (environment) => environment.name === 'client',
			buildEnd() {
				const closure = (into: Set<string>, seed: (id: string) => boolean) => {
					into.clear();
					const stack = [...this.getModuleIds()].filter(seed);
					while (stack.length > 0) {
						const id = stack.pop() as string;
						if (into.has(id)) continue;
						into.add(id);
						// Static imports only — a dynamic import is what makes a route lazy.
						for (const next of this.getModuleInfo(id)?.importedIds ?? [])
							stack.push(next);
					}
				};
				closure(eager, seeds);
				closure(site, siteSeeds);
				// Vitest runs this hook too, over test files with no app in them:
				// only a real build has seeds to miss.
				if (eager.size === 0 && this.environment.config.command === 'build') {
					// Renamed upstream: the shell silently falls back to Rolldown's
					// default chunking, which is the 122-preload shape #1516 is about.
					this.warn('wattroom-eager-shell: no seed module matched');
				}
			},
			generateBundle(_, bundle) {
				for (const chunk of Object.values(bundle))
					if (chunk.type === 'chunk' && chunk.name === 'eager-app')
						appFile = chunk.fileName;
			},
		},
	};
}

const shell = eagerShell();

/**
 * Kit's SPA fallback preloads what node 0 imports, and node 0 no longer
 * imports eager-app. Without this hint every (app) page would fetch the shell
 * only after the router ran. spa.html serves (app) pages only, so the hint goes
 * into it once the adapter has written it.
 */
const staticAdapter = adapter({ fallback: 'spa.html' });
const appShellPreloaded: typeof staticAdapter = {
	...staticAdapter,
	async adapt(builder) {
		await staticAdapter.adapt(builder);
		const spa = 'build/spa.html';
		const html = readFileSync(spa, 'utf8');
		const last = html.lastIndexOf('rel="modulepreload">');
		if (!shell.appFile() || last < 0)
			throw new Error(
				'wattroom-eager-shell: no eager-app chunk to preload in spa.html',
			);
		const at = last + 'rel="modulepreload">'.length;
		const link = `\n\t\t<link href="/${shell.appFile()}" rel="modulepreload">`;
		writeFileSync(spa, html.slice(0, at) + link + html.slice(at));
	},
};

/**
 * PERF-06: every start fetched all of changelog.md (433 KB) to light one row.
 * This writes the newest release beside it as /changelog-latest.json, from the
 * same file, so the two cannot disagree (changelog.svelte.ts, `peek`). No file
 * when static/changelog.md is missing: the app then reads the full one.
 */
function changelogLatest(): Plugin {
	const latest = () => {
		try {
			const text = readFileSync('static/changelog.md', 'utf8');
			return JSON.stringify(releasedOnly(parseChangelog(text))[0] ?? null);
		} catch {
			return null;
		}
	};
	return {
		name: 'wattroom-changelog-latest',
		configureServer(server) {
			server.middlewares.use('/changelog-latest.json', (_req, res, next) => {
				const body = latest();
				if (body === null) return next();
				res.setHeader('Content-Type', 'application/json');
				res.end(body);
			});
		},
		generateBundle() {
			if (this.environment.name !== 'client') return;
			const source = latest();
			if (source !== null)
				this.emitFile({
					type: 'asset',
					fileName: 'changelog-latest.json',
					source,
				});
		},
	};
}

export default defineConfig({
	plugins: [
		hardwareLog(),
		changelogLatest(),
		shell.plugin,
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true,
			},

			// The app is a SPA: the Go server serves spa.html for every route it
			// has no file for. index.html is the prerendered landing (ADR-0061).
			adapter: appShellPreloaded,
		}),
	],
	environments: {
		// Client only. The same grouping on the SSR build folds browser-only lib
		// code into a chunk `svelte-kit build`'s prerender pass evaluates, and it
		// dies with `ReferenceError: document is not defined`.
		client: {
			build: {
				rolldownOptions: {
					output: {
						codeSplitting: {
							groups: [
								{ name: 'kit-start', test: startsKit, priority: 1 },
								{
									name: 'eager-vendor',
									test: shell.vendor,
								},
								{
									name: 'eager-app',
									test: shell.app,
								},
							],
						},
					},
				},
			},
		},
	},
	test: {
		// e2e/*.spec.ts belongs to Playwright.
		exclude: [
			'**/node_modules/**',
			'**/dist/**',
			'**/build/**',
			'e2e/**/*.spec.ts',
		],
		// No socket leaves a unit test (src/vitest.setup.ts).
		setupFiles: ['src/vitest.setup.ts'],
		// Node 26's own localStorage warns "--localstorage-file was not
		// provided" on every touch; tests use happy-dom's (vitest.setup.ts).
		execArgv: ['--no-experimental-webstorage'],
	},
	server: {
		// 5174 for humans; PORT lets agent harnesses run parallel instances.
		// `make dev-web` sets both PORT and WATTROOM_API from the checkout's
		// derived pair (scripts/dev-env.sh, #552) so the two always agree.
		port: Number(process.env.PORT) || 5174,
		// A taken port fails loudly: a quiet rebind proxied a worktree to its
		// neighbour's server (#4074).
		strictPort: true,
		proxy: {
			// Go backend during development (make dev). WS needs ws: true.
			// changeOrigin must stay OFF: the string shorthand turns it on, which
			// rewrites Host to :8080 while Origin stays :5174 — and the server's
			// same-origin check then 403s every PATCH /api/me and logout in dev.
			// WATTROOM_API points a worktree's Vite at its own server instance —
			// parallel agents can't all sit on :8080. `make dev-web` derives it
			// from the worktree path; unset, this is the main tree's :8080.
			'/api': {
				target: process.env.WATTROOM_API ?? 'http://localhost:8080',
				changeOrigin: false,
			},
			// The coach endpoint and its sign-in (docs/spec/coach.md): a
			// connector added in dev points at this port.
			'/mcp': {
				target: process.env.WATTROOM_API ?? 'http://localhost:8080',
				changeOrigin: false,
			},
			'/.well-known/oauth': {
				target: process.env.WATTROOM_API ?? 'http://localhost:8080',
				changeOrigin: false,
			},
			'/ws': {
				target: (process.env.WATTROOM_API ?? 'http://localhost:8080').replace(
					'http',
					'ws',
				),
				ws: true,
				changeOrigin: false,
			},
		},
	},
});
