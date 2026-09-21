import { ProjectCode } from '../../common/enums/project-code.enum';
import { CmsUpdateAction } from './cms-update-action.enum';
import { RealtimeGateway } from './realtime.gateway';

function buildClient() {
  return {
    join: jest.fn().mockResolvedValue(undefined),
    leave: jest.fn().mockResolvedValue(undefined),
  };
}

describe('RealtimeGateway', () => {
  let gateway: RealtimeGateway;
  let client: ReturnType<typeof buildClient>;
  let emit: jest.Mock;
  let to: jest.Mock;

  beforeEach(() => {
    gateway = new RealtimeGateway();
    client = buildClient();

    emit = jest.fn();
    to = jest.fn().mockReturnValue({ emit });

    // @ts-expect-error: private field set for testing without a real Socket.IO server
    gateway.server = { to };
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
});
