import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Repository } from 'typeorm';
import { ProjectCode } from '../../common/enums/project-code.enum';
import { UserStatus } from '../../common/enums/user-status.enum';
import { User } from '../users/entities/user.entity';
import { CmsUpdatedPayload } from './cms-updated-payload.interface';
import { AnalyticsUpdatedPayload } from './analytics-updated-payload.interface';

/** How often a subscribed socket's account status is re-checked, so a disabled account loses access promptly instead of only at reconnect. */
const ACCOUNT_STATUS_RECHECK_INTERVAL_MS = 60_000;

/** Minimum time between `analytics:subscribe` authorization attempts per socket, so a client can't spam the DB-backed JWT/active-account check. */
export const SUBSCRIBE_RATE_LIMIT_MS = 1_000;

interface ProjectSubscriptionDto {
  project?: unknown;
}

type SubscriptionAck =
  { ok: true; room: string } | { ok: false; error: string };

function toCmsRoom(project: ProjectCode): string {
  return `cms:${project}`;
}

function toAnalyticsRoom(project: ProjectCode): string {
  return `analytics:${project}`;
}

function isProjectCode(value: unknown): value is ProjectCode {
  return (
    typeof value === 'string' &&
    (Object.values(ProjectCode) as string[]).includes(value)
  );
}

/**
 * Extracts a bearer token from either the Socket.IO handshake `auth` payload
 * (the intended way for a socket.io-client caller to authenticate) or a raw
 * `Authorization: Bearer <token>` handshake header, for callers using a
 * lower-level WebSocket client.
 */
function extractToken(client: Socket): string | null {
  const authToken = (client.handshake.auth as { token?: unknown } | undefined)
    ?.token;
  if (typeof authToken === 'string' && authToken.length > 0) {
    return authToken;
  }

  const header = client.handshake.headers.authorization;
  if (typeof header === 'string' && header.startsWith('Bearer ')) {
    return header.slice('Bearer '.length);
  }

  return null;
}

type AnalyticsAuthorizationResult =
  | { status: 'authorized'; payload: { sub: string; exp: number } }
  | { status: 'unauthorized' }
  /** The token itself is fine, but the account-status lookup couldn't be completed (e.g. a transient DB error) — distinct from a proven-invalid session. */
  | { status: 'error' };

interface AnalyticsTimers {
  /** Fires exactly at the token's `exp` claim, so access ends the moment the token expires rather than at the next periodic recheck. */
  expiryTimer: ReturnType<typeof setTimeout>;
  /** Periodically re-checks the account is still ACTIVE, so a disabled account loses access promptly instead of only when its (still-valid) token expires. */
  statusInterval: ReturnType<typeof setInterval>;
}

@WebSocketGateway({
  namespace: '/realtime',
})
export class RealtimeGateway implements OnGatewayDisconnect {
  private readonly logger = new Logger(RealtimeGateway.name);

  /** Tracks each subscribed socket's re-authorization timers so they can be cleared on disconnect. */
  private readonly analyticsTimers = new Map<string, AnalyticsTimers>();

  /**
   * Tracks which analytics rooms each socket has actually joined via
   * `analytics:subscribe`, so `analytics:unsubscribe` for a room it never
   * joined (e.g. the other project) can't clear its expiry/status timers
   * while it remains subscribed elsewhere.
   */
  private readonly analyticsRoomsBySocket = new Map<string, Set<string>>();

  /**
   * Tracks the last `analytics:subscribe` authorization attempt per
   * socket+room (not just per socket), so rate-limiting repeated attempts at
   * one room can't also block a client legitimately subscribing to a
   * different project's room around the same time.
   */
  private readonly lastSubscribeAttemptAt = new Map<string, number>();

  /**
   * Per socket+room generation counter. Incremented whenever a new
   * `analytics:subscribe` attempt starts for that room, or an
   * `analytics:unsubscribe` arrives for it. A pending subscribe re-checks its
   * own generation number after the asynchronous authorization completes —
   * if it no longer matches (because an unsubscribe, or a newer subscribe,
   * happened in the meantime), the room join is abandoned instead of
   * re-adding a room the client no longer wants (or double-joining/
   * double-scheduling for a superseded attempt).
   */
  private readonly subscribeGenerationByRoom = new Map<string, number>();

