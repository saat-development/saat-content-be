import { IoAdapter } from '@nestjs/platform-socket.io';
import { ConfiguredIoAdapter } from './configured-io.adapter';

type ConnectionHandler = (socket: FakeSocket) => void;

interface FakeSocket {
  handshake: { address: string };
  on: (event: 'disconnect', handler: () => void) => void;
  triggerDisconnect: () => void;
}

function createFakeSocket(address: string): FakeSocket {
  let disconnectHandler: (() => void) | undefined;

  return {
    handshake: { address },
    on: (event, handler) => {
      if (event === 'disconnect') {
        disconnectHandler = handler;
      }
    },
    triggerDisconnect: () => disconnectHandler?.(),
  };
}

function createFakeServer() {
  let connectionHandler: ConnectionHandler | undefined;

  return {
    of: jest.fn().mockReturnValue({
      on: jest.fn((event: string, handler: ConnectionHandler) => {
        if (event === 'connection') {
          connectionHandler = handler;
        }
      }),
    }),
    connect: (socket: FakeSocket) => connectionHandler?.(socket),
  };
}

type AllowRequestOptions = {
  allowRequest: (
    request: {
      headers: { origin?: string };
      socket: { remoteAddress?: string };
    },
    callback: (err: string | null | undefined, success: boolean) => void,
  ) => void;
};

