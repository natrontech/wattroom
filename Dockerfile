# syntax=docker/dockerfile:1
# Multi-stage: SPA build -> Go build with the SPA embedded -> distroless (#36).
# Build stages run on $BUILDPLATFORM and cross-compile — no QEMU emulation,
# and the SPA (arch-independent) builds once instead of once per arch.
#
# Every FROM is pinned by its multi-arch index digest (#2866, ADR-0054
# amended): the node and golang stages produce the SPA and the binary that
# ship, so a tag moved upstream would reach production with nothing in this
# repository changing. Dependabot moves the digests monthly. A new node or
# golang tag stays a human's edit — the Node major tracks ci.yml's `web` job
# and the Go version tracks go.mod.
FROM --platform=$BUILDPLATFORM node:26-alpine@sha256:8996bb5821d62a8fd9bb27c1cb07462f3fdce6e47d640c6a881ead0b064ce216 AS web
# Node 25 stopped shipping corepack, so it comes from npm. It still reads
# packageManager from package.json, which stays the one pnpm pin.
RUN npm install -g corepack@0.36.0 && corepack enable
WORKDIR /src/web
# pnpm-workspace.yaml is part of the install's input, not a convenience:
# pnpm 12 stopped reading package.json's `pnpm` field, so `overrides` — the
# security floors from #131 — live here now. Without it the image installs
# without them while the lockfile records them, and --frozen-lockfile refuses
# (ERR_PNPM_LOCKFILE_CONFIG_MISMATCH). It also carries onlyBuiltDependencies,
# which pnpm 12 makes fatal rather than a warning (#2402).
COPY web/package.json web/pnpm-lock.yaml web/pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY web/ ./
# Served at /changelog.md so the app can show what this build changed (#345).
COPY CHANGELOG.md ./static/changelog.md
RUN pnpm build

FROM --platform=$BUILDPLATFORM golang:1.27-alpine@sha256:70bd7ddea8b6cbe5d6943cde279d6b67feb10cc924fb9100d1d8757c1575b280 AS server
WORKDIR /src/server
COPY server/go.mod server/go.sum ./
RUN go mod download
COPY server/ ./
COPY --from=web /src/web/build ./webdist
ARG TARGETOS TARGETARCH
RUN --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -ldflags "-s -w" -o /wattroom .
# The mount points for the two things the server writes (#1730). A named
# volume takes its ownership from the image path it covers, and distroless
# has no /data — so without these the volume is created root:root, the
# non-root server cannot write a byte into it, and nothing says so: the
# container is healthy and the writes fail one at a time inside the handler
# that tried them. Made here because the final stage has no shell to mkdir with.
RUN mkdir -p /mountpoints/data/tracks /mountpoints/data/feedback

# House radio's records (scripts/house-radio.py): 379 MB of CC0 tracks kept
# out of git as a release asset, pinned by checksum like every base image. A
# stage of its own, so the layer stays cached until the records change.
FROM --platform=$BUILDPLATFORM golang:1.27-alpine@sha256:70bd7ddea8b6cbe5d6943cde279d6b67feb10cc924fb9100d1d8757c1575b280 AS radio
ADD --checksum=sha256:b7888b95ea4c3141a0b5af8c135112bbf5dfbff301db4a8511cf30c0dc49da45 \
    https://github.com/natrontech/wattroom/releases/download/house-radio-2/house-radio.tar /radio.tar
RUN mkdir /radio && tar -xf /radio.tar -C /radio

FROM gcr.io/distroless/static-debian12:nonroot@sha256:afa5c872c891853ca7fcf1f12c3edb23f7eeef36189728842dd51042ff57f7ab
COPY --from=server /wattroom /wattroom
COPY --from=radio /radio /radio
# 65532 is distroless's `nonroot`, the uid this image runs as.
COPY --from=server --chown=65532:65532 /mountpoints/data /data
# ARG lives here so a new SHA only rebuilds this free stage, not the Go compile.
ARG BUILD_SHA=dev
ARG BUILD_VERSION=dev
ENV WATTROOM_BUILD_SHA=$BUILD_SHA
ENV WATTROOM_VERSION=$BUILD_VERSION
ENV WATTROOM_ADDR=:8080
ENV WATTROOM_RADIO_DIR=/radio
EXPOSE 8080
ENTRYPOINT ["/wattroom"]
