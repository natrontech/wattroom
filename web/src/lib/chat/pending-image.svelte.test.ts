import { beforeEach, describe, expect, it, vi } from 'vitest';

let shrinking: ((blob: Blob | null) => void)[] = [];
vi.mock('#lib/chat/media.ts', () => ({
	compressImage: () => new Promise((resolve) => shrinking.push(resolve)),
}));

const { createPendingImage } = await import('./pending-image.svelte');

const settle = () => new Promise((r) => setTimeout(r, 0));
const file = (name: string, type: string) => new File(['x'], name, { type });

describe('createPendingImage', () => {
	beforeEach(() => void (shrinking = []));

	it('holds the picture picked last, however long the first takes', async () => {
		const picture = createPendingImage();
		picture.pick(file('first.jpg', 'image/jpeg'));
		picture.pick(file('second.jpg', 'image/jpeg'));
		expect(picture.reading).toBe(true);
		const [first, second] = [new Blob(['1']), new Blob(['2'])];
		shrinking[1](second);
		await settle();
		shrinking[0](first);
		await settle();
		expect(picture.current?.blob).toBe(second);
		expect(picture.reading).toBe(false);
	});

	it('takes nothing back in after it was cleared', async () => {
		const picture = createPendingImage();
		picture.pick(file('a.jpg', 'image/jpeg'));
		picture.clear();
		shrinking[0](new Blob(['1']));
		await settle();
		expect(picture.current).toBeNull();
	});

	it('says why a file cannot go', async () => {
		const picture = createPendingImage();
		picture.pick(file('notes.pdf', 'application/pdf'));
		expect(picture.problem).toMatch(/Only pictures/);
		picture.pick(file('big.gif', 'image/gif'));
		expect(picture.problem).toBeNull();
		shrinking[0](null);
		await settle();
		expect(picture.problem).toMatch(/over 2 MB/);
		picture.pick(file('odd.jpg', 'image/jpeg'));
		shrinking[1](null);
		await settle();
		expect(picture.problem).toMatch(/cannot be read/);
	});
});
