import { describe, expect, it } from 'vitest';
import { legible } from '#lib/lounge/draw-rider.ts';
import * as THREE from 'three';
import { TURNS, halved, leanOf, turnFrom } from './rider-sprite';

describe('which turn a camera sees', () => {
	it('keeps one side straight behind and ahead, as the camera sways across', () => {
		// Heading +z; the camera a step either side of the rider's line.
		for (const dz of [10, -10]) {
			const left = turnFrom(0, -0.4, dz);
			const right = turnFrom(0, 0.4, dz);
			expect(left.turn).toBe(right.turn);
			expect(left.flip).toBe(false);
			expect(right.flip).toBe(false);
		}
		expect(turnFrom(0, 0.4, 10).turn).toBe(0);
		expect(turnFrom(0, 0.4, -10).turn).toBe(TURNS.length - 1);
	});
	it('mirrors a rider seen from their other side', () => {
		const a = turnFrom(0, 10, 0.1);
		const b = turnFrom(0, -10, 0.1);
		expect(a.turn).toBe(4);
		expect(b.turn).toBe(4);
		expect(a.flip).not.toBe(b.flip);
	});
});

describe('how a slope tips a rider on the screen', () => {
	const lean = (grade: number, x: number, z: number) => {
		const rider = new THREE.Object3D();
		rider.rotation.x = -Math.atan(grade); // riding +z
		const camera = new THREE.PerspectiveCamera(50, 2, 1, 100);
		camera.position.set(x, 0, z);
		camera.lookAt(0, 0, 0);
		camera.updateMatrixWorld();
		return leanOf(rider, new THREE.Vector3(), camera);
	};
	it('stands both wheels on it from either side, and leaves them level on the flat', () => {
		// Seen from +x the rider goes left on the screen: a climb tips them clockwise.
		expect(lean(0.1, 8, 0)).toBeCloseTo(-Math.atan(0.1), 3);
		expect(lean(0.1, -8, 0)).toBeCloseTo(Math.atan(0.1), 3);
		expect(lean(0, 8, 0)).toBeCloseTo(0, 6);
	});
	it('tips nobody seen from behind', () => {
		expect(lean(0.1, 0, -8)).toBeCloseTo(0, 6);
	});
});

const INK = [8, 1, 15] as const;
const pixels = (rows: (number[] | null)[]): Uint8ClampedArray => {
	const out = new Uint8ClampedArray(rows.length * 4);
	rows.forEach((c, i) => {
		if (c) out.set([...c, 255], i * 4);
	});
	return out;
};

describe('legs on a dark road', () => {
	it('lifts dark trousers, and leaves bright ones alone', () => {
		expect(legible('#3a78c8')).toBe('#3a78c8');
		const lifted = parseInt(legible('#120a22').slice(1), 16);
		expect((lifted >> 16) & 255).toBeGreaterThan(0x12);
		expect(lifted & 255).toBeGreaterThan(0x22);
	});
});

describe('a sprite further off', () => {
	it('keeps a colour over its outline', () => {
		const red = [200, 10, 10];
		const out = halved(pixels([[...INK], red, [...INK], [...INK]]), 2, 2, INK);
		expect([...out]).toEqual([200, 10, 10, 255]);
	});
	it('never blends two colours', () => {
		const out = halved(
			pixels([[200, 10, 10], [200, 10, 10], [10, 10, 200], null]),
			2,
			2,
			INK,
		);
		expect([...out]).toEqual([200, 10, 10, 255]);
	});
	it('keeps an outline that is all there is', () => {
		const out = halved(pixels([[...INK], [...INK], null, null]), 2, 2, INK);
		expect([...out]).toEqual([...INK, 255]);
	});
	it('lets a mostly empty block go', () => {
		const out = halved(pixels([[9, 9, 9], null, null, null]), 2, 2, INK);
		expect(out[3]).toBe(0);
	});
});
