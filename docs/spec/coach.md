# Spec: Coach

Part of the product spec. [docs/SPEC.md](../SPEC.md) indexes every section and says which values change without an ADR.

## Coach connection

A rider connects Claude, or any MCP client, as a coach. The client reaches one endpoint, `POST /mcp`, as the rider, with one of two bearer tokens:

- **A connection**: the rider signs in to WattRoom from the client and allows it on the consent page (`/oauth/authorize`). This is the path Settings › Data shows first.
- **A personal token** (`wrt_`): minted on Settings › Data for a script or a tool that cannot sign in.

Both list on Settings › Data, are removed there, are swept by account recovery and are deleted with the account. Either reads; one the rider let plan also gets the write tools. The rider chooses on the consent page (**Let it plan**, on by default when the client asks for `write`) or when minting the token.

**Transport.** Streamable HTTP, JSON answers only: no SSE, no session, GET and DELETE answer 405. The server is dual-era. A request carrying 2026-07-28's per-request `_meta` is served statelessly by that revision, with its header checks (400, `-32020`), `server/discover` and cache hints. An `initialize` selects a legacy revision: 2025-11-25, 2025-06-18 or 2025-03-26. A version the server does not speak answers 400, `-32022`, with the list. An `Origin` header other than the app's own or a loopback one answers 403.

**Sign-in (OAuth 2.1).** The 401 from `/mcp` carries `WWW-Authenticate: Bearer resource_metadata="<origin>/.well-known/oauth-protected-resource/mcp", scope="read write"`, and `error="invalid_token"` when a token was sent, which a client refreshes on. WattRoom is its own authorization server, at `/.well-known/oauth-authorization-server`:

| | |
|---|---|
| Clients | Public only (`none`). A client names itself by a metadata document at an https `client_id` (CIMD), or registers (RFC 7591) |
| PKCE | S256, required; verifier 43 to 128 characters |
| Redirects | Exact match, or any port on `localhost`, `127.0.0.1` or `::1` with the same path. A registration may name https, or http to loopback, 1 to 10 of them |
| Scopes | `read`; `write` adds the write tools and implies `read`. No scope asks for both |
| Resource | `resource` (RFC 8707) must be `<origin>/mcp` or the origin |
| Authorization code | 5 min, single use, kept in memory |
| Access token (`wra_`) | 1 h |
| Refresh token (`wrr_`) | Rotates on every use; the connection lapses 90 days after its last use |
| Connections per rider | 10; a new one drops the least recently used |
| Metadata document | ≤ 5 KB, fetched through the guarded outbound client, kept 1 h |

The authorization response carries `iss` (RFC 9207). A client hands a token back at `/api/oauth/revoke` (RFC 7009). A new connection mails the rider, as a new personal token does.

**Ceilings.** 60 calls a minute per rider; 30 unauthenticated tries a minute per address; 20 registrations an hour and 60 token requests a minute per address; a tool call stops after 10 s.

**Errors.** The OAuth endpoints answer RFC 6749's `{error, error_description}`, which every client parses, instead of the app's `{error, message}`. A tool that refuses (a bad argument, a check the app made, a write on a reading connection) answers a tool error (`isError: true`) with the sentence, so the model can correct the call. An unknown tool is a protocol error, `-32602`.

**Privacy.** A coach reads the rider's own data and what their crews already share with them. A ride or a plan on a route reaches it as `Route ride` with the route's km and climbing: never the route's name, its id, its shape or the ride's own metres. A workout that rides a road is refused on every write. Heart-rate samples and Strava data never reach it.

## Coach tools

Every tool sets all four annotations. Reads are read-only and idempotent; writes are additive (not destructive, not idempotent). None is open-world.

| Tool | Scope | What it does |
|---|---|---|
| `get_progression` | read | FTP and its trend, 20-min best, power-curve bests (30 d, 90 d, all time), category, W/kg, training load and form, today's suggestion |
| `list_rides` | read | Rides newest first, 1 to 200 a page (30 by default), with a `nextBefore`/`nextBeforeId` cursor |
| `get_schedule` | read | The rider's own planned days from yesterday, their crews, and every crew session from now on |
| `create_workout` | write | Saves a workout (Workout JSON) to the rider's shelf; the shelf holds 200 |
| `plan_workout` | write | Puts a shelf workout on a day of the rider's own plan, today to three months out, 100 days at most |
| `schedule_workout` | write | Plans a crew session in the rider's name, now to three months out; the crew is mailed |

A write runs the app's own handler as the rider, so its checks, ceilings and mails are the ones a click gets. What a coach creates shows in WattRoom at once, and the rider removes it there.
