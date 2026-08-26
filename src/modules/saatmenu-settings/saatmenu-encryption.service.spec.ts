import { InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { SaatMenuEncryptionService } from './saatmenu-encryption.service';

const KEY_32_BYTES = Buffer.alloc(32, 7).toString('base64');

function makeService(configuredKey: string | undefined) {
  const configService = {
    get: jest.fn().mockReturnValue(configuredKey),
  };
  return {
    service: new SaatMenuEncryptionService(
      configService as unknown as ConfigService,
    ),
    configService,
  };
}

describe('SaatMenuEncryptionService', () => {
  describe('construction', () => {
    it('throws when SAATMENU_ENCRYPTION_KEY is not configured', () => {
      expect(() => makeService(undefined)).toThrow(
        'SAATMENU_ENCRYPTION_KEY is required',
      );
    });

    it('throws when the key does not decode to exactly 32 bytes', () => {
      expect(() => makeService(Buffer.alloc(16, 1).toString('base64'))).toThrow(
        'SAATMENU_ENCRYPTION_KEY must decode to exactly 32 bytes',
      );
    });
  });

  describe('encrypt and decrypt roundtrip', () => {
    const { service } = makeService(KEY_32_BYTES);

    it('roundtrips a plain text value', () => {
      const encrypted = service.encrypt('sk-live-abc123');
      const decrypted = service.decrypt(encrypted);

      expect(decrypted).toBe('sk-live-abc123');
    });

    it('roundtrips unicode and special characters', () => {
      const value = 'ключ-密钥-🔐 & <symbols>';
      expect(service.decrypt(service.encrypt(value))).toBe(value);
    });

    it('produces output that differs from the plaintext', () => {
      const encrypted = service.encrypt('sk-live-abc123');

      expect(encrypted).not.toContain('sk-live-abc123');
      expect(encrypted.startsWith('v1:')).toBe(true);
      expect(encrypted.split(':')).toHaveLength(4);
    });

    it('uses a random IV so two encryptions of the same value differ', () => {
      const first = service.encrypt('same-value');
      const second = service.encrypt('same-value');

      expect(first).not.toBe(second);
    });
  });

  describe('decrypt failures', () => {
    const { service } = makeService(KEY_32_BYTES);

    it('throws InternalServerErrorException for tampered ciphertext', () => {
      const encrypted = service.encrypt('secret');
      const parts = encrypted.split(':');
      const data = Buffer.from(parts[3], 'base64');
      data[0] = data[0] ^ 0xff;
      parts[3] = data.toString('base64');

      expect(() => service.decrypt(parts.join(':'))).toThrow(
        InternalServerErrorException,
      );
    });

    it.each([
      [''],
      ['garbage-without-separators'],
      ['v2:aGVsbG8=:aGVsbG8=:aGVsbG8='],
      ['v1:::'],
    ])(
      'throws InternalServerErrorException for malformed input %s',
      (input) => {
        expect(() => service.decrypt(input)).toThrow(
          InternalServerErrorException,
        );
      },
    );

    it('fails safely when decrypting with a different key', () => {
      const other = makeService(Buffer.alloc(32, 9).toString('base64'));
      const encrypted = service.encrypt('secret');

      expect(() => other.service.decrypt(encrypted)).toThrow(
        InternalServerErrorException,
      );
    });
  });

  describe('encrypt failures', () => {
    const { service } = makeService(KEY_32_BYTES);

    it('throws InternalServerErrorException when the value cannot be encrypted', () => {
      expect(() => service.encrypt(undefined as unknown as string)).toThrow(
        InternalServerErrorException,
      );
    });
  });
});
