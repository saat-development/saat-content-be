import { Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { ProjectCode } from '../../common/enums/project-code.enum';
import { CmsUpdatedPayload } from './cms-updated-payload.interface';

interface ProjectSubscriptionDto {
  project?: unknown;
}

type SubscriptionAck =
  { ok: true; room: string } | { ok: false; error: string };

function toCmsRoom(project: ProjectCode): string {
  return `cms:${project}`;
}

function isProjectCode(value: unknown): value is ProjectCode {
  return (
    typeof value === 'string' &&
    (Object.values(ProjectCode) as string[]).includes(value)
  );
}

@WebSocketGateway({
  namespace: '/realtime',
})
export class RealtimeGateway {
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer()
  private readonly server!: Server;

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
}
