import { ProjectCode } from '../../../common/enums/project-code.enum';
import { CheckoutRequestDto } from '../dto/checkout-request.dto';
import { MapperService } from './mapper.service';
import { CheckoutService } from './checkout.service';
import { MerchantResolverService } from './merchant-resolver.service';
import { SaatmenuClientService } from './saatmenu-client.service';

describe('CheckoutService', () => {
  let service: CheckoutService;
  let merchantResolver: { resolve: jest.Mock };
  let client: { checkout: jest.Mock };
  let mapper: { mapCheckoutResponse: jest.Mock };

  const config = {
    project: ProjectCode.WATER,
    merchantId: 'MERCHANT_001',
    apiKey: 'key',
    baseUrl: 'https://api.saatmenu.com',
  };

  beforeEach(() => {
    merchantResolver = { resolve: jest.fn().mockResolvedValue(config) };
    client = {
      checkout: jest.fn().mockResolvedValue({
        checkoutUrl: 'https://saatmenu.com/checkout/P1',
        sessionId: 'SESSION_001',
        status: 'PENDING',
      }),
    };
    mapper = {
      mapCheckoutResponse: jest
        .fn()
        .mockImplementation((response) => ({ ...response })),
    };

    service = new CheckoutService(
      merchantResolver as unknown as MerchantResolverService,
      client as unknown as SaatmenuClientService,
      mapper as unknown as MapperService,
    );
  });

  it('resolves the merchant for the requested project', async () => {
    const dto: CheckoutRequestDto = {
      project: ProjectCode.WASH,
      productId: 'P101',
    };

    await service.checkout(dto);

    expect(merchantResolver.resolve).toHaveBeenCalledWith(ProjectCode.WASH);
  });

  it('defaults quantity to 1 when not provided', async () => {
    const dto: CheckoutRequestDto = {
      project: ProjectCode.WATER,
      productId: 'P1',
    };

    await service.checkout(dto);

    expect(client.checkout).toHaveBeenCalledWith(
      config,
      expect.objectContaining({ quantity: 1 }),
    );
  });

  it('forwards the full checkout request to the client', async () => {
    const dto: CheckoutRequestDto = {
      project: ProjectCode.WATER,
      productId: 'P1',
      quantity: 3,
      customerEmail: 'customer@example.com',
    };

    await service.checkout(dto);

    expect(client.checkout).toHaveBeenCalledWith(config, {
      project: ProjectCode.WATER,
      productId: 'P1',
      quantity: 3,
      customerEmail: 'customer@example.com',
    });
  });

  it('returns the mapped checkout response', async () => {
    const dto: CheckoutRequestDto = {
      project: ProjectCode.WATER,
      productId: 'P1',
    };

    const result = await service.checkout(dto);

    expect(mapper.mapCheckoutResponse).toHaveBeenCalledWith({
      checkoutUrl: 'https://saatmenu.com/checkout/P1',
      sessionId: 'SESSION_001',
      status: 'PENDING',
    });
    expect(result).toEqual({
      checkoutUrl: 'https://saatmenu.com/checkout/P1',
      sessionId: 'SESSION_001',
      status: 'PENDING',
    });
  });
});