  constructor(
    private readonly jwtService: JwtService,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  @WebSocketServer()
  private readonly server!: Server;

  handleDisconnect(client: Socket): void {
    this.analyticsRoomsBySocket.delete(client.id);
    this.clearSubscribeAttempts(client.id);
    this.clearAnalyticsTimers(client.id);
  }

  private clearSubscribeAttempts(socketId: string): void {
    const prefix = `${socketId}:`;
    for (const key of this.lastSubscribeAttemptAt.keys()) {
      if (key.startsWith(prefix)) {
        this.lastSubscribeAttemptAt.delete(key);
      }
    }
    for (const key of this.subscribeGenerationByRoom.keys()) {
      if (key.startsWith(prefix)) {
        this.subscribeGenerationByRoom.delete(key);
      }
    }
  }

  private clearAnalyticsTimers(socketId: string): void {
    const timers = this.analyticsTimers.get(socketId);
    if (!timers) return;

    clearTimeout(timers.expiryTimer);
    clearInterval(timers.statusInterval);
    this.analyticsTimers.delete(socketId);
  }

  /**
   * Analytics events (page paths, session/visit timing) are only meant to be
   * visible to the JWT-protected admin dashboard, unlike CMS content which is
   * already public. Verifies the caller holds a valid, unexpired access token
   * — mirroring the HTTP JwtStrategy's checks — then separately checks the
   * account is still ACTIVE, distinguishing a proven-bad token/account
   * ('unauthorized', which should end the session) from the account-status
   * lookup itself failing ('error', e.g. a transient DB hiccup, which should
   * NOT be treated as proof the caller is unauthorized).
   */
  private async checkAnalyticsAuthorization(
    client: Socket,
  ): Promise<AnalyticsAuthorizationResult> {
    const token = extractToken(client);
    if (!token) {
      return { status: 'unauthorized' };
    }

    let payload: { sub: string; exp: number };
    try {
      payload = this.jwtService.verify<{ sub: string; exp: number }>(token);
    } catch {
      return { status: 'unauthorized' };
    }

    try {
      const user = await this.userRepository.findOne({
        where: { id: payload.sub },
      });

      return user?.status === UserStatus.ACTIVE
        ? { status: 'authorized', payload }
        : { status: 'unauthorized' };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Analytics account-status lookup failed for socket ${client.id}; treating as transient, not unauthorized: ${message}`,
      );
      return { status: 'error' };
    }
  }

  /** Used at subscribe time, where any non-'authorized' outcome (including a lookup error) safely means "don't let this new subscription in yet". */
  private async authorizeAnalyticsAccess(
    client: Socket,
  ): Promise<{ sub: string; exp: number } | null> {
    const outcome = await this.checkAnalyticsAuthorization(client);
    return outcome.status === 'authorized' ? outcome.payload : null;
  }

  /**
   * Keeps a subscribed socket's analytics access valid only as long as its
   * token hasn't expired and its account is still ACTIVE: schedules a
   * one-shot disconnect at the token's exact expiry, plus a periodic
   * recheck (every ACCOUNT_STATUS_RECHECK_INTERVAL_MS) that disconnects the
   * socket as soon as the account is disabled.
   */
  private scheduleAnalyticsReauthorization(
    client: Socket,
    expUnixSeconds: number,
  ): void {
    this.clearAnalyticsTimers(client.id);

    const msUntilExpiry = expUnixSeconds * 1000 - Date.now();

    const expiryTimer = setTimeout(
      () => {
        this.analyticsRoomsBySocket.delete(client.id);
        this.clearAnalyticsTimers(client.id);
        client.disconnect(true);
      },
      Math.max(msUntilExpiry, 0),
    );

    const statusInterval = setInterval(() => {
      void (async () => {
        const outcome = await this.checkAnalyticsAuthorization(client);

        // 'authorized' — still good. 'error' — the lookup itself failed
        // (e.g. a transient DB hiccup); that is not proof the account is
        // invalid, so the subscription is kept and retried on the next
        // tick. The token-expiry timer above still enforces a hard cutoff
        // independently of this recheck ever succeeding again.
        if (outcome.status === 'authorized' || outcome.status === 'error') {
          return;
        }

        this.analyticsRoomsBySocket.delete(client.id);
        this.clearAnalyticsTimers(client.id);
        client.disconnect(true);
      })();
    }, ACCOUNT_STATUS_RECHECK_INTERVAL_MS);

    this.analyticsTimers.set(client.id, { expiryTimer, statusInterval });
  }

  @SubscribeMessage('cms:subscribe')
  handleCmsSubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: ProjectSubscriptionDto,
  ): SubscriptionAck {
    if (!isProjectCode(body?.project)) {
      return { ok: false, error: 'Unknown or missing project' };
    }

    const room = toCmsRoom(body.project);
    void client.join(room);

    return { ok: true, room };
  }

  @SubscribeMessage('cms:unsubscribe')
  handleCmsUnsubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: ProjectSubscriptionDto,
  ): SubscriptionAck {
    if (!isProjectCode(body?.project)) {
      return { ok: false, error: 'Unknown or missing project' };
    }

    const room = toCmsRoom(body.project);
    void client.leave(room);

    return { ok: true, room };
  }

  emitCmsUpdated(payload: CmsUpdatedPayload): void {
    try {
      this.server.to(toCmsRoom(payload.project)).emit('cms:updated', payload);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Failed to broadcast cms:updated for project ${payload.project}: ${message}`,
      );
    }
  }

