<script lang="ts">
	// A ride that never ended is a crash to offer back, not to silently keep
	// (#1057, split out of the ride screen). Self-contained: it reads its own
	// rides out of the buffer and hands failures up, because a ride-critical
	// error is the page's persistent status and never this card's own toast
	// (AGENTS.md — the rider is on a bike).
	import { apiBlob } from '#lib/api.ts';
	import { downloadBlob } from '#lib/download.ts';
	import { discardRide, refuseRide } from '#lib/ride/buffer.ts';
	import {
		canSave,
		confirmDiscard,
		exportFilename,
		exportPayload,
		recordedMinutes,
		resumeAt,
		uploadPayload,
		type RecoveredRide,
	} from '#lib/ride/recovered.ts';
	import { recoverableRides } from '#lib/ride/recoverable.svelte.ts';
	import { toastSaved, uploadRide } from '#lib/ride/save.ts';

	let {
		onError,
		onSaved,
	}: {
		onError: (message: string | null) => void;
		/** The ride is on the account now — the page drops its device copy. */
		onSaved?: (ride: RecoveredRide) => void;
	} = $props();

	// The signed-in rider's own, never the last rider's on this browser (#2805).
	const rides = recoverableRides();
	let busy = $state(false);
	// Refused by the server, so no Save is offered again (#4600). The seconds
	// stay: a refusal used to delete the only copy of a ride with them.
	let refused = $state<string[]>([]);

	// `forget` is also how a saved or exported ride leaves the card, so the ask
	// belongs on the Discard button and not in here (errors.md, #1493): by the
	// time download() and save() call it, the samples exist somewhere else.
	const forget = async (rideId: string) => {
		await discardRide(rideId);
		rides.drop(rideId);
	};

	async function discard(ride: RecoveredRide) {
		if (!(await confirmDiscard(ride))) return;
		await forget(ride.rideId);
	}

	async function download(ride: RecoveredRide) {
		busy = true;
		onError(null);
		try {
			const res = await apiBlob('/api/rides/export', {
				method: 'POST',
				json: exportPayload(ride),
			});
			if (!res.ok) throw new Error(res.error.message);
			downloadBlob(res.data.blob, exportFilename(ride));
			await forget(ride.rideId);
		} catch (cause) {
			onError(cause instanceof Error ? cause.message : String(cause));
		} finally {
			busy = false;
		}
	}

	async function save(ride: RecoveredRide) {
		const payload = uploadPayload(ride);
		if (!payload) return;
		busy = true;
		onError(null);
		const outcome = await uploadRide(payload);
		busy = false;
		if ('failure' in outcome) {
			if (!outcome.failure.final) {
				onError(outcome.failure.message);
				return;
			}
			// A refusal the server will repeat: its Save goes, and the ride
			// stays to download, until the rider discards it.
			refused = [...refused, ride.rideId];
			// And across reloads: the outbox never sends it again.
			await refuseRide(ride.rideId, outcome.failure.message);
			onError(
				`${outcome.failure.message} The ride is still here: download its .fit to keep it.`,
			);
			return;
		}
		await forget(ride.rideId);
		onSaved?.(ride);
		toastSaved(outcome.saved);
	}
</script>

{#each rides.all as ride (ride.rideId)}
	<div
		class="border-z4/40 bg-z4/10 mt-6 rounded-lg border px-4 py-3 text-left text-sm"
	>
		<p>
			Recovered an unfinished ride — {ride.workoutName},
			{new Date(ride.startedAt).toLocaleString()},
			{recordedMinutes(ride)} min recorded.
		</p>
		<div class="mt-2 flex gap-2">
			{#if canSave(ride) && !refused.includes(ride.rideId)}
				<button
					onclick={() => save(ride)}
					disabled={busy}
					class="btn btn-primary btn-xs"
				>
					Save to your account
				</button>
			{/if}
			<button
				onclick={() => download(ride)}
				disabled={busy}
				class="btn {canSave(ride) && !refused.includes(ride.rideId)
					? 'btn-secondary'
					: 'btn-primary'} btn-xs"
			>
				Download .fit
			</button>
			<button onclick={() => discard(ride)} class="btn btn-secondary btn-xs">
				Discard
			</button>
			<!-- A ride on a road carries on along it from where it stopped
			     (#3027) — a new ride from that metre; this one stays to save. -->
			{#if resumeAt(ride)}
				{@const at = resumeAt(ride)!}
				<a
					href="/ride?road={encodeURIComponent(at.routeId)}&from={Math.floor(
						at.m,
					)}"
					class="btn btn-secondary btn-xs"
				>
					Resume at km {(at.m / 1000).toFixed(1)}
				</a>
			{/if}
		</div>
	</div>
{/each}
