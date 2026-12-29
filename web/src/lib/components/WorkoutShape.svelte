<script lang="ts">
	import { segmentsDuration } from '#lib/workout/engine.ts';
	import type { Segment } from '#lib/workout/types.ts';
	import { CEILING, ZONE_VAR, zoneOfSegment } from './zones';

	/**
	 * A workout as a silhouette: its blocks in the zone colours and nothing
	 * else. What a ride is recognised by in a list, and what leads Home. The
	 * graph with a line, a scale and a trace is IntervalGraph.
	 */
	let {
		segments,
		ftp,
		class: cls = '',
	}: { segments: Segment[]; ftp: number; class?: string } = $props();

	const total = $derived(segmentsDuration(segments));
	const ends = (seg: Segment): [number, number] => {
		if (seg.kind === 'sprint') return [CEILING, CEILING];
		if (seg.watts !== undefined) return [seg.watts / ftp, seg.watts / ftp];
		const from = seg.fromFraction ?? 0;
		return [from, seg.toFraction ?? from];
	};
	// FTP is always in the picture, so an easy hour sits low beside a hard one.
	const top = $derived(
		Math.min(CEILING, Math.max(1.05, ...segments.flatMap(ends))),
	);
	const y = (fraction: number) => 100 - (Math.min(fraction, top) / top) * 100;
</script>

<svg
	viewBox="0 0 {total || 1} 100"
	preserveAspectRatio="none"
	aria-hidden="true"
	class="block {cls}"
>
	{#each segments as seg, i (i)}
		{@const [from, to] = ends(seg)}
		{@const end = seg.startSeconds + seg.seconds}
		<polygon
			points="{seg.startSeconds},100 {seg.startSeconds},{y(from)} {end},{y(
				to,
			)} {end},100"
			style:fill={ZONE_VAR[zoneOfSegment(seg, ftp)] || 'var(--color-muted)'}
		/>
	{/each}
</svg>
