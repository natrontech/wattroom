// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

let fetches = 0;
vi.mock('#lib/api.ts', () => ({
	api: async () => {
		fetches += 1;
		return { ok: true, data: { crews: [] } };
	},
}));
// The lobby socket by hand: what the page sends, and frames the hub sends.
let socket: FakeSocket | null = null;
class FakeSocket {
	static CONNECTING = 0;
	static OPEN = 1;
	onopen: (() => void) | null = null;
	onmessage: ((event: { data: string }) => void) | null = null;
	onclose: (() => void) | null = null;
	readyState = 0;
	sent: unknown[] = [];
	constructor() {
		socket = this;
	}
	open() {
		this.readyState = 1;
		this.onopen?.();
	}
	send(data: string) {
		this.sent.push(JSON.parse(data));
	}
	close() {
		this.readyState = 3;
	}
}
vi.stubGlobal('WebSocket', FakeSocket);

const { presence } = await import('#lib/presence.svelte.ts');
const { REFUSAL_MS, riderLane } = await import('#lib/rider-lane.svelte.ts');

describe('the rider’s lane on the lobby socket (#4425)', () => {
	afterEach(() => {
		presence.stop();
	});

	// What the screen said about its ride, without the looking lines.
	const rides = () => socket!.sent.filter((m) => !('looking' in (m as object)));

	it('says what this screen rides on every open, and on a change only', () => {
		presence.start();
		socket!.open();
		expect(rides()).toEqual([{ ride: { riding: false, tab: '', device: '' } }]);
		riderLane.claimRide(true, 'tab-1', 'desktop');
		riderLane.claimRide(true, 'tab-1', 'desktop');
		expect(rides()).toHaveLength(2);

		// A reconnect is a fresh socket to the hub: the claim goes again.
		presence.stop();
		presence.start();
		socket!.open();
		expect(rides()).toEqual([
			{ ride: { riding: true, tab: 'tab-1', device: 'desktop' } },
		]);
		riderLane.claimRide(false, 'tab-1', 'desktop');
	});

	// Web Push holds off while any screen shows WattRoom (server/internal/push).
	it('says whether WattRoom is in view on open and on every change', () => {
		presence.start();
		socket!.open();
		const looking = () =>
			socket!.sent.filter((m) => 'looking' in (m as object));
		expect(looking()).toEqual([{ looking: true }]);
		const hidden = vi
			.spyOn(document, 'visibilityState', 'get')
			.mockReturnValue('hidden');
		document.dispatchEvent(new Event('visibilitychange'));
		hidden.mockRestore();
		document.dispatchEvent(new Event('visibilitychange'));
		expect(looking()).toEqual([
			{ looking: true },
			{ looking: false },
			{ looking: true },
		]);
	});

	it('takes the lane’s frames off the ping path, and pings still re-fetch', async () => {
		presence.start();
		socket!.open();
		// start()'s read, and the one more the open asked for when the ping
		// window closes (#4565).
		await new Promise((resolve) => setTimeout(resolve, 600));
		fetches = 0;

		socket!.onmessage?.({
			data: JSON.stringify({ ride: { device: 'desktop' } }),
		});
		socket!.onmessage?.({
			data: JSON.stringify({ gear: { label: '+1', atEnd: false } }),
		});
		expect(fetches).toBe(0);
		expect(riderLane.elsewhere).toBe('desktop');
		expect(riderLane.gear?.label).toBe('+1');

		socket!.onmessage?.({ data: JSON.stringify({}) });
		expect(fetches).toBe(1);

		// The ride ended: its answers go with it.
		socket!.onmessage?.({ data: JSON.stringify({ ride: { device: '' } }) });
		expect(riderLane.elsewhere).toBe('');
		expect(riderLane.gear).toBeNull();
	});

	it('hands a press from the phone to the riding screen', () => {
		presence.start();
		socket!.open();
		const heard: string[] = [];
		const off = riderLane.onRemote((cmd) => heard.push(cmd.action));
		socket!.onmessage?.({
			data: JSON.stringify({ remote: { action: 'view-flat' } }),
		});
		off();
		socket!.onmessage?.({
			data: JSON.stringify({ remote: { action: 'view-map' } }),
		});
		expect(heard).toEqual(['view-flat']);
	});

	// A phone that lost its network sent Pause into a dead socket: nothing said
	// so, and the ride paused whenever the network came back.
	it('is down from the moment the network goes until a new socket opens', () => {
		presence.start();
		expect(riderLane.down).toBe(false);
		socket!.open();
		const dead = socket!;

		window.dispatchEvent(new Event('offline'));
		expect(riderLane.down).toBe(true);
		const sent = dead.sent.length;
		riderLane.sendRemote('pause');
		expect(dead.sent).toHaveLength(sent);

		// The dead socket's late close is not a second drop.
		expect(socket).not.toBe(dead);
		socket!.open();
		dead.onclose?.();
		expect(riderLane.down).toBe(false);
		riderLane.sendRemote('pause');
		expect(socket!.sent).toContainEqual({ remote: { action: 'pause' } });
	});

	it('replaces a dial that hung while the network was away', () => {
		presence.start();
		socket!.open();
		window.dispatchEvent(new Event('offline'));
		const hung = socket!;
		window.dispatchEvent(new Event('online'));
		expect(socket).not.toBe(hung);
		socket!.open();
		expect(riderLane.down).toBe(false);
		// A socket that is open stays.
		const open = socket;
		window.dispatchEvent(new Event('online'));
		expect(socket).toBe(open);
	});

	// A phone that slept: its socket is dead and the browser still says open.
	it('dials afresh when asked, and the dead socket’s close is no second drop', () => {
		presence.start();
		socket!.open();
		const dead = socket!;
		riderLane.redial();
		expect(riderLane.down).toBe(true);
		expect(socket).not.toBe(dead);
		socket!.open();
		dead.onclose?.();
		expect(riderLane.down).toBe(false);
	});

	it('keeps a refusal up long enough to read, whatever answers after it', () => {
		vi.useFakeTimers();
		const hear = (frame: object) =>
			socket!.onmessage?.({ data: JSON.stringify(frame) });
		presence.start();
		socket!.open();
		hear({ error: { code: 'remote_conflict', message: 'No ride.' } });
		hear({ gear: { label: '+1', atEnd: false } });
		expect(riderLane.remoteRefusal).toBe('No ride.');
		vi.advanceTimersByTime(REFUSAL_MS);
		expect(riderLane.remoteRefusal).toBeNull();
		vi.useRealTimers();
	});

	it('is down when the server closes the socket', () => {
		presence.start();
		socket!.open();
		socket!.onclose?.();
		expect(riderLane.down).toBe(true);
	});
});
