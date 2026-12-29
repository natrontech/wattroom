import { compressImage } from '#lib/chat/media.ts';

/**
 * A picture waiting on the send button (#279): paste, drop or pick a file,
 * see it, send it. One holder for every composer that sends pictures, a text
 * channel's and a DM's. The composer owns the field; this owns the picture.
 */
export function createPendingImage() {
	let current = $state.raw<{ blob: Blob; preview: string } | null>(null);
	let reading = $state(false);
	let problem = $state<string | null>(null);
	// Two picks in a row: the second is the one meant, however long the first
	// takes to shrink.
	let picked = 0;

	function clear() {
		picked += 1;
		if (current) URL.revokeObjectURL(current.preview);
		current = null;
		reading = false;
		problem = null;
	}

	async function hold(file: File | null | undefined) {
		if (!file) return;
		if (!file.type.startsWith('image/')) {
			problem = 'Only pictures can be sent here.';
			return;
		}
		clear();
		const mine = picked;
		reading = true;
		const blob = await compressImage(file);
		if (mine !== picked) return;
		reading = false;
		if (blob) current = { blob, preview: URL.createObjectURL(blob) };
		else
			problem =
				file.type === 'image/gif'
					? 'That GIF is over 2 MB. Pick a smaller one.'
					: 'That picture cannot be read. Try a JPEG or a PNG.';
	}

	const pictureIn = (items: DataTransfer | null) =>
		Array.from(items?.files ?? [])[0];

	return {
		get current() {
			return current;
		},
		/** Being read and shrunk: a phone's photo takes a moment. */
		get reading() {
			return reading;
		},
		/** Why there is no picture, when the last one could not be taken. */
		get problem() {
			return problem;
		},
		/** A paste with a picture on the clipboard; text pastes stay the input's business. */
		paste(e: ClipboardEvent) {
			const file = pictureIn(e.clipboardData);
			if (!file?.type.startsWith('image/')) return;
			e.preventDefault();
			void hold(file);
		},
		/** A file dropped on the thread. */
		drop(e: DragEvent) {
			const file = pictureIn(e.dataTransfer);
			if (!file) return;
			e.preventDefault();
			void hold(file);
		},
		/** A file the rider picked. */
		pick(file: File | null | undefined) {
			void hold(file);
		},
		clear,
	};
}
