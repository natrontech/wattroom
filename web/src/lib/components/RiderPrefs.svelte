<script lang="ts">
	// The rider's own settings for a crew (#1100, #2453), theirs alone: notify
	// and the weekly board. Saves through the rider's own endpoint, so an owner
	// editing the crew never touches them. `path` is that endpoint.
	import { api } from '#lib/api.ts';
	import { toasts } from '#lib/toast.svelte.ts';
	import type { RiderPrefs } from '#lib/crew-types.ts';

	let {
		path,
		me,
		boardEnabled = false,
	}: {
		path: string;
		me?: RiderPrefs;
		boardEnabled?: boolean;
	} = $props();

	let notify = $state(true);
	let onBoard = $state(true);
	let saving = $state(false);
	// What the server last confirmed — the parent's snapshot to start with,
	// then every save that came back OK (#2163). The rollback below used to
	// read `me`, which only a re-read of the whole crew refreshes: turn Notify
	// off (it saves), then let the board switch fail, and BOTH went back to a
	// snapshot taken before the first change. The promise under the rollback
	// is that the switches never show a preference that did not save; reading
	// a stale snapshot broke it the other way round, by showing a saved one as
	// unsaved.
	// A plain `let`, deliberately: nothing renders it, and making it `$state`
	// put the effect below in a loop with itself
	// (`effect_update_depth_exceeded`) — which silently ate the save's whole
	// failure path, toast and all.
	let held: RiderPrefs = { notify: true, onBoard: true };
	$effect(() => {
		// What the server holds is the truth, on mount and on every re-read of
		// the crew (a lobby ping).
		held = { notify: me?.notify ?? true, onBoard: me?.onBoard ?? true };
		notify = held.notify;
		onBoard = held.onBoard;
	});

	// Whole object on every change: there is no partial shape to get wrong,
	// and the response is the truth we keep.
	async function savePrefs(next: Partial<RiderPrefs>) {
		saving = true;
		// `json`, never a raw `body` (#2163): api() sets the content type only
		// for `json`, and fetch defaults a string body to text/plain — which
		// httpx.DecodeStrict refuses outright, because a form-encodable type
		// is what a cross-site form can post without a preflight. So this
		// endpoint answered 400 to every press and NEITHER switch has ever
		// saved from this screen.
		const res = await api<RiderPrefs>(path, {
			method: 'PATCH',
			json: { notify, onBoard, ...next },
		});
		saving = false;
		if (res.ok) {
			held = { notify: res.data.notify, onBoard: res.data.onBoard };
			notify = held.notify;
			onBoard = held.onBoard;
		} else {
			// Back to what the server still holds — which includes whatever
			// saved a moment ago, not only what the page was loaded with.
			notify = held.notify;
			onBoard = held.onBoard;
			toasts.push(res.error.message, { tone: 'error' });
		}
	}
</script>

<!-- Two switches that save at once. The weekly board is why they exist: a
     crew-level switch answers "joining must not put you on a board", and
     leaves the same trap standing for everyone already inside when the owner
     turns it on (ADR-0036, amended). -->
<section>
	<h2 class="section-title">Your settings</h2>
	<div class="panel divide-frame mt-3 divide-y py-0">
		<div class="setting-row">
			<label
				for="crew-notify"
				class="min-w-0 cursor-pointer text-sm font-medium"
			>
				Email me about planned sessions
			</label>
			<input
				id="crew-notify"
				type="checkbox"
				class="switch"
				bind:checked={notify}
				onchange={() => savePrefs({ notify })}
				disabled={saving}
			/>
		</div>
		<!-- A choice about nothing while the crew keeps no board; a rider already
		     on it keeps the way off. -->
		{#if boardEnabled || me?.onBoard}
			<div class="setting-row">
				<label
					for="crew-board"
					class="min-w-0 cursor-pointer text-sm font-medium"
				>
					Show me on the weekly board
				</label>
				<input
					id="crew-board"
					type="checkbox"
					class="switch"
					bind:checked={onBoard}
					onchange={() => savePrefs({ onBoard })}
					disabled={saving}
				/>
			</div>
		{/if}
	</div>
	<a
		href="/settings/data"
		class="btn-link link-standalone mt-2 text-[13px] pointer-coarse:min-h-11"
	>
		Notifications for every crew
	</a>
</section>
