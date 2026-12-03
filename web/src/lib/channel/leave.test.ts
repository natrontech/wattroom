import { beforeEach, describe, expect, it, vi } from 'vitest';

type Address = { crew: string; home: string; training: string };

const mocks = vi.hoisted(() => ({
	goto: vi.fn(),
	leave: vi.fn(),
	leaveCall: vi.fn(),
	leaveSession: vi.fn(),
	pathname: '/',
	standing: false,
	current: null as { address: Address } | null,
	call: null as { address: Address } | null,
	session: null as { address: Address } | null,
}));
vi.mock('$app/navigation', () => ({ goto: mocks.goto }));
vi.mock('$app/state', () => ({
	page: {
		get url() {
			return new URL(`http://x${mocks.pathname}`);
		},
	},
}));
vi.mock('./connection.svelte', () => ({
	channelConnection: {
		get current() {
			return mocks.current;
		},
		get call() {
			return mocks.call;
		},
		get session() {
			return mocks.session;
		},
		onPlacePath: () => mocks.standing,
		// The real leave() drops the connection, address and all.
		leave: () => {
			mocks.leave();
			mocks.current = null;
		},
		leaveCall: () => {
			mocks.leaveCall();
			mocks.call = null;
		},
		leaveSession: () => {
			mocks.leaveSession();
			mocks.session = null;
		},
	},
}));

const { leaveCall, leaveChannel, leaveSession } = await import('./leave');

const lounge: Address = {
	crew: 'c1',
	home: '/crew/c1/v/ch1',
	training: '/crew/c1/v/ch1/training',
};

describe('leaveChannel', () => {
	beforeEach(() => {
		mocks.goto.mockReset();
		mocks.leave.mockReset();
		mocks.current = { address: lounge };
	});

	it('lands on the crew the channel belongs to, not on You (#2560)', () => {
		mocks.pathname = '/crew/c1/v/ch1';
		mocks.standing = true;
		leaveChannel();
		expect(mocks.leave).toHaveBeenCalledOnce();
		expect(mocks.goto).toHaveBeenCalledWith('/crew/c1', {
			replace: true,
		});
	});

	it('stays put on a page that is not the channel’s own', () => {
		mocks.pathname = '/messages';
		mocks.standing = false;
		leaveChannel();
		expect(mocks.leave).toHaveBeenCalledOnce();
		expect(mocks.goto).not.toHaveBeenCalled();
	});
});

describe('leaveCall', () => {
	beforeEach(() => {
		mocks.goto.mockReset();
		mocks.leave.mockReset();
		mocks.leaveCall.mockReset();
		mocks.call = { address: lounge };
		mocks.current = { address: lounge };
	});

	it('leaves the call and keeps the session ridden beside it', () => {
		// The session's page is a place too, but not the call's: the rider
		// stays on it, still riding.
		mocks.pathname = '/crew/c1/s/s1';
		mocks.standing = true;
		leaveCall();
		expect(mocks.leaveCall).toHaveBeenCalledOnce();
		expect(mocks.leave).not.toHaveBeenCalled();
		expect(mocks.goto).not.toHaveBeenCalled();
	});

	it('lands on the crew from the call’s own page', () => {
		mocks.pathname = '/crew/c1/v/ch1';
		leaveCall();
		expect(mocks.leaveCall).toHaveBeenCalledOnce();
		expect(mocks.goto).toHaveBeenCalledWith('/crew/c1', { replace: true });
	});

	it('leaves the session when there is no call', () => {
		mocks.call = null;
		mocks.pathname = '/messages';
		mocks.standing = false;
		leaveCall();
		expect(mocks.leaveCall).not.toHaveBeenCalled();
		expect(mocks.leave).toHaveBeenCalledOnce();
	});
});

describe('leaveSession', () => {
	const session: Address = {
		crew: 'c1',
		home: '/crew/c1/s/s1',
		training: '/crew/c1/s/s1',
	};
	beforeEach(() => {
		mocks.goto.mockReset();
		mocks.leaveSession.mockReset();
		mocks.call = { address: lounge };
		mocks.session = { address: session };
	});

	it('goes from the session’s page to the call’s', () => {
		mocks.pathname = '/crew/c1/s/s1';
		leaveSession();
		expect(mocks.leaveSession).toHaveBeenCalledOnce();
		expect(mocks.goto).toHaveBeenCalledWith('/crew/c1/v/ch1', {
			replace: true,
		});
	});

	it('lands on the crew with no call to go to', () => {
		mocks.call = null;
		mocks.pathname = '/crew/c1/s/s1';
		leaveSession();
		expect(mocks.goto).toHaveBeenCalledWith('/crew/c1', { replace: true });
	});

	it('stays on any other page', () => {
		mocks.pathname = '/crew/c1/v/ch1';
		leaveSession();
		expect(mocks.leaveSession).toHaveBeenCalledOnce();
		expect(mocks.goto).not.toHaveBeenCalled();
	});
});
