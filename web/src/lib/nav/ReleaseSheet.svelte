<script lang="ts">
	// What a release brought (#2588), opened from the update row — the sheet
	// that replaced Home's what's-new panel, which nobody saw once WattRoom
	// started in your crew. Opened by the rider, never by itself: ux.md, a
	// changelog is never worth interrupting an interval for.
	//
	// The first new thing is the headline, said large, with the rest of its
	// entry under it. The releases that landed while you were away open in
	// place.
	import { page } from '$app/state';
	import { withBack } from '#lib/back-link.ts';
	import Modal from '#lib/components/Modal.svelte';
	import MessageText from '#lib/chat/MessageText.svelte';
	import { changelog } from '#lib/changelog.svelte.ts';
	import { headline, type Release } from '#lib/changelog.ts';
	import type { ReleaseAction } from '#lib/release-actions.ts';
	import Fold from './Fold.svelte';
	import ReleaseNotes, { said } from './ReleaseNotes.svelte';
	import X from '@lucide/svelte/icons/x';

	let { onclose }: { onclose: () => void } = $props();

	const release = $derived(
		changelog.unseen ??
			changelog.releases?.find((r) => r.version === changelog.version) ??
			null,
	);
	const entries = (r: Release) => r.sections.flatMap((s) => s.items);
	const sections = $derived(
		(release?.sections ?? []).filter((s) => s.items.length),
	);
	const lead = $derived(sections[0] && said(sections[0].items[0]));
	const leadRest = $derived(lead?.slice(headline(lead).length).trim());
	/** Everything but the headline entry. */
	const others = $derived(
		sections
			.map((s, i) => (i ? s : { ...s, items: s.items.slice(1) }))
			.filter((s) => s.items.length),
	);
	const day = (iso: string | null) =>
		iso
			? new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, {
					day: 'numeric',
					month: 'long',
				})
			: '';

	// A tapped action stays put, disabled, saying what it did. Letting it
	// vanish under the finger reads as a misfire.
	let done = $state(new Set<string>());
	function apply(action: ReleaseAction) {
		action.run();
		done = new Set(done).add(action.id);
	}

	function gotIt() {
		changelog.dismiss();
		onclose();
	}
</script>

<Modal label="What's new" {onclose} placement="right" class="max-w-lg">
	{#if release}
		<div class="flex min-h-full flex-col">
			<div class="flex items-start justify-between gap-4 px-5 pt-5 sm:px-8">
				<div class="pt-1">
					<h2 class="page-title-sm">What's new</h2>
					<p class="page-sub">
						{release.version} · {day(release.date)}{release.version ===
						changelog.version
							? ' · Running now'
							: ''}
					</p>
				</div>
				<button
					type="button"
					onclick={onclose}
					class="icon-btn icon-btn-lg btn-ghost -mr-2"
					aria-label="close"
				>
					<X size={18} />
				</button>
			</div>

			<div class="flex-1 space-y-7 px-5 pt-7 pb-8 sm:px-8">
				{#if lead}
					<section>
						<p class="text-xl leading-snug font-semibold tracking-tight">
							<MessageText text={headline(lead)} preview={false} />
						</p>
						{#if leadRest}
							<p class="text-muted mt-2 leading-relaxed">
								<MessageText text={leadRest} preview={false} />
							</p>
						{/if}
					</section>
				{/if}

				{#each changelog.actions as action (action.id)}
					<div class="flex flex-wrap items-center gap-3">
						<p class="text-muted min-w-40 flex-1 text-sm">{action.note}</p>
						<button
							class="btn btn-secondary"
							disabled={done.has(action.id)}
							onclick={() => apply(action)}
						>
							{done.has(action.id) ? action.done() : action.label()}
						</button>
					</div>
				{/each}

				{#if others.length}
					<div class="border-frame border-t pt-6">
						<ReleaseNotes sections={others} limit={5} />
					</div>
				{/if}

				{#if changelog.skipped.length}
					<section class="border-frame border-t pt-6">
						<h3 class="eyebrow">While you were away</h3>
						<div class="divide-frame mt-1 divide-y">
							{#each changelog.skipped as earlier (earlier.version)}
								<Fold class="gap-3">
									{#snippet summary()}
										<span class="w-20 shrink-0 font-medium tabular-nums">
											{earlier.version}
										</span>
										<span class="text-muted min-w-0 flex-1 truncate">
											{headline(said(entries(earlier)[0] ?? ''))}
										</span>
									{/snippet}
									<div class="py-3 pl-4">
										<ReleaseNotes sections={earlier.sections} />
									</div>
								</Fold>
							{/each}
						</div>
					</section>
				{/if}
			</div>

			<div
				class="border-frame bg-surface sticky bottom-0 flex items-center justify-between border-t px-5 py-4 sm:px-8"
			>
				<a
					href={withBack('/whats-new', page.url.pathname + page.url.search)}
					onclick={onclose}
					class="btn-link text-sm"
				>
					All releases
				</a>
				<button type="button" onclick={gotIt} class="btn btn-primary btn-lg">
					Got it
				</button>
			</div>
		</div>
	{/if}
</Modal>
