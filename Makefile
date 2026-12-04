# WattRoom — common tasks. Dev loop: `make infra` once, then `make dev-server`
# and `make dev-web` in two terminals (Vite proxies /api and /ws to the server).
#
# Ports and database are per-checkout, so parallel agents in parallel worktrees
# do not fight over :8080 or write each other's rooms (#552). The main working
# tree keeps :8080/:5174 and the `wattroom` database; every linked worktree
# derives its own from its path. `make dev-env` prints what this one takes.

.PHONY: route-lab infra radio dev-env dev-server dev-web dev-db-drop web web-deps changelog protocol themes pwa-assets migration sqlc seed screenshots build test lint ci release print-golangci-version desktop desktop-smoke desktop-release perf perf-scenes world-bench voice-bench licenses

DEV_ENV := scripts/dev-env.sh
# "wattroom dev key, never deployed" in base64: 32 bytes, for make dev-server only.
DEV_TOKEN_KEY := d2F0dHJvb20gZGV2IGtleSwgbmV2ZXIgZGVwbG95ZWQ=

# The Go version CI lints with (go-version-file: server/go.mod); see lint.
GO_VERSION := $(shell sed -n 's/^go //p' server/go.mod)

# The linter version, defined ONCE and read by CI (#716). It used to be a
# literal here while ci.yml passed no version at all, so the action took
# `latest` — and a release nearly went out over a PR that passed `make ci`
# and failed CI on findings only the newer linter could see. Bump this and
# both move together; `make print-golangci-version` is what the workflow reads.
GOLANGCI_VERSION := v2.13.2

infra: ## start the shared Postgres + LiveKit containers (one project, any checkout)
	@# Not a bare `docker compose up -d`: that names the compose project after
	@# the directory it runs in, which made the server one worktree's property
	@# — removed along with it, or left running to break every other checkout
	@# (#2107). scripts/dev-env.sh pins the project, and names any postgres
	@# container running outside it, which is what holds :5432 when this fails.
	@$(DEV_ENV) infra

print-golangci-version: ## the linter version make lint and CI both use (#716)
	@echo $(GOLANGCI_VERSION)

dev-env: ## print this checkout's dev ports and database
	@$(DEV_ENV) banner dev

radio: ## fetch house radio's records into server/radio (the Dockerfile pins the same tarball)
	mkdir -p server/radio && curl -fsSL https://github.com/natrontech/wattroom/releases/download/house-radio-1/house-radio.tar | tar -x -C server/radio

dev-server: ## run Go server with hot reload (installs air on first use)
	@# LiveKit stays one shared instance: two worktrees in voice land in the
	@# same SFU. Only ports and Postgres are per-checkout.
	@# The token key is a public dev one, as a deployment holds its own: a
	@# server without one keeps every road bare, so the world a dev ride draws
	@# is one straight instead of the road's turns (#3761).
	@$(DEV_ENV) ensure-db
	@$(DEV_ENV) banner server
	@eval "$$($(DEV_ENV) print)"; cd server && WATTROOM_TOKEN_KEY="$${WATTROOM_TOKEN_KEY:-$(DEV_TOKEN_KEY)}" WATTROOM_ADDR=":$$WATTROOM_DEV_SERVER_PORT" WATTROOM_METRICS_ADDR=":$$WATTROOM_DEV_METRICS_PORT" WATTROOM_BASE_URL="http://localhost:$$WATTROOM_DEV_SERVER_PORT" WATTROOM_DB="$$WATTROOM_DEV_DSN" WATTROOM_DEV_LOGIN=1 WATTROOM_LIVEKIT_URL="ws://localhost:7880" WATTROOM_LIVEKIT_KEY="devkey" WATTROOM_LIVEKIT_SECRET="secret" go run github.com/air-verse/air@v1.67.4

dev-web: changelog web-deps ## run Vite dev server
	@$(DEV_ENV) banner web
	@eval "$$($(DEV_ENV) print)"; cd web && PORT="$$WATTROOM_DEV_WEB_PORT" WATTROOM_API="http://localhost:$$WATTROOM_DEV_SERVER_PORT" pnpm dev

dev-db-drop: ## drop this worktree's dev and test databases (nothing removes them on `git worktree remove`)
	@$(DEV_ENV) drop-db

changelog: ## stage CHANGELOG.md as a static asset (#345)
	@# The SPA serves it at /changelog.md, so what a rider reads is the file
	@# the running build shipped with. Gitignored — it is a build artifact.
	@# Silent: `make dev-web` depends on it, and the port/database banner has
	@# to be the first line an agent sees (#552).
	@cp CHANGELOG.md web/static/changelog.md

