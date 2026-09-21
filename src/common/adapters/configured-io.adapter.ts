import { IncomingMessage } from 'http';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { Server, ServerOptions, Socket } from 'socket.io';
import { getAllowedOrigins } from '../utils/allowed-origins.util';

const REALTIME_NAMESPACE = '/realtime';

const MAX_CONNECTIONS_PER_IP = 20;

export class ConfiguredIoAdapter extends IoAdapter {
  private readonly connectionsByIp = new Map<string, number>();

  createIOServer(port: number, options?: ServerOptions): unknown {
    const allowedOrigins = getAllowedOrigins();

    const server = super.createIOServer(port, {
      ...options,
      cors: {
        origin: allowedOrigins,
        credentials: true,
      },

      allowRequest: (
        request: IncomingMessage,
        callback: (err: string | null | undefined, success: boolean) => void,
      ) => {
        const origin = request.headers.origin;

        if (!origin || !allowedOrigins.includes(origin)) {
          callback(null, false);
          return;
        }

        const ip = request.socket.remoteAddress ?? 'unknown';

        if ((this.connectionsByIp.get(ip) ?? 0) >= MAX_CONNECTIONS_PER_IP) {
          callback(null, false);
          return;
        }

        callback(null, true);
      },
    }) as Server;

    server.of(REALTIME_NAMESPACE).on('connection', (socket: Socket) => {
      const ip = socket.handshake.address;
      this.connectionsByIp.set(ip, (this.connectionsByIp.get(ip) ?? 0) + 1);

      socket.on('disconnect', () => {
        const remaining = (this.connectionsByIp.get(ip) ?? 1) - 1;

        if (remaining <= 0) {
          this.connectionsByIp.delete(ip);
        } else {
          this.connectionsByIp.set(ip, remaining);
        }
      });
    });

    return server;
  }
}
