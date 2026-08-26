import { ProjectCode } from '../../../common/enums/project-code.enum';
import { PaymentCallbackDto } from '../dto/payment-callback.dto';
import { MapperService } from './mapper.service';
import { PaymentCallbackService } from './payment-callback.service';
import { MerchantResolverService } from './merchant-resolver.service';
import { SaatmenuClientService } from './saatmenu-client.service';

describe('PaymentCallbackService', () => {
  let service: PaymentCallbackService;
  let merchantResolver: { resolve: jest.Mock };
  let client: { paymentResult: jest.Mock };
  let mapper: { mapPaymentResult: jest.Mock };

  const config = {
    project: ProjectCode.WATER,
    merchantId: 'MERCHANT_001',
    apiKey: 'key',
    baseUrl: 'https://api.saatmenu.com',
  };

  beforeEach(() => {
    merchantResolver = { resolve: jest.fn().mockResolvedValue(config) };
    client = {
      paymentResult: jest.fn().mockResolvedValue({
        status: 'SUCCESS',
        message: 'Payment processed successfully.',
        referenceId: 'REF_001',
        transactionId: 'TXN_001',
      }),
    };
    mapper = {
      mapPaymentResult: jest.fn().mockImplementation((result) => result),
    };

    service = new PaymentCallbackService(
      merchantResolver as unknown as MerchantResolverService,
      client as unknown as SaatmenuClientService,
      mapper as unknown as MapperService,
    );
  });

  it('resolves the merchant for the callback project', async () => {
    const dto: PaymentCallbackDto = { project: ProjectCode.WASH };

    await service.handlePaymentCallback(dto);

    expect(merchantResolver.resolve).toHaveBeenCalledWith(ProjectCode.WASH);
  });

  it('passes an empty object to the client when data is missing', async () => {
    const dto: PaymentCallbackDto = { project: ProjectCode.WATER };

    await service.handlePaymentCallback(dto);

    expect(client.paymentResult).toHaveBeenCalledWith(config, {});
  });

  it('forwards the callback data payload to the client', async () => {
    const data = { transactionId: 'TXN_001', status: 'SUCCESS' };
    const dto: PaymentCallbackDto = { project: ProjectCode.WATER, data };

    await service.handlePaymentCallback(dto);

    expect(client.paymentResult).toHaveBeenCalledWith(config, data);
  });

  it('returns the mapped payment result', async () => {
    const dto: PaymentCallbackDto = { project: ProjectCode.WATER };

    const result = await service.handlePaymentCallback(dto);

    expect(mapper.mapPaymentResult).toHaveBeenCalledWith({
      status: 'SUCCESS',
      message: 'Payment processed successfully.',
      referenceId: 'REF_001',
      transactionId: 'TXN_001',
    });
    expect(result).toEqual({
      status: 'SUCCESS',
      message: 'Payment processed successfully.',
      referenceId: 'REF_001',
      transactionId: 'TXN_001',
    });
  });
});