  @SubscribeMessage('analytics:subscribe')
  async handleAnalyticsSubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: ProjectSubscriptionDto,
  ): Promise<SubscriptionAck> {
    if (!isProjectCode(body?.project)) {
      return { ok: false, error: 'Unknown or missing project' };
    }

    const room = toAnalyticsRoom(body.project);

    // Already subscribed to this room — no need to redo the DB-backed
    // authorization check for a message that changes nothing.
    if (this.analyticsRoomsBySocket.get(client.id)?.has(room)) {
      return { ok: true, room };
    }

    const attemptKey = `${client.id}:${room}`;
    const now = Date.now();
    const lastAttempt = this.lastSubscribeAttemptAt.get(attemptKey);
    if (
      lastAttempt !== undefined &&
      now - lastAttempt < SUBSCRIBE_RATE_LIMIT_MS
    ) {
      return { ok: false, error: 'Too many subscription attempts' };
    }
    this.lastSubscribeAttemptAt.set(attemptKey, now);

    const generation =
      (this.subscribeGenerationByRoom.get(attemptKey) ?? 0) + 1;
    this.subscribeGenerationByRoom.set(attemptKey, generation);

    const payload = await this.authorizeAnalyticsAccess(client);
    if (!payload) {
      return { ok: false, error: 'Unauthorized' };
    }

    // The socket may have disconnected while the authorization check above
    // was in flight; joining a room or scheduling timers for it now would
    // leak both, since handleDisconnect already ran before this state existed.
    if (!client.connected) {
      return { ok: false, error: 'Disconnected' };
    }

    // This attempt may have been superseded — an `analytics:unsubscribe` (or
    // a newer `analytics:subscribe`) for this same room arrived while the
    // authorization check above was still pending. Joining the room now
    // would silently re-subscribe a client that explicitly opted out.
    if (this.subscribeGenerationByRoom.get(attemptKey) !== generation) {
      return { ok: false, error: 'Superseded' };
    }

    void client.join(room);

    let rooms = this.analyticsRoomsBySocket.get(client.id);
    if (!rooms) {
      rooms = new Set();
      this.analyticsRoomsBySocket.set(client.id, rooms);
    }
    rooms.add(room);

    this.scheduleAnalyticsReauthorization(client, payload.exp);

    return { ok: true, room };
  }

  @SubscribeMessage('analytics:unsubscribe')
  handleAnalyticsUnsubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: ProjectSubscriptionDto,
  ): SubscriptionAck {
    if (!isProjectCode(body?.project)) {
      return { ok: false, error: 'Unknown or missing project' };
    }

    const room = toAnalyticsRoom(body.project);
    void client.leave(room);

    // Cancels any subscribe attempt for this room that's still awaiting
    // authorization, so it can't join the room after the client already
    // asked to leave it.
    const attemptKey = `${client.id}:${room}`;
    this.subscribeGenerationByRoom.set(
      attemptKey,
      (this.subscribeGenerationByRoom.get(attemptKey) ?? 0) + 1,
    );

    const rooms = this.analyticsRoomsBySocket.get(client.id);
    if (rooms?.delete(room) && rooms.size === 0) {
      this.analyticsRoomsBySocket.delete(client.id);
      this.clearAnalyticsTimers(client.id);
    }

    return { ok: true, room };
  }

  emitAnalyticsUpdated(payload: AnalyticsUpdatedPayload): void {
    try {
      this.server
        .to(toAnalyticsRoom(payload.project))
        .emit('analytics:updated', payload);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Failed to broadcast analytics:updated for project ${payload.project}: ${message}`,
      );
    }
  }
}