describe('ConfiguredIoAdapter', () => {
  const originalFrontendUrl = process.env.FRONTEND_URL;
  let createIOServerSpy: jest.SpyInstance;
  let fakeServer: ReturnType<typeof createFakeServer>;

  beforeEach(() => {
    fakeServer = createFakeServer();
    createIOServerSpy = jest
      .spyOn(IoAdapter.prototype, 'createIOServer')
      .mockReturnValue(fakeServer);
  });

  afterEach(() => {
    process.env.FRONTEND_URL = originalFrontendUrl;
    createIOServerSpy.mockRestore();
  });

  function getAllowRequest(): AllowRequestOptions['allowRequest'] {
    const [, options] = createIOServerSpy.mock.calls[0] as [
      number,
      AllowRequestOptions,
    ];
    return options.allowRequest;
  }

  function request(origin: string | undefined, remoteAddress = '10.0.0.1') {
    return { headers: { origin }, socket: { remoteAddress } };
  }

  it('resolves allowed origins from FRONTEND_URL at call time, not at import time', () => {
    process.env.FRONTEND_URL = 'http://localhost:3000,http://localhost:5173';

    const adapter = new ConfiguredIoAdapter(undefined);
    adapter.createIOServer(3001);

    expect(createIOServerSpy).toHaveBeenCalledWith(
      3001,
      expect.objectContaining({
        cors: {
          origin: ['http://localhost:3000', 'http://localhost:5173'],
          credentials: true,
        },
      }),
    );
  });

  it('reflects a FRONTEND_URL change without needing the module to be re-imported', () => {
    process.env.FRONTEND_URL = 'http://localhost:3000';
    const adapter = new ConfiguredIoAdapter(undefined);
    adapter.createIOServer(3001);

    process.env.FRONTEND_URL = 'http://localhost:9999';
    adapter.createIOServer(3001);

    const [, secondCallOptions] = createIOServerSpy.mock.calls[1] as [
      number,
      { cors: { origin: string[] } },
    ];
    expect(secondCallOptions.cors.origin).toEqual(['http://localhost:9999']);
  });

  it('preserves other Socket.IO options passed through by Nest', () => {
    process.env.FRONTEND_URL = 'http://localhost:3000';

    const adapter = new ConfiguredIoAdapter(undefined);
    adapter.createIOServer(3001, { pingTimeout: 5000 } as never);

    expect(createIOServerSpy).toHaveBeenCalledWith(
      3001,
      expect.objectContaining({ pingTimeout: 5000 }),
    );
  });

  it('never sets cors origin to "*"', () => {
    process.env.FRONTEND_URL = 'http://localhost:3000';

    const adapter = new ConfiguredIoAdapter(undefined);
    adapter.createIOServer(3001);

    const [, options] = createIOServerSpy.mock.calls[0] as [
      number,
      { cors: { origin: unknown } },
    ];
    expect(options.cors.origin).not.toBe('*');
  });

  it('keeps credentials enabled', () => {
    process.env.FRONTEND_URL = 'http://localhost:3000';

    const adapter = new ConfiguredIoAdapter(undefined);
    adapter.createIOServer(3001);

    const [, options] = createIOServerSpy.mock.calls[0] as [
      number,
      { cors: { credentials: boolean } },
    ];
    expect(options.cors.credentials).toBe(true);
  });

  describe('allowRequest (handshake-level origin enforcement)', () => {
    it('rejects the handshake for an origin outside the allowlist', () => {
      process.env.FRONTEND_URL = 'http://localhost:3000,http://localhost:5173';
      new ConfiguredIoAdapter(undefined).createIOServer(3001);

      const callback = jest.fn();
      getAllowRequest()(request('http://evil.example.com'), callback);

      expect(callback).toHaveBeenCalledWith(null, false);
    });

    it('accepts the handshake for an origin inside the allowlist', () => {
      process.env.FRONTEND_URL = 'http://localhost:3000,http://localhost:5173';
      new ConfiguredIoAdapter(undefined).createIOServer(3001);

      const callback = jest.fn();
      getAllowRequest()(request('http://localhost:5173'), callback);

      expect(callback).toHaveBeenCalledWith(null, true);
    });

    it('rejects requests with no Origin header (no legitimate non-browser consumer)', () => {
      process.env.FRONTEND_URL = 'http://localhost:3000';
      new ConfiguredIoAdapter(undefined).createIOServer(3001);

      const callback = jest.fn();
      getAllowRequest()(request(undefined), callback);

      expect(callback).toHaveBeenCalledWith(null, false);
    });
  });

  describe('per-IP connection limit', () => {
    it('accepts up to the configured cap of concurrent connections from one IP', () => {
      process.env.FRONTEND_URL = 'http://localhost:3000';
      new ConfiguredIoAdapter(undefined).createIOServer(3001);
      const allowRequest = getAllowRequest();

      for (let i = 0; i < 20; i++) {
        const callback = jest.fn();
        allowRequest(request('http://localhost:3000', '10.0.0.5'), callback);
        expect(callback).toHaveBeenCalledWith(null, true);
        fakeServer.connect(createFakeSocket('10.0.0.5'));
      }
    });

    it('rejects a connection once an IP is at the cap', () => {
      process.env.FRONTEND_URL = 'http://localhost:3000';
      new ConfiguredIoAdapter(undefined).createIOServer(3001);
      const allowRequest = getAllowRequest();

      for (let i = 0; i < 20; i++) {
        allowRequest(request('http://localhost:3000', '10.0.0.5'), jest.fn());
        fakeServer.connect(createFakeSocket('10.0.0.5'));
      }

      const callback = jest.fn();
      allowRequest(request('http://localhost:3000', '10.0.0.5'), callback);

      expect(callback).toHaveBeenCalledWith(null, false);
    });

    it('does not cap a different IP once one IP is at its limit', () => {
      process.env.FRONTEND_URL = 'http://localhost:3000';
      new ConfiguredIoAdapter(undefined).createIOServer(3001);
      const allowRequest = getAllowRequest();

      for (let i = 0; i < 20; i++) {
        allowRequest(request('http://localhost:3000', '10.0.0.5'), jest.fn());
        fakeServer.connect(createFakeSocket('10.0.0.5'));
      }

      const callback = jest.fn();
      allowRequest(request('http://localhost:3000', '10.0.0.6'), callback);

      expect(callback).toHaveBeenCalledWith(null, true);
    });

    it('frees a slot when a connection disconnects', () => {
      process.env.FRONTEND_URL = 'http://localhost:3000';
      new ConfiguredIoAdapter(undefined).createIOServer(3001);
      const allowRequest = getAllowRequest();

      const sockets: FakeSocket[] = [];
      for (let i = 0; i < 20; i++) {
        allowRequest(request('http://localhost:3000', '10.0.0.5'), jest.fn());
        const socket = createFakeSocket('10.0.0.5');
        sockets.push(socket);
        fakeServer.connect(socket);
      }

      sockets[0].triggerDisconnect();

      const callback = jest.fn();
      allowRequest(request('http://localhost:3000', '10.0.0.5'), callback);

      expect(callback).toHaveBeenCalledWith(null, true);
    });
  });
});