web-deps:
	@# A worktree created a minute ago has no node_modules, and AGENTS.md
	@# starts every task in one. `pnpm run test` there fails as
	@# `sh: vitest: command not found` — a red make on a green Go suite,
	@# with the cause in a pnpm WARN underneath rather than in the error
	@# (#2356). The guard is the one the desktop targets use below: an installed
	@# checkout pays nothing, and a changed lockfile still fails loudly on
	@# its own terms rather than being silently reinstalled.
	@cd web && [ -d node_modules ] || pnpm install --frozen-lockfile

web: changelog ## build frontend and embed it into the server
	cd web && pnpm install --frozen-lockfile && pnpm build
	rm -rf server/webdist/* && cp -R web/build/* server/webdist/

protocol: ## regenerate web/src/lib/protocol.ts from Go structs
	cd server && go tool tygo generate

themes: web-deps ## regenerate server/internal/og/themes.json from web/src/lib/themes.ts
	cd web && node scripts/themes-json.mjs

pwa-assets: web-deps ## redraw the installed app's monochrome and shortcut icons and iOS launch screens
	cd web && node scripts/pwa-assets.mjs

migration: ## new migration named for the moment it was written: make migration name=<slug>
	@scripts/new-migration.sh "$(name)"

sqlc: ## regenerate internal/store/db from queries + migrations (commit the result)
	cd server && go run github.com/sqlc-dev/sqlc/cmd/sqlc@v1.30.0 generate

seed: ## seed this checkout's dev database (idempotent)
	@$(DEV_ENV) ensure-db
	@eval "$$($(DEV_ENV) print)"; cd server && WATTROOM_DB="$$WATTROOM_DEV_DSN" go run ./cmd/seed

screenshots: web-deps ## redraw the site's share cards and the site/README screenshots (needs make dev-server + make dev-web running; SHOTS=world-crew,phone-remote takes only those)
	@# Drives the dev pair that is already up rather than starting one: its
	@# world is seeded through the API and outlives the run. Through the web
	@# port, so the check covers Vite and the server it proxies to in one go.
	@eval "$$($(DEV_ENV) print)"; \
		curl -sf -o /dev/null "http://localhost:$$WATTROOM_DEV_WEB_PORT/api/healthz" || { \
			echo "Nothing answers on http://localhost:$$WATTROOM_DEV_WEB_PORT/api/healthz — start the dev pair first: make infra, then make dev-server and make dev-web." >&2; \
			exit 1; \
		}; \
		cd web && { [ -n "$(SHOTS)" ] || node scripts/cards.mjs; } && SHOTS="$(SHOTS)" node scripts/screenshots.mjs

desktop: ## run the desktop shell against a URL (WATTROOM_URL, default this worktree's web)
	@cd desktop && pnpm install --silent
# electron 44 ships no postinstall — its package.json has no `scripts` at all —
# so the platform binary is not fetched by `pnpm install` and `electron .`
# starts nothing. install.js is the same script older majors ran themselves;
# calling it here is version-proof and costs one `test` when it is already there.
	@cd desktop && [ -d node_modules/electron/dist ] || node node_modules/electron/install.js
	@eval "$$($(DEV_ENV) print)"; \
		cd desktop && WATTROOM_URL="$${WATTROOM_URL:-http://localhost:$$WATTROOM_DEV_WEB_PORT}" pnpm start

desktop-smoke: ## the shell's Playwright _electron smoke (no server needed)
	@cd desktop && pnpm install --silent
	@cd desktop && [ -d node_modules/electron/dist ] || node node_modules/electron/install.js
	@cd desktop && pnpm exec playwright test

perf: ## GPU/CPU of each animated element, per display (macOS; needs `make dev-web`) — docs/PERFORMANCE.md
	@cd desktop && pnpm install --silent
	@cd desktop && [ -d node_modules/electron/dist ] || node node_modules/electron/install.js
	@eval "$$($(DEV_ENV) print)"; \
		cd desktop && PERF_URL="$${PERF_URL:-http://localhost:$$WATTROOM_DEV_WEB_PORT}" pnpm exec electron perf/main.js

perf-scenes: ## the same, for whole screens: a crew's voice channel filling up, then your own ride (macOS; needs `make dev-server` + `make dev-web`)
	@cd desktop && pnpm install --silent
	@cd desktop && [ -d node_modules/electron/dist ] || node node_modules/electron/install.js
	@eval "$$($(DEV_ENV) print)"; \
		curl -sf -o /dev/null "http://localhost:$$WATTROOM_DEV_WEB_PORT/api/healthz" || { \
			echo "Nothing answers on http://localhost:$$WATTROOM_DEV_WEB_PORT/api/healthz — start the dev pair first: make infra, then make dev-server and make dev-web." >&2; \
			exit 1; \
		}; \
		cd desktop && PERF_URL="$${PERF_URL:-http://localhost:$$WATTROOM_DEV_WEB_PORT}" pnpm exec electron perf/scenes.js

world-bench: web-deps ## the world's frame time, draws and triangles on software WebGL, plain and CPU-throttled 4x: the low tier's rig (#3082; needs `make dev-web`) — docs/PERFORMANCE.md
	@eval "$$($(DEV_ENV) print)"; cd web && node scripts/world-bench.mjs

voice-bench: web-deps ## the same numbers for the world ridden in a voice channel against /ride alone (#4533; needs `make dev-server` + `make dev-web`) — docs/PERFORMANCE.md
	@eval "$$($(DEV_ENV) print)"; cd web && BENCH_SCENES="$${BENCH_SCENES:-ride voice}" BENCH_RATES="$${BENCH_RATES:-1}" node scripts/world-bench.mjs

route-lab: ## where the route lab is: pick a GPX/TCX/FIT and fly the road the world builds from it (dev only; needs `make dev-web`)
	@eval "$$($(DEV_ENV) print)"; echo "http://localhost:$$WATTROOM_DEV_WEB_PORT/dev/route"

build: web ## single binary with embedded frontend
	cd server && go build -o ../bin/wattroom-server .

test: web-deps
	@# Tests get their own database — a suite that deletes users must never
	@# point at the dev data (it did once; the seed world paid for it) — and
	@# their own PER CHECKOUT, because one `wattroom_test` for every worktree
	@# is the same race in a different table: two agents running `make test`
	@# at the same moment each delete the other's rows, and both go red on
	@# code that is fine. The container is the shared compose project's, found
	@# by label rather than guessed: it used to be whichever project the
	@# directory `make infra` ran in had created, and guessing the name wrong
	@# created the database nowhere and skipped every DB-backed test to a green
	@# `ok` (#814, #2107).
	@$(DEV_ENV) ensure-test-db
	@$(DEV_ENV) banner test
	@# WATTROOM_REQUIRE_DB turns "no database" from 17 quiet skips into one
	@# loud failure. A bare `go test` without it still skips — and, without
	@# WATTROOM_TEST_DB, still points at the shared `wattroom_test`; this
	@# target is what hands a checkout its own.
	@# A WATTROOM_TEST_DB already in the environment wins: CI runs `go test`
	@# against a service container of its own and names it there.
	@eval "$$($(DEV_ENV) print)"; cd server && WATTROOM_REQUIRE_DB=1 WATTROOM_TEST_DB="$${WATTROOM_TEST_DB:-$$WATTROOM_DEV_TEST_DSN}" go test -race -shuffle=on -timeout=5m ./...
	cd web && pnpm run test

lint: web-deps
	@# Per-checkout lint cache. Agents run `make lint` from worktrees under
	@# .claude/worktrees/, and a shared ~/.cache/golangci-lint served their
	@# cached results back here — reporting a finding against a file path in
	@# somebody else's tree, which no exclusion could correctly silence.
	@# golangci-lint's vendored staticcheck must match the Go it analyses — a newer
	@# local Go panics in buildir. go.mod's go line is only a minimum under GOTOOLCHAIN=auto
	@# (a toolchain line equal to it is not even allowed), so this env var alone makes
	@# `make lint` run the exact Go CI lints with (#334).
	cd server && GOTOOLCHAIN=go$(GO_VERSION) GOLANGCI_LINT_CACHE=$(CURDIR)/server/tmp/golangci go run github.com/golangci/golangci-lint/v2/cmd/golangci-lint@$(GOLANGCI_VERSION) run
	cd web && pnpm run check
	cd web && pnpm run format:check

ci: test lint ## what CI runs

release: ## cut a release: promote the changelog, tag, push (version is CalVer, computed)
	@scripts/release.sh

desktop-release: ## cut a desktop release: bump desktop/package.json, tag, push (CalVer, computed; ADR-0037)
	@scripts/desktop-release.sh

# Third-party notices (#1670). Two generators because each needs a different
# toolchain, and each runs in the CI job that already has one.
.PHONY: licenses
licenses:
	python3 scripts/licenses-go.py
	node scripts/licenses-web.mjs

# AGENTS.md "Merging and cleaning up", enforced (#2097). Removes finished worktrees and the
# branches the remote is done with; refuses on a worktree holding commits
# nobody has pushed, which is how finished work goes missing.
.PHONY:

