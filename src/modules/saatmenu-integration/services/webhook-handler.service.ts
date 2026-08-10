import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { WebhookPayloadDto } from '../dto/webhook-payload.dto';
import { WebhookResponseDto } from '../dto/webhook-response.dto';
import { MerchantResolverService } from './merchant-resolver.service';
import { SaatmenuClientService } from './saatmenu-client.service';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class WebhookHandlerService {
  private readonly webhookSecret: string;
  private readonly testMode: boolean;

  constructor(
    private readonly merchantResolverService: MerchantResolverService,
    private readonly saatmenuClientService: SaatmenuClientService,
    private readonly configService: ConfigService,
  ) {
    this.webhookSecret = this.configService.get<string>('WEBHOOK_SECRET') ?? '';
    this.testMode =
      this.configService.get<string>('SAATMENU_TEST_MODE') === 'true';
  }

  async handleWebhook(
    payload: WebhookPayloadDto,
    signature?: string,
  ): Promise<WebhookResponseDto> {
    this.validateEvent(payload);
    if (!this.testMode) {
      this.validateSignature(signature);
    }
    const merchantConfig = await this.merchantResolverService.resolve(
      payload.project,
    );
    const webhookResponse = await this.saatmenuClientService.webhook(
      merchantConfig,
      payload,
    );
    return {
      success: true,
      received: webhookResponse.received,
      event: webhookResponse.event,
    };
  }

  private validateSignature(signature?: string) {
    /**
     * Mock implementation only.
     * Production webhook security requires:
     * - SaatMenu webhook secret
     * - Signature algorithm
     * - Raw request body verification
     * Waiting for official SaatMenu API documentation.
     */

    if (!signature) {
      throw new UnauthorizedException('Missing signature header');
    }

    if (signature !== this.webhookSecret) {
      throw new UnauthorizedException('Invalid signature');
    }
  }

  private validateEvent(payload: WebhookPayloadDto) {
    const validEvents = [
      'payment_success',
      'payment_failure',
      'subscription_created',
      'subscription_cancelled',
    ].map((event) => event.toLowerCase());

    const incomingEvent = payload.event?.toLowerCase();
    if (!incomingEvent || !validEvents.includes(incomingEvent)) {
      throw new BadRequestException(`Invalid event type: ${payload.event}`);
    }
  }
}
