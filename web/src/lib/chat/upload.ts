import { api, type ApiResult } from '#lib/api.ts';

// shortcut: kept for the session, 2 MB each at most; drop the oldest if
// riders ever send dozens in one sitting.
const own = new Map<string, string>();

/** The rider's own copy of a picture they sent, so it is drawn and not read back. */
export const ownPicture = (id: string): string | undefined => own.get(id);

/**
 * A pasted image goes up first (#279, #285); the message then carries only
 * its id. One call for every surface that sends pictures — a text channel
 * and a DM — each with its own images endpoint.
 */
export async function uploadImage(
	path: string,
	image: Blob,
): Promise<ApiResult<{ id: string }>> {
	const res = await api<{ id: string }>(path, {
		method: 'POST',
		body: image,
		headers: { 'content-type': image.type },
	});
	if (res.ok) own.set(res.data.id, URL.createObjectURL(image));
	return res;
}
