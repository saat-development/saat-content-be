import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

@Injectable()
export class SaatMenuEncryptionService {
  private readonly algorithm = 'aes-256-gcm';
  private readonly key: Buffer;

  constructor(private readonly configService: ConfigService) {
    const configuredKey = this.configService.get<string>(
      'SAATMENU_ENCRYPTION_KEY',
    );

    if (!configuredKey) {
      throw new Error('SAATMENU_ENCRYPTION_KEY is required');
    }

    this.key = Buffer.from(configuredKey, 'base64');

    if (this.key.length !== 32) {
      throw new Error(
        'SAATMENU_ENCRYPTION_KEY must decode to exactly 32 bytes',
      );
    }
  }

  encrypt(plainText: string): string {
    try {
      const iv = randomBytes(12);
      const cipher = createCipheriv(this.algorithm, this.key, iv);

      const encrypted = Buffer.concat([
        cipher.update(plainText, 'utf8'),
        cipher.final(),
      ]);

      const authenticationTag = cipher.getAuthTag();

      return [
        'v1',
        iv.toString('base64'),
        authenticationTag.toString('base64'),
        encrypted.toString('base64'),
      ].join(':');
    } catch {
      throw new InternalServerErrorException(
        'Failed to protect SaatMenu credentials',
      );
    }
  }

  decrypt(encryptedValue: string): string {
    try {
      const [version, ivValue, authenticationTagValue, encryptedDataValue] =
        encryptedValue.split(':');

      if (
        version !== 'v1' ||
        !ivValue ||
        !authenticationTagValue ||
        !encryptedDataValue
      ) {
        throw new Error('Unsupported encrypted value');
      }

      const iv = Buffer.from(ivValue, 'base64');
      const authenticationTag = Buffer.from(authenticationTagValue, 'base64');
      const encryptedData = Buffer.from(encryptedDataValue, 'base64');

      const decipher = createDecipheriv(this.algorithm, this.key, iv);
      decipher.setAuthTag(authenticationTag);

      const decrypted = Buffer.concat([
        decipher.update(encryptedData),
        decipher.final(),
      ]);

      return decrypted.toString('utf8');
    } catch {
      throw new InternalServerErrorException(
        'Failed to read SaatMenu credentials',
      );
    }
  }
}
