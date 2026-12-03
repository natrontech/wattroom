#!/usr/bin/env node
// three.js is ~660 KB, and only the ride world needs it (#3021, #3078). This
// proves, on the built output, that none of it reaches a rider before the
// world is asked for: not in the eager shell chunks every (app) page loads,
// and not in anything a (site) page loads before a click. And no (site) page
// loads eager-app, the signed-in shell (PERF-09). The source-scan guard
// (lib/world/lazy-three.test.ts) keeps the imports right; this proves the
// bundler kept them apart. Run after `pnpm run build`.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('..', import.meta.url));
const client = `${web}.svelte-kit/output/client/`;
const pages = `${web}build/`;
// three's own log prefix: in the chunk that holds it, and in no other.
const MARK = 'THREE.WebGLRenderer';

const manifest = JSON.parse(
	readFileSync(`${client}.vite/manifest.json`, 'utf8'),
);
const js = Object.entries(manifest).filter(([, c]) => c.file.endsWith('.js'));
const holdsThree = (c) => readFileSync(client + c.file, 'utf8').includes(MARK);

const problems = [];
const fail = (why) => problems.push(why);

// Each half proves nothing unless it can see what it is looking for.
const threeChunks = js.filter(([, c]) => holdsThree(c)).map(([, c]) => c.file);
if (threeChunks.length === 0)
	fail(
		`no chunk carries "${MARK}": three moved its log prefix, so find a new marker`,
	);

/** Everything `keys` loads by static import. */
function closure(keys) {
	const seen = new Set();
	const walk = (k) => {
		if (seen.has(k) || !manifest[k]) return;
		seen.add(k);
		for (const i of manifest[k].imports ?? []) walk(i);
	};
	keys.forEach(walk);
	return seen;
}

const eager = js.filter(
	([, c]) => c.name === 'eager-vendor' || c.name === 'eager-app',
);
if (eager.length !== 2)
	fail(
		`expected the eager-vendor and eager-app chunks, found ${eager.length} (vite.config.ts, eagerShell)`,
	);
for (const k of closure(eager.map(([k]) => k)))
	if (holdsThree(manifest[k]))
		fail(`the eager shell loads three.js, through ${manifest[k].file}`);

// What every page starts: the entries, the runtime start.js imports, and the
// root error page, which kit loads at start beside the page's own nodes.
const node = (n) =>
	Object.keys(manifest).find((k) =>
		k.endsWith(`/client-optimized/nodes/${n}.js`),
	);
const entries = js
	.filter(
		([k, c]) =>
			(c.isEntry && !k.includes('/nodes/')) ||
			k.endsWith('/kit/src/runtime/client/client-entry.js'),
	)
	.map(([k]) => k)
	.concat(node(1) ?? []);
const app = eager.find(([, c]) => c.name === 'eager-app')?.[0];
const site = readdirSync(pages, { recursive: true })
	.map(String)
	.filter((f) => f.endsWith('.html') && f !== 'spa.html');
if (site.length === 0) fail('no prerendered (site) page in build/');
for (const page of site) {
	const ids = readFileSync(pages + page, 'utf8').match(
		/node_ids:\s*\[([\d,\s]+)\]/,
	);
	if (!ids) {
		fail(
			`${page}: no node_ids in its start script, so its chunks cannot be found`,
		);
		continue;
	}
	const nodes = ids[1].split(',').map((n) => node(n.trim()));
	if (nodes.includes(undefined)) {
		fail(`${page}: a node in [${ids[1]}] is not in the manifest`);
		continue;
	}
	const loads = closure([...entries, ...nodes]);
	if (app && loads.has(app))
		fail(
			`${page} loads eager-app, the signed-in shell (vite.config.ts, eagerShell)`,
		);
	for (const k of loads)
		if (holdsThree(manifest[k]))
			fail(
				`${page} loads three.js before a click, through ${manifest[k].file}`,
			);
}

// The other side of the split: the fallback every (app) page boots from still
// fetches the signed-in shell up front.
if (
	app &&
	!readFileSync(`${pages}spa.html`, 'utf8').includes(
		`/${manifest[app].file}" rel="modulepreload"`,
	)
)
	fail(`spa.html does not preload eager-app (${manifest[app].file})`);

if (problems.length) {
	console.error(
		`bundle check: three.js or the signed-in shell escaped\n  ${problems.join('\n  ')}`,
	);
	process.exit(1);
}
console.log(
	`bundle check: three.js only in ${threeChunks.join(', ')}; the eager shell and ${site.length} (site) pages load none of it, and the (site) pages load no eager-app`,
);
