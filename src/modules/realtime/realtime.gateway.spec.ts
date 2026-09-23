import { ProjectCode } from '../../common/enums/project-code.enum';
import { AnalyticsEventType } from '../../common/enums/analytics-event-type.enum';
import { UserStatus } from '../../common/enums/user-status.enum';
import { CmsUpdateAction } from './cms-update-action.enum';
import { RealtimeGateway, SUBSCRIBE_RATE_LIMIT_MS } from './realtime.gateway';

const NOW_UNIX_SECONDS = 1_800_000_000;

function buildClient(options?: { token?: string }) {
  return {
    id: `socket-${Math.random().toString(36).slice(2)}`,
    connected: true,
    join: jest.fn().mockResolvedValue(undefined),
    leave: jest.fn().mockResolvedValue(undefined),
    disconnect: jest.fn(),
    handshake: {
      auth: options?.token ? { token: options.token } : {},
      headers: {},
    },
  };
}

describe('RealtimeGateway', () => {
  let gateway: RealtimeGateway;
  let client: ReturnType<typeof buildClient>;
  let emit: jest.Mock;
  let to: jest.Mock;
  let verify: jest.Mock;
  let findOne: jest.Mock;

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(NOW_UNIX_SECONDS * 1000);

    verify = jest
      .fn()
      .mockReturnValue({ sub: 'user-1', exp: NOW_UNIX_SECONDS + 3600 });
    findOne = jest
      .fn()
      .mockResolvedValue({ id: 'user-1', status: UserStatus.ACTIVE });

    gateway = new RealtimeGateway({ verify } as never, { findOne } as never);
    client = buildClient({ token: 'valid-token' });

    emit = jest.fn();
    to = jest.fn().mockReturnValue({ emit });

    // @ts-expect-error: private field set for testing without a real Socket.IO server
    gateway.server = { to };
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('cms:subscribe', () => {
    it('joins cms:WASH for project WASH', () => {
      const ack = gateway.handleCmsSubscribe(client as never, {
        project: 'WASH',
      });

      expect(client.join).toHaveBeenCalledWith('cms:WASH');
      expect(ack).toEqual({ ok: true, room: 'cms:WASH' });
    });

    it('joins cms:WATER for project WATER', () => {
      const ack = gateway.handleCmsSubscribe(client as never, {
        project: 'WATER',
      });

      expect(client.join).toHaveBeenCalledWith('cms:WATER');
      expect(ack).toEqual({ ok: true, room: 'cms:WATER' });
    });

    it('rejects an unknown project value', () => {
      const ack = gateway.handleCmsSubscribe(client as never, {
        project: 'GLOBAL',
      });

      expect(client.join).not.toHaveBeenCalled();
      expect(ack).toEqual({ ok: false, error: 'Unknown or missing project' });
    });

    it('rejects an arbitrary room name instead of a project', () => {
      const ack = gateway.handleCmsSubscribe(client as never, {
        // @ts-expect-error: simulating a malicious/incorrect payload
        room: 'cms:WASH',
      });

      expect(client.join).not.toHaveBeenCalled();
      expect(ack).toEqual({ ok: false, error: 'Unknown or missing project' });
    });

    it('rejects a missing project', () => {
      const ack = gateway.handleCmsSubscribe(client as never, {});

      expect(client.join).not.toHaveBeenCalled();
      expect(ack.ok).toBe(false);
    });
  });

  describe('cms:unsubscribe', () => {
    it('leaves cms:WASH for project WASH', () => {
      const ack = gateway.handleCmsUnsubscribe(client as never, {
        project: 'WASH',
      });

      expect(client.leave).toHaveBeenCalledWith('cms:WASH');
      expect(ack).toEqual({ ok: true, room: 'cms:WASH' });
    });

    it('rejects an unknown project value', () => {
      const ack = gateway.handleCmsUnsubscribe(client as never, {
        project: 'NOPE',
      });

      expect(client.leave).not.toHaveBeenCalled();
      expect(ack.ok).toBe(false);
    });
  });

  describe('emitCmsUpdated', () => {
    it('emits cms:updated only to the matching project room', () => {
      gateway.emitCmsUpdated({
        project: ProjectCode.WASH,
        sectionId: 'section-1',
        action: CmsUpdateAction.PUBLISHED,
      });

      expect(to).toHaveBeenCalledWith('cms:WASH');
      expect(to).not.toHaveBeenCalledWith('cms:WATER');
      expect(emit).toHaveBeenCalledWith('cms:updated', {
        project: ProjectCode.WASH,
        sectionId: 'section-1',
        action: CmsUpdateAction.PUBLISHED,
      });
    });

    it('sends a payload containing only the expected safe fields', () => {
      gateway.emitCmsUpdated({
        project: ProjectCode.WATER,
        sectionId: 'section-2',
        action: CmsUpdateAction.UPDATED,
      });

      const [, payload] = emit.mock.calls[0] as [string, object];
      expect(Object.keys(payload).sort()).toEqual(
        ['action', 'project', 'sectionId'].sort(),
      );
    });

    it('does not throw when the underlying broadcast fails', () => {
      to.mockImplementationOnce(() => {
        throw new Error('boom');
      });

      expect(() =>
        gateway.emitCmsUpdated({
          project: ProjectCode.WASH,
          sectionId: 'section-1',
          action: CmsUpdateAction.HIDDEN,
        }),
      ).not.toThrow();
    });
  });

  describe('analytics:subscribe', () => {
    it('joins analytics:WASH for project WASH', async () => {
      const ack = await gateway.handleAnalyticsSubscribe(client as never, {
        project: 'WASH',
      });

      expect(findOne).toHaveBeenCalledWith({ where: { id: 'user-1' } });
      expect(client.join).toHaveBeenCalledWith('analytics:WASH');
      expect(ack).toEqual({ ok: true, room: 'analytics:WASH' });
    });

    it('rejects an unknown project value', async () => {
      const ack = await gateway.handleAnalyticsSubscribe(client as never, {
        project: 'GLOBAL',
      });

      expect(client.join).not.toHaveBeenCalled();
      expect(ack).toEqual({ ok: false, error: 'Unknown or missing project' });
    });

    it('re-subscribing to an already-joined room short-circuits without redoing the DB-backed authorization check', async () => {
      await gateway.handleAnalyticsSubscribe(client as never, {
        project: 'WASH',
      });
      findOne.mockClear();

      const ack = await gateway.handleAnalyticsSubscribe(client as never, {
        project: 'WASH',
      });

      expect(findOne).not.toHaveBeenCalled();
      expect(ack).toEqual({ ok: true, room: 'analytics:WASH' });
    });

    it('rate-limits repeated subscription attempts at the same room within the cooldown window', async () => {
      const ack1 = await gateway.handleAnalyticsSubscribe(client as never, {
        project: 'WASH',
      });
      // Simulate an unauthorized client hammering the same room — never
      // gets tracked as subscribed, so the dedup short-circuit above can't
      // help; the rate limit is what has to stop it.
      findOne.mockResolvedValue(null);
      gateway.handleAnalyticsUnsubscribe(client as never, {
        project: 'WASH',
      });
      findOne.mockClear();

      const ack2 = await gateway.handleAnalyticsSubscribe(client as never, {
        project: 'WASH',
      });

      expect(ack1).toEqual({ ok: true, room: 'analytics:WASH' });
      expect(ack2).toEqual({
        ok: false,
        error: 'Too many subscription attempts',
      });
      expect(findOne).not.toHaveBeenCalled();
    });

    it('allows a subscription attempt again once the rate-limit cooldown has elapsed', async () => {
      await gateway.handleAnalyticsSubscribe(client as never, {
        project: 'WASH',
      });
      gateway.handleAnalyticsUnsubscribe(client as never, {
        project: 'WASH',
      });
      findOne.mockClear();

      jest.advanceTimersByTime(SUBSCRIBE_RATE_LIMIT_MS);

      const ack = await gateway.handleAnalyticsSubscribe(client as never, {
        project: 'WASH',
      });

      expect(findOne).toHaveBeenCalledTimes(1);
      expect(ack).toEqual({ ok: true, room: 'analytics:WASH' });
    });

    it('does not rate-limit a legitimate subscription to a different project room', async () => {
      const ackWash = await gateway.handleAnalyticsSubscribe(client as never, {
        project: 'WASH',
      });
      const ackWater = await gateway.handleAnalyticsSubscribe(client as never, {
        project: 'WATER',
      });

      expect(ackWash).toEqual({ ok: true, room: 'analytics:WASH' });
      expect(ackWater).toEqual({ ok: true, room: 'analytics:WATER' });
    });

    it('rejects a subscription with no token', async () => {
      const unauthenticatedClient = buildClient();

      const ack = await gateway.handleAnalyticsSubscribe(
        unauthenticatedClient as never,
        { project: 'WASH' },
      );

      expect(unauthenticatedClient.join).not.toHaveBeenCalled();
      expect(verify).not.toHaveBeenCalled();
      expect(ack).toEqual({ ok: false, error: 'Unauthorized' });
    });

    it('rejects a subscription with an invalid or expired token', async () => {
      verify.mockImplementationOnce(() => {
        throw new Error('jwt expired');
      });
      const invalidClient = buildClient({ token: 'expired-token' });

      const ack = await gateway.handleAnalyticsSubscribe(
        invalidClient as never,
        { project: 'WASH' },
      );

      expect(invalidClient.join).not.toHaveBeenCalled();
      expect(ack).toEqual({ ok: false, error: 'Unauthorized' });
    });

    it('rejects a subscription for a disabled account, even with a validly signed token', async () => {
      findOne.mockResolvedValueOnce({
        id: 'user-1',
        status: UserStatus.DISABLED,
      });

      const ack = await gateway.handleAnalyticsSubscribe(client as never, {
        project: 'WASH',
      });

      expect(client.join).not.toHaveBeenCalled();
      expect(ack).toEqual({ ok: false, error: 'Unauthorized' });
    });

    it('rejects a subscription for an account that no longer exists', async () => {
      findOne.mockResolvedValueOnce(null);

      const ack = await gateway.handleAnalyticsSubscribe(client as never, {
        project: 'WASH',
      });

      expect(client.join).not.toHaveBeenCalled();
      expect(ack).toEqual({ ok: false, error: 'Unauthorized' });
    });

    it('does not join or schedule timers when the socket disconnects while authorization is still pending', async () => {
      let resolveFindOne!: (user: { id: string; status: UserStatus }) => void;
      findOne.mockReturnValueOnce(
        new Promise((resolve) => {
          resolveFindOne = resolve;
        }),
      );

      const subscribePromise = gateway.handleAnalyticsSubscribe(
        client as never,
        { project: 'WASH' },
      );

      // Simulate the socket disconnecting while the DB lookup is in flight.
      client.connected = false;
      resolveFindOne({ id: 'user-1', status: UserStatus.ACTIVE });

      const ack = await subscribePromise;

      expect(client.join).not.toHaveBeenCalled();
      expect(ack).toEqual({ ok: false, error: 'Disconnected' });

      // No timers should have been scheduled for this (now-gone) socket.
      client.disconnect.mockClear();
      await jest.advanceTimersByTimeAsync(3600 * 1000);
      expect(client.disconnect).not.toHaveBeenCalled();
    });

    it('does not join the room if the client unsubscribes while authorization is still pending', async () => {
      let resolveFindOne!: (user: { id: string; status: UserStatus }) => void;
      findOne.mockReturnValueOnce(
        new Promise((resolve) => {
          resolveFindOne = resolve;
        }),
      );

      const subscribePromise = gateway.handleAnalyticsSubscribe(
        client as never,
        { project: 'WASH' },
      );

      // The client changes its mind and unsubscribes before the DB lookup
      // for the subscribe above has resolved.
      gateway.handleAnalyticsUnsubscribe(client as never, {
        project: 'WASH',
      });
      resolveFindOne({ id: 'user-1', status: UserStatus.ACTIVE });

      const ack = await subscribePromise;

      expect(client.join).not.toHaveBeenCalled();
      expect(ack).toEqual({ ok: false, error: 'Superseded' });

      // The (never-actually-joined) room shouldn't be tracked, and no
      // enforcement timers should have been scheduled for it.
      client.disconnect.mockClear();
      await jest.advanceTimersByTimeAsync(3600 * 1000);
      expect(client.disconnect).not.toHaveBeenCalled();
    });

    it('lets a newer subscribe attempt for the same room proceed normally after a superseded one resolves', async () => {
      let resolveFirstFindOne!: (user: {
        id: string;
        status: UserStatus;
      }) => void;
      findOne.mockReturnValueOnce(
        new Promise((resolve) => {
          resolveFirstFindOne = resolve;
        }),
      );

      const firstSubscribe = gateway.handleAnalyticsSubscribe(client as never, {
        project: 'WASH',
      });

      // Unsubscribe, then immediately subscribe again — the second attempt
      // should win once both settle, regardless of resolution order.
      gateway.handleAnalyticsUnsubscribe(client as never, {
        project: 'WASH',
      });
      jest.advanceTimersByTime(SUBSCRIBE_RATE_LIMIT_MS);
      const secondSubscribe = gateway.handleAnalyticsSubscribe(
        client as never,
        { project: 'WASH' },
      );

      resolveFirstFindOne({ id: 'user-1', status: UserStatus.ACTIVE });

      const [firstAck, secondAck] = await Promise.all([
        firstSubscribe,
        secondSubscribe,
      ]);

      expect(firstAck).toEqual({ ok: false, error: 'Superseded' });
      expect(secondAck).toEqual({ ok: true, room: 'analytics:WASH' });
      expect(client.join).toHaveBeenCalledTimes(1);
      expect(client.join).toHaveBeenCalledWith('analytics:WASH');
    });

    it('disconnects the socket exactly when its token expires', async () => {
      await gateway.handleAnalyticsSubscribe(client as never, {
        project: 'WASH',
      });

      jest.advanceTimersByTime(3600 * 1000 - 1);
      expect(client.disconnect).not.toHaveBeenCalled();

      jest.advanceTimersByTime(1);
      expect(client.disconnect).toHaveBeenCalledWith(true);
    });

    it('disconnects an already-subscribed socket once its account is disabled', async () => {
      await gateway.handleAnalyticsSubscribe(client as never, {
        project: 'WASH',
      });

      findOne.mockResolvedValue({ id: 'user-1', status: UserStatus.DISABLED });

      // Periodic recheck interval (60s) — advance past it.
      await jest.advanceTimersByTimeAsync(60_000);

      expect(client.disconnect).toHaveBeenCalledWith(true);
    });

    it('keeps a still-active, still-valid socket connected across a recheck', async () => {
      await gateway.handleAnalyticsSubscribe(client as never, {
        project: 'WASH',
      });

      await jest.advanceTimersByTimeAsync(60_000);

      expect(client.disconnect).not.toHaveBeenCalled();
    });

    it('does not disconnect a valid subscriber when the account-status recheck hits a transient DB error', async () => {
      await gateway.handleAnalyticsSubscribe(client as never, {
        project: 'WASH',
      });

      findOne.mockRejectedValue(new Error('connection terminated'));

      await jest.advanceTimersByTimeAsync(60_000);

      expect(client.disconnect).not.toHaveBeenCalled();
    });

    it('keeps retrying after a transient DB error and still disconnects once the account is confirmed disabled', async () => {
      await gateway.handleAnalyticsSubscribe(client as never, {
        project: 'WASH',
      });

      findOne.mockRejectedValueOnce(new Error('connection terminated'));
      await jest.advanceTimersByTimeAsync(60_000);
      expect(client.disconnect).not.toHaveBeenCalled();

      findOne.mockResolvedValue({ id: 'user-1', status: UserStatus.DISABLED });
      await jest.advanceTimersByTimeAsync(60_000);
      expect(client.disconnect).toHaveBeenCalledWith(true);
    });

    it('still enforces the hard token-expiry cutoff even while the DB is unavailable', async () => {
      await gateway.handleAnalyticsSubscribe(client as never, {
        project: 'WASH',
      });

      findOne.mockRejectedValue(new Error('connection terminated'));

      await jest.advanceTimersByTimeAsync(3600 * 1000);

      expect(client.disconnect).toHaveBeenCalledWith(true);
    });
  });

  describe('handleDisconnect', () => {
    it('clears pending reauthorization timers so they never fire after disconnect', async () => {
      await gateway.handleAnalyticsSubscribe(client as never, {
        project: 'WASH',
      });

      gateway.handleDisconnect(client as never);
      client.disconnect.mockClear();

      jest.advanceTimersByTime(3600 * 1000);

      expect(client.disconnect).not.toHaveBeenCalled();
    });
  });

  describe('analytics:unsubscribe', () => {
    it('leaves analytics:WASH for project WASH', () => {
      const ack = gateway.handleAnalyticsUnsubscribe(client as never, {
        project: 'WASH',
      });

      expect(client.leave).toHaveBeenCalledWith('analytics:WASH');
      expect(ack).toEqual({ ok: true, room: 'analytics:WASH' });
    });

    it('rejects an unknown project value', () => {
      const ack = gateway.handleAnalyticsUnsubscribe(client as never, {
        project: 'GLOBAL',
      });

      expect(client.leave).not.toHaveBeenCalled();
      expect(ack).toEqual({ ok: false, error: 'Unknown or missing project' });
    });

    it('does not cancel expiry/status enforcement when unsubscribing from a room the socket never joined', async () => {
      await gateway.handleAnalyticsSubscribe(client as never, {
        project: 'WASH',
      });

      // Never subscribed to WATER — unsubscribing from it must be a no-op
      // for this socket's timers, since it's still subscribed to WASH.
      gateway.handleAnalyticsUnsubscribe(client as never, {
        project: 'WATER',
      });

      jest.advanceTimersByTime(3600 * 1000);

      expect(client.disconnect).toHaveBeenCalledWith(true);
    });

    it('stops enforcing expiry/status once the last subscribed room is left', async () => {
      await gateway.handleAnalyticsSubscribe(client as never, {
        project: 'WASH',
      });

      gateway.handleAnalyticsUnsubscribe(client as never, {
        project: 'WASH',
      });

      jest.advanceTimersByTime(3600 * 1000);

      expect(client.disconnect).not.toHaveBeenCalled();
    });

    it('keeps enforcing expiry/status while subscribed to more than one project room', async () => {
      await gateway.handleAnalyticsSubscribe(client as never, {
        project: 'WASH',
      });
      await gateway.handleAnalyticsSubscribe(client as never, {
        project: 'WATER',
      });

      gateway.handleAnalyticsUnsubscribe(client as never, {
        project: 'WATER',
      });

      jest.advanceTimersByTime(3600 * 1000);

      expect(client.disconnect).toHaveBeenCalledWith(true);
    });
  });

  describe('emitAnalyticsUpdated', () => {
    it('emits analytics:updated only to the matching project room', () => {
      gateway.emitAnalyticsUpdated({
        project: ProjectCode.WASH,
        eventType: AnalyticsEventType.PAGE_VIEW,
        pagePath: '/',
        createdAt: '2026-01-01T00:00:00.000Z',
      });

      expect(to).toHaveBeenCalledWith('analytics:WASH');
      expect(to).not.toHaveBeenCalledWith('analytics:WATER');
      expect(emit).toHaveBeenCalledWith('analytics:updated', {
        project: ProjectCode.WASH,
        eventType: AnalyticsEventType.PAGE_VIEW,
        pagePath: '/',
        createdAt: '2026-01-01T00:00:00.000Z',
      });
    });

    it('does not throw when the underlying broadcast fails', () => {
      to.mockImplementationOnce(() => {
        throw new Error('boom');
      });

      expect(() =>
        gateway.emitAnalyticsUpdated({
          project: ProjectCode.WASH,
          eventType: AnalyticsEventType.CTA_CLICK,
          pagePath: null,
          createdAt: '2026-01-01T00:00:00.000Z',
        }),
      ).not.toThrow();
    });
  });
});
