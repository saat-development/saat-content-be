import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';

import { ConnectionStatus } from '../../../common/enums/connection-status.enum';
import { IntegrationResult } from '../../../common/enums/integration-result.enum';
import { ProjectCode } from '../../../common/enums/project-code.enum';
import { IntegrationMonitoringService } from '../../integration-monitoring/integration-monitoring.service';
import { MerchantConfig } from '../interfaces/saatmenu.interfaces';
import { SaatmenuClientService } from './saatmenu-client.service';

jest.mock('dns/promises', () => ({
  lookup: jest.fn(),
}));

import { lookup } from 'dns/promises';

const lookupMock = lookup as jest.Mock;

describe('SaatmenuClientService', () => {
  let service: SaatmenuClientService;
  let monitoring: { createLog: jest.Mock };
  let fetchMock: jest.Mock;

  const waterConfig: MerchantConfig = {
    project: ProjectCode.WATER,
    merchantId: 'MERCHANT_001',
    apiKey: 'key',
    baseUrl: 'https://api.saatmenu.com',
  };

  const remoteProducts = [
    {
      id: 'PRODUCT_001',
      name: 'SAAT Household Water Filter',
      description: 'High-quality water filter for household use.',
      categoryId: 'CAT_FILTER',
    },
    {
      id: 'PRODUCT_002',
      name: 'Replacement Filter',
      description: 'Replacement filter for the SAAT Household Water Filter.',
      categoryId: 'CAT_PART',
    },
  ];

  const remoteCategories = [
    { id: 'CAT_FILTER', name: 'Filter' },
    { id: 'CAT_PART', name: 'Replacement Part' },
  ];

  const remoteVariants = [
    { id: 'VAR_1', productId: 'PRODUCT_001', price: 120, sku: 'SKU_1' },
    { id: 'VAR_2', productId: 'PRODUCT_002', price: 30, sku: 'SKU_2' },
  ];

  const remoteImages = [
    {
      id: 'IMG_1',
      productId: 'PRODUCT_001',
      url: 'https://cdn.saatmenu.com/water-filter.jpg',
      isPrimary: true,
      sortOrder: 0,
    },
  ];

  function jsonResponse(body: unknown, ok = true, status = 200) {
    return {
      ok,
      status,
      json: () => Promise.resolve(body),
    } as Response;
  }

  function mockCatalogEndpoints() {
    fetchMock.mockImplementation((url: URL) => {
      const path = url.pathname;

      if (path.endsWith('/products')) {
        return Promise.resolve(
          jsonResponse({ data: remoteProducts, total: remoteProducts.length }),
        );
      }

      if (path.endsWith('/product-categories')) {
        return Promise.resolve(jsonResponse(remoteCategories));
      }

      if (path.endsWith('/product-variants')) {
        return Promise.resolve(jsonResponse(remoteVariants));
      }

      if (path.endsWith('/product-images')) {
        return Promise.resolve(jsonResponse(remoteImages));
      }

      if (path.endsWith('/orders/merchant')) {
        return Promise.resolve(
          jsonResponse({
            invoice: {
              orderId: 'ORDER_001',
              orderNumber: 42,
              customerName: 'Sok Dara',
              customerPhone: '+855 12 345 678',
              items: [
                { productVariantId: 'VAR_1', quantity: 2, lineTotal: 240 },
              ],
              total: 240,
            },
          }),
        );
      }

      return Promise.resolve(
        jsonResponse({ message: 'not found' }, false, 404),
      );
    });
  }

  beforeEach(() => {
    monitoring = { createLog: jest.fn().mockResolvedValue(undefined) };
    service = new SaatmenuClientService(
      monitoring as unknown as IntegrationMonitoringService,
    );
    fetchMock = jest.fn();
    global.fetch = fetchMock;
    lookupMock.mockReset();
    lookupMock.mockResolvedValue([{ address: '203.0.113.10', family: 4 }]);
    // Requests are allowlist-gated by design (see security tests below);
    // default every other test to a config where the configured host is
    // trusted, so they can focus on their own behavior.
    process.env.SAAT_ALLOWED_HOSTS = 'api.saatmenu.com';
  });

  afterEach(() => {
    jest.restoreAllMocks();
    delete process.env.SAAT_ALLOWED_HOSTS;
  });

  describe('getProducts', () => {
    it('returns the mapped catalog for a configured project', async () => {
      mockCatalogEndpoints();

      const { data, total } = await service.getProducts(waterConfig);

      expect(data).toEqual([
        {
          id: 'PRODUCT_001',
          name: 'SAAT Household Water Filter',
          description: 'High-quality water filter for household use.',
          categoryId: 'CAT_FILTER',
          category: 'Filter',
          price: 120,
          currency: 'USD',
          image: 'https://cdn.saatmenu.com/water-filter.jpg',
          images: ['https://cdn.saatmenu.com/water-filter.jpg'],
          variants: [
            {
              id: 'VAR_1',
              name: '',
              sku: 'SKU_1',
              price: 120,
              isDefault: false,
              isActive: true,
              attributes: undefined,
            },
          ],
        },
        {
          id: 'PRODUCT_002',
          name: 'Replacement Filter',
          description:
            'Replacement filter for the SAAT Household Water Filter.',
          categoryId: 'CAT_PART',
          category: 'Replacement Part',
          price: 30,
          currency: 'USD',
          image: undefined,
          images: [],
          variants: [
            {
              id: 'VAR_2',
              name: '',
              sku: 'SKU_2',
              price: 30,
              isDefault: false,
              isActive: true,
              attributes: undefined,
            },
          ],
        },
      ]);
      expect(total).toBe(2);
    });

    it('slices the requested page from the full (bounded) catalog', async () => {
      mockCatalogEndpoints();

      const { data, total } = await service.getProducts(waterConfig, {
        page: 2,
        limit: 1,
      });

      expect(data.map((p) => p.id)).toEqual(['PRODUCT_002']);
      expect(total).toBe(2);
    });

    it('does not report a product without a priced variant in `total`', async () => {
      fetchMock.mockImplementation((url: URL) => {
        const path = url.pathname;

        if (path.endsWith('/products')) {
          return Promise.resolve(
            jsonResponse({
              data: remoteProducts,
              total: remoteProducts.length,
            }),
          );
        }

        if (path.endsWith('/product-categories')) {
          return Promise.resolve(jsonResponse(remoteCategories));
        }

        if (path.endsWith('/product-variants')) {
          // Only PRODUCT_001 has a priced variant.
          return Promise.resolve(
            jsonResponse([
              {
                id: 'VAR_1',
                productId: 'PRODUCT_001',
                price: 120,
                sku: 'SKU_1',
              },
            ]),
          );
        }

        return Promise.resolve(
          jsonResponse({ message: 'not found' }, false, 404),
        );
      });

      const { data, total } = await service.getProducts(waterConfig, {
        page: 1,
        limit: 20,
      });

      expect(data.map((p) => p.id)).toEqual(['PRODUCT_001']);
      expect(total).toBe(1);
    });

    it('treats a priced, active variant without a sku as displayable and sellable (sku is optional upstream)', async () => {
      fetchMock.mockImplementation((url: URL) => {
        const path = url.pathname;

        if (path.endsWith('/products')) {
          return Promise.resolve(
            jsonResponse({ data: [remoteProducts[0]], total: 1 }),
          );
        }

        if (path.endsWith('/product-categories')) {
          return Promise.resolve(jsonResponse(remoteCategories));
        }

        if (path.endsWith('/product-variants')) {
          return Promise.resolve(
            jsonResponse([
              // No `sku` at all — a valid upstream shape since sku is
              // optional; must not be treated as unsellable/hidden.
              { id: 'VAR_NO_SKU', productId: 'PRODUCT_001', price: 90 },
            ]),
          );
        }

        return Promise.resolve(
          jsonResponse({ message: 'not found' }, false, 404),
        );
      });

      const { data, total } = await service.getProducts(waterConfig);

      expect(total).toBe(1);
      expect(data).toHaveLength(1);
      expect(data[0].price).toBe(90);
      expect(data[0].variants).toEqual([
        {
          id: 'VAR_NO_SKU',
          name: '',
          sku: undefined,
          price: 90,
          isDefault: false,
          isActive: true,
          attributes: undefined,
        },
      ]);
    });

    it('excludes an inactive variant from the displayed minimum price', async () => {
      fetchMock.mockImplementation((url: URL) => {
        const path = url.pathname;

        if (path.endsWith('/products')) {
          return Promise.resolve(
            jsonResponse({
              data: [remoteProducts[0]],
              total: 1,
            }),
          );
        }

        if (path.endsWith('/product-categories')) {
          return Promise.resolve(jsonResponse(remoteCategories));
        }

        if (path.endsWith('/product-variants')) {
          return Promise.resolve(
            jsonResponse([
              // Cheaper, but inactive — must not win as the displayed price
              // since placeOrder would refuse to order it.
              {
                id: 'VAR_INACTIVE',
                productId: 'PRODUCT_001',
                price: 10,
                sku: 'SKU_INACTIVE',
                isActive: false,
              },
              {
                id: 'VAR_ACTIVE',
                productId: 'PRODUCT_001',
                price: 100,
                sku: 'SKU_ACTIVE',
              },
            ]),
          );
        }

        return Promise.resolve(
          jsonResponse({ message: 'not found' }, false, 404),
        );
      });

      const { data } = await service.getProducts(waterConfig);

      expect(data).toHaveLength(1);
      expect(data[0].price).toBe(100);
    });

    it('treats a product with only inactive priced variants as unsellable', async () => {
      fetchMock.mockImplementation((url: URL) => {
        const path = url.pathname;

        if (path.endsWith('/products')) {
          return Promise.resolve(
            jsonResponse({
              data: [remoteProducts[0]],
              total: 1,
            }),
          );
        }

        if (path.endsWith('/product-categories')) {
          return Promise.resolve(jsonResponse(remoteCategories));
        }

        if (path.endsWith('/product-variants')) {
          return Promise.resolve(
            jsonResponse([
              {
                id: 'VAR_INACTIVE',
                productId: 'PRODUCT_001',
                price: 10,
                isActive: false,
              },
            ]),
          );
        }

        return Promise.resolve(
          jsonResponse({ message: 'not found' }, false, 404),
        );
      });

      const { data, total } = await service.getProducts(waterConfig);

      expect(data).toEqual([]);
      expect(total).toBe(0);
    });

    it('filters by category id', async () => {
      mockCatalogEndpoints();

      const { data } = await service.getProducts(waterConfig, {
        category: 'CAT_FILTER',
      });

      expect(data.map((p) => p.id)).toEqual(['PRODUCT_001']);
    });

    it('also filters by category display name, for backward compatibility', async () => {
      mockCatalogEndpoints();

      const { data } = await service.getProducts(waterConfig, {
        category: 'Filter',
      });

      expect(data.map((p) => p.id)).toEqual(['PRODUCT_001']);
    });

    it('does not fail the listing when /product-categories fails', async () => {
      fetchMock.mockImplementation((url: URL) => {
        const path = url.pathname;

        if (path.endsWith('/products')) {
          return Promise.resolve(
            jsonResponse({
              data: remoteProducts,
              total: remoteProducts.length,
            }),
          );
        }

        if (path.endsWith('/product-categories')) {
          return Promise.resolve(jsonResponse({ message: 'boom' }, false, 500));
        }

        if (path.endsWith('/product-variants')) {
          return Promise.resolve(jsonResponse(remoteVariants));
        }

        return Promise.resolve(
          jsonResponse({ message: 'not found' }, false, 404),
        );
      });

      const { data } = await service.getProducts(waterConfig);

      expect(data.map((p) => p.id)).toEqual(['PRODUCT_001', 'PRODUCT_002']);
      expect(data[0].category).toBeUndefined();
    });

    it('translates an invalid JSON response into ServiceUnavailableException', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        status: 200,
        json: () =>
          Promise.reject(new SyntaxError('Unexpected end of JSON input')),
      });

      await expect(service.getProducts(waterConfig)).rejects.toThrow(
        ServiceUnavailableException,
      );
    });

    it('returns no products for an unmatched category id', async () => {
      mockCatalogEndpoints();

      const { data } = await service.getProducts(waterConfig, {
        category: 'CAT_NONEXISTENT',
      });

      expect(data).toEqual([]);
    });

    it.each([
      ['FILTER', ['PRODUCT_001', 'PRODUCT_002']],
      ['REPLACEMENT', ['PRODUCT_002']],
      ['household', ['PRODUCT_001', 'PRODUCT_002']],
    ])(
      'matches search %s case-insensitively against name or description',
      async (search, expected) => {
        mockCatalogEndpoints();

        const { data } = await service.getProducts(waterConfig, { search });

        expect(data.map((p) => p.id)).toEqual(expected);
      },
    );

    it('writes a SUCCESS log on completion', async () => {
      mockCatalogEndpoints();

      await service.getProducts(waterConfig);

      expect(monitoring.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          project: ProjectCode.WATER,
          operation: 'GET_PRODUCTS',
          result: IntegrationResult.SUCCESS,
          connectionStatus: ConnectionStatus.CONNECTED,
          httpStatus: 200,
        }),
      );
    });

    it('throws ServiceUnavailableException and writes a 503 FAILURE log when the upstream API fails', async () => {
      fetchMock.mockResolvedValue(
        jsonResponse({ message: 'boom' }, false, 500),
      );

      await expect(service.getProducts(waterConfig)).rejects.toThrow(
        ServiceUnavailableException,
      );
      expect(monitoring.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          result: IntegrationResult.FAILURE,
          connectionStatus: ConnectionStatus.DISCONNECTED,
          httpStatus: 503,
        }),
      );
    });

    it('throws when the /products response is malformed', async () => {
      fetchMock.mockImplementation((url: URL) => {
        if (url.pathname.endsWith('/products')) {
          return Promise.resolve(jsonResponse({ notData: [] }));
        }

        return Promise.resolve(jsonResponse([]));
      });

      await expect(service.getProducts(waterConfig)).rejects.toThrow(
        /malformed/,
      );
    });

    it('omits a product that has no priced variant instead of defaulting its price to 0', async () => {
      fetchMock.mockImplementation((url: URL) => {
        const path = url.pathname;

        if (path.endsWith('/products')) {
          return Promise.resolve(
            jsonResponse({
              data: remoteProducts,
              total: remoteProducts.length,
            }),
          );
        }

        if (path.endsWith('/product-categories')) {
          return Promise.resolve(jsonResponse(remoteCategories));
        }

        if (path.endsWith('/product-variants')) {
          // Only PRODUCT_001 has a priced variant; PRODUCT_002 has none.
          return Promise.resolve(
            jsonResponse([
              {
                id: 'VAR_1',
                productId: 'PRODUCT_001',
                price: 120,
                sku: 'SKU_1',
              },
            ]),
          );
        }

        return Promise.resolve(
          jsonResponse({ message: 'not found' }, false, 404),
        );
      });

      const { data } = await service.getProducts(waterConfig);

      expect(data.map((p) => p.id)).toEqual(['PRODUCT_001']);
    });

    it('bounds the full-catalog scan and fails instead of looping forever when a search filter is applied', async () => {
      fetchMock.mockImplementation((url: URL) => {
        const path = url.pathname;

        if (path.endsWith('/products')) {
          // `total` never matches accumulated length, and pages keep
          // returning data — without a bound this would loop forever.
          return Promise.resolve(
            jsonResponse({
              data: [{ id: 'X', name: 'Endless', categoryId: null }],
              total: Number.MAX_SAFE_INTEGER,
            }),
          );
        }

        if (path.endsWith('/product-categories')) {
          return Promise.resolve(jsonResponse([]));
        }

        if (path.endsWith('/product-variants')) {
          return Promise.resolve(jsonResponse([]));
        }

        return Promise.resolve(
          jsonResponse({ message: 'not found' }, false, 404),
        );
      });

      await expect(
        service.getProducts(waterConfig, { search: 'x' }),
      ).rejects.toThrow(/maximum supported page count/);
    });

    it('swallows monitoring failures and still returns products', async () => {
      mockCatalogEndpoints();
      monitoring.createLog.mockRejectedValue(new Error('db down'));

      const { data } = await service.getProducts(waterConfig);

      expect(data).toHaveLength(2);
    });
  });

  describe('outbound request safety', () => {
    it('fails closed when SAAT_ALLOWED_HOSTS is not configured', async () => {
      delete process.env.SAAT_ALLOWED_HOSTS;

      await expect(service.getProducts(waterConfig)).rejects.toThrow(
        /SAAT_ALLOWED_HOSTS/,
      );

      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('rejects a base URL host that is not on SAAT_ALLOWED_HOSTS', async () => {
      process.env.SAAT_ALLOWED_HOSTS = 'trusted.saatmenu.com';

      await expect(service.getProducts(waterConfig)).rejects.toThrow(
        /allowed hosts list/,
      );

      expect(fetchMock).not.toHaveBeenCalled();
      expect(lookupMock).not.toHaveBeenCalled();
    });

    it('allows a base URL host that is on SAAT_ALLOWED_HOSTS', async () => {
      mockCatalogEndpoints();
      process.env.SAAT_ALLOWED_HOSTS = 'other.saatmenu.com,api.saatmenu.com';

      await expect(service.getProducts(waterConfig)).resolves.toBeDefined();
    });

    it('rejects a non-https API base URL', async () => {
      await expect(
        service.getProducts({
          ...waterConfig,
          baseUrl: 'http://api.saatmenu.com',
        }),
      ).rejects.toThrow(/https/);

      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('rejects a hostname that resolves to a private address (DNS rebinding)', async () => {
      lookupMock.mockResolvedValue([{ address: '10.1.2.3', family: 4 }]);

      await expect(service.getProducts(waterConfig)).rejects.toThrow(
        /resolves to a disallowed address/,
      );

      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('allows a hostname whose resolved addresses are all public', async () => {
      mockCatalogEndpoints();
      lookupMock.mockResolvedValue([
        { address: '203.0.113.10', family: 4 },
        { address: '2001:db8::1', family: 6 },
      ]);

      await expect(service.getProducts(waterConfig)).resolves.toBeDefined();
    });

    it('pins the fetch connection to the resolved+validated addresses', async () => {
      mockCatalogEndpoints();
      lookupMock.mockResolvedValue([{ address: '203.0.113.99', family: 4 }]);

      await service.getProducts(waterConfig);

      const [, options] = fetchMock.mock.calls[0];
      const dispatcher = (options as { dispatcher: unknown }).dispatcher;

      expect(dispatcher).toBeDefined();
    });

    it('preserves a non-root base path when building endpoint URLs', async () => {
      mockCatalogEndpoints();
      process.env.SAAT_ALLOWED_HOSTS = 'api.saatmenu.com';

      await service.getProducts({
        ...waterConfig,
        baseUrl: 'https://api.saatmenu.com/api/v1/',
      });

      const requestedUrls = fetchMock.mock.calls.map(
        (call) => (call[0] as URL).href,
      );

      expect(requestedUrls).toEqual(
        expect.arrayContaining([
          expect.stringContaining('https://api.saatmenu.com/api/v1/products'),
          expect.stringContaining(
            'https://api.saatmenu.com/api/v1/product-categories',
          ),
          expect.stringContaining(
            'https://api.saatmenu.com/api/v1/product-variants',
          ),
        ]),
      );
    });

    it('never auto-follows redirects and applies a bounded timeout signal', async () => {
      mockCatalogEndpoints();

      await service.getProducts(waterConfig);

      expect(fetchMock).toHaveBeenCalledWith(
        expect.any(URL),
        expect.objectContaining({
          redirect: 'manual',
          signal: expect.any(AbortSignal),
        }),
      );
    });

    it('treats a redirect response as a failure instead of trusting it', async () => {
      fetchMock.mockResolvedValue(jsonResponse({}, false, 302));

      await expect(service.getProducts(waterConfig)).rejects.toThrow(
        ServiceUnavailableException,
      );
    });
  });

  describe('getCategories', () => {
    it('returns categories deduplicated by id, keeping distinct categories that share a name', async () => {
      fetchMock.mockResolvedValue(
        jsonResponse([
          { id: 'CAT_A', name: 'Filter' },
          { id: 'CAT_B', name: 'Filter' },
          { id: 'CAT_A', name: 'Filter' },
        ]),
      );

      const categories = await service.getCategories(waterConfig);

      expect(categories).toEqual([
        { id: 'CAT_A', name: 'Filter' },
        { id: 'CAT_B', name: 'Filter' },
      ]);
    });
  });

  describe('testConnection', () => {
    it('reports CONNECTED and logs a success when the probe succeeds', async () => {
      fetchMock.mockResolvedValue(jsonResponse(remoteCategories));

      const result = await service.testConnection(waterConfig);

      expect(result.status).toBe(ConnectionStatus.CONNECTED);
      expect(result.provider).toBe('SaatMenu');
      expect(result.responseTimeMs).toBeGreaterThanOrEqual(0);
      expect(monitoring.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          project: ProjectCode.WATER,
          operation: 'TEST_CONNECTION',
          result: IntegrationResult.SUCCESS,
          connectionStatus: ConnectionStatus.CONNECTED,
          httpStatus: 200,
        }),
      );
    });

    it('reports DISCONNECTED and logs a failure without throwing when the probe fails', async () => {
      fetchMock.mockResolvedValue(
        jsonResponse({ message: 'nope' }, false, 503),
      );

      const result = await service.testConnection(waterConfig);

      expect(result.status).toBe(ConnectionStatus.DISCONNECTED);
      expect(result.message).toContain('503');
      expect(monitoring.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          project: ProjectCode.WATER,
          operation: 'TEST_CONNECTION',
          result: IntegrationResult.FAILURE,
          connectionStatus: ConnectionStatus.DISCONNECTED,
        }),
      );
    });

    it('reports DISCONNECTED when the base URL host is not on the allowlist', async () => {
      const untrustedConfig = {
        ...waterConfig,
        baseUrl: 'https://evil.example.com',
      };

      const result = await service.testConnection(untrustedConfig);

      expect(result.status).toBe(ConnectionStatus.DISCONNECTED);
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('getProductDetails', () => {
    it('returns the matching product', async () => {
      mockCatalogEndpoints();

      const product = await service.getProductDetails(
        waterConfig,
        'PRODUCT_002',
      );

      expect(product.name).toBe('Replacement Filter');
      expect(monitoring.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          operation: 'GET_PRODUCT_DETAIL',
          result: IntegrationResult.SUCCESS,
          httpStatus: 200,
        }),
      );
    });

    it('throws NotFoundException and writes a CONNECTED 404 FAILURE log for an unknown product id', async () => {
      mockCatalogEndpoints();

      await expect(
        service.getProductDetails(waterConfig, 'MISSING'),
      ).rejects.toThrow(/MISSING/);

      expect(monitoring.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          operation: 'GET_PRODUCT_DETAIL',
          result: IntegrationResult.FAILURE,
          connectionStatus: ConnectionStatus.CONNECTED,
          httpStatus: 404,
        }),
      );
    });

    it('writes a DISCONNECTED FAILURE log for a genuine upstream failure', async () => {
      fetchMock.mockResolvedValue(
        jsonResponse({ message: 'boom' }, false, 500),
      );

      await expect(
        service.getProductDetails(waterConfig, 'PRODUCT_001'),
      ).rejects.toThrow(ServiceUnavailableException);

      expect(monitoring.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          operation: 'GET_PRODUCT_DETAIL',
          result: IntegrationResult.FAILURE,
          connectionStatus: ConnectionStatus.DISCONNECTED,
          httpStatus: 503,
        }),
      );
    });
  });

  describe('checkout', () => {
    const request = {
      project: ProjectCode.WATER,
      productId: 'PRODUCT_001',
      quantity: 1,
    };

    it('creates a pending checkout session for an existing product', async () => {
      mockCatalogEndpoints();

      const response = await service.checkout(waterConfig, request);

      expect(response).toEqual({
        checkoutUrl: 'https://saatmenu.com/checkout/PRODUCT_001',
        sessionId: expect.any(String),
        status: 'PENDING',
      });
      expect(monitoring.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          operation: 'CHECKOUT',
          result: IntegrationResult.SUCCESS,
          connectionStatus: ConnectionStatus.CONNECTED,
          httpStatus: 200,
        }),
      );
    });

    it('throws NotFoundException with a 404 log for an unknown product', async () => {
      mockCatalogEndpoints();

      await expect(
        service.checkout(waterConfig, { ...request, productId: 'MISSING' }),
      ).rejects.toThrow(NotFoundException);

      expect(monitoring.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          operation: 'CHECKOUT',
          result: IntegrationResult.FAILURE,
          httpStatus: 404,
        }),
      );
    });

    it('rejects checkout for a product that exists but has no priced variant', async () => {
      fetchMock.mockImplementation((url: URL) => {
        const path = url.pathname;

        if (path.endsWith('/products')) {
          return Promise.resolve(
            jsonResponse({
              data: remoteProducts,
              total: remoteProducts.length,
            }),
          );
        }

        if (path.endsWith('/product-categories')) {
          return Promise.resolve(jsonResponse(remoteCategories));
        }

        if (path.endsWith('/product-variants')) {
          // PRODUCT_001 (the requested id) has no priced variant.
          return Promise.resolve(
            jsonResponse([
              { id: 'VAR_2', productId: 'PRODUCT_002', price: 30 },
            ]),
          );
        }

        return Promise.resolve(
          jsonResponse({ message: 'not found' }, false, 404),
        );
      });

      await expect(service.checkout(waterConfig, request)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('writes a FAILURE log when the upstream API is unreachable', async () => {
      fetchMock.mockRejectedValue(new Error('network down'));

      await expect(service.checkout(waterConfig, request)).rejects.toThrow(
        ServiceUnavailableException,
      );
      expect(monitoring.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          operation: 'CHECKOUT',
          result: IntegrationResult.FAILURE,
          httpStatus: 500,
        }),
      );
    });
  });

  describe('placeOrder', () => {
    const orderRequest = {
      project: ProjectCode.WATER,
      productId: 'PRODUCT_001',
      quantity: 2,
      customerName: 'Sok Dara',
      customerPhone: '+855 12 345 678',
      idempotencyKey: '11111111-1111-4111-8111-111111111111',
    };

    it("places an order against the product's cheapest variant and returns the invoice", async () => {
      mockCatalogEndpoints();

      const invoice = await service.placeOrder(waterConfig, orderRequest);

      expect(invoice).toEqual({
        orderId: 'ORDER_001',
        orderNumber: 42,
        customerName: 'Sok Dara',
        customerPhone: '+855 12 345 678',
        items: [{ productId: 'PRODUCT_001', quantity: 2, lineTotal: 240 }],
        total: 240,
        currency: 'USD',
      });
      expect(monitoring.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          operation: 'PLACE_ORDER',
          result: IntegrationResult.SUCCESS,
          connectionStatus: ConnectionStatus.CONNECTED,
          httpStatus: 200,
        }),
      );
    });

    it('throws NotFoundException with a 404 log for an unknown product', async () => {
      mockCatalogEndpoints();

      await expect(
        service.placeOrder(waterConfig, {
          ...orderRequest,
          productId: 'MISSING',
        }),
      ).rejects.toThrow(NotFoundException);

      expect(monitoring.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          operation: 'PLACE_ORDER',
          result: IntegrationResult.FAILURE,
          httpStatus: 404,
        }),
      );
    });

    it('orders the caller-selected productVariantId instead of the cheapest variant', async () => {
      fetchMock.mockImplementation((url: URL) => {
        const path = url.pathname;

        if (path.endsWith('/products')) {
          return Promise.resolve(
            jsonResponse({ data: [remoteProducts[0]], total: 1 }),
          );
        }

        if (path.endsWith('/product-categories')) {
          return Promise.resolve(jsonResponse(remoteCategories));
        }

        if (path.endsWith('/product-variants')) {
          return Promise.resolve(
            jsonResponse([
              { id: 'VAR_CHEAP', productId: 'PRODUCT_001', price: 10 },
              { id: 'VAR_PICKED', productId: 'PRODUCT_001', price: 200 },
            ]),
          );
        }

        if (path.endsWith('/orders/merchant')) {
          return Promise.resolve(
            jsonResponse({
              invoice: {
                orderId: 'ORDER_002',
                customerName: 'Sok Dara',
                customerPhone: '+855 12 345 678',
                items: [
                  {
                    productVariantId: 'VAR_PICKED',
                    quantity: 2,
                    lineTotal: 400,
                  },
                ],
                total: 400,
              },
            }),
          );
        }

        return Promise.resolve(
          jsonResponse({ message: 'not found' }, false, 404),
        );
      });

      const invoice = await service.placeOrder(waterConfig, {
        ...orderRequest,
        productVariantId: 'VAR_PICKED',
      });

      expect(invoice.total).toBe(400);
    });

    it('rejects a caller-selected productVariantId that belongs to a different product', async () => {
      mockCatalogEndpoints();

      await expect(
        service.placeOrder(waterConfig, {
          ...orderRequest,
          productId: 'PRODUCT_001',
          productVariantId: 'VAR_2', // belongs to PRODUCT_002
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('auto-selects the cheapest active variant even when none of them have a sku', async () => {
      fetchMock.mockImplementation((url: URL) => {
        const path = url.pathname;

        if (path.endsWith('/products')) {
          return Promise.resolve(
            jsonResponse({ data: [remoteProducts[0]], total: 1 }),
          );
        }

        if (path.endsWith('/product-categories')) {
          return Promise.resolve(jsonResponse(remoteCategories));
        }

        if (path.endsWith('/product-variants')) {
          // Neither variant has a sku — must still be orderable.
          return Promise.resolve(
            jsonResponse([
              { id: 'VAR_CHEAP', productId: 'PRODUCT_001', price: 50 },
              { id: 'VAR_PRICEY', productId: 'PRODUCT_001', price: 150 },
            ]),
          );
        }

        if (path.endsWith('/orders/merchant')) {
          return Promise.resolve(
            jsonResponse({
              invoice: {
                orderId: 'ORDER_003',
                customerName: 'Sok Dara',
                customerPhone: '+855 12 345 678',
                items: [
                  {
                    productVariantId: 'VAR_CHEAP',
                    quantity: 2,
                    lineTotal: 100,
                  },
                ],
                total: 100,
              },
            }),
          );
        }

        return Promise.resolve(
          jsonResponse({ message: 'not found' }, false, 404),
        );
      });

      const invoice = await service.placeOrder(waterConfig, orderRequest);

      expect(invoice.total).toBe(100);
    });

    it('writes a FAILURE log when the upstream order API is unreachable', async () => {
      fetchMock.mockImplementation((url: URL) => {
        const path = url.pathname;

        if (path.endsWith('/products')) {
          return Promise.resolve(
            jsonResponse({
              data: remoteProducts,
              total: remoteProducts.length,
            }),
          );
        }

        if (path.endsWith('/product-categories')) {
          return Promise.resolve(jsonResponse(remoteCategories));
        }

        if (path.endsWith('/product-variants')) {
          return Promise.resolve(jsonResponse(remoteVariants));
        }

        if (path.endsWith('/orders/merchant')) {
          return Promise.reject(new Error('network down'));
        }

        return Promise.resolve(
          jsonResponse({ message: 'not found' }, false, 404),
        );
      });

      await expect(
        service.placeOrder(waterConfig, orderRequest),
      ).rejects.toThrow(ServiceUnavailableException);
      expect(monitoring.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          operation: 'PLACE_ORDER',
          result: IntegrationResult.FAILURE,
          httpStatus: 500,
        }),
      );
    });

    it('retrying the same logical order resends the identical idempotency key and returns the original order', async () => {
      // Simulates: SaatMenu commits the order on attempt 1, but the response
      // is lost to the caller (e.g. the ten-second client timeout) before it
      // can be read. The caller retries the same logical order — our
      // placeOrder must resend the exact same idempotencyKey it was given
      // (not a freshly generated one), so SaatMenu's own idempotency on that
      // key returns the already-committed order rather than creating a
      // second one.
      const capturedOrderBodies: Array<{ idempotencyKey: string }> = [];
      let orderCallCount = 0;

      fetchMock.mockImplementation((url: URL, init?: RequestInit) => {
        const path = url.pathname;

        if (path.endsWith('/products')) {
          return Promise.resolve(
            jsonResponse({
              data: remoteProducts,
              total: remoteProducts.length,
            }),
          );
        }

        if (path.endsWith('/product-categories')) {
          return Promise.resolve(jsonResponse(remoteCategories));
        }

        if (path.endsWith('/product-variants')) {
          return Promise.resolve(jsonResponse(remoteVariants));
        }

        if (path.endsWith('/orders/merchant')) {
          orderCallCount += 1;
          capturedOrderBodies.push(
            JSON.parse(init?.body as string) as { idempotencyKey: string },
          );

          if (orderCallCount === 1) {
            // Attempt 1: upstream commits the order, but the caller never
            // sees this response (simulated as a network failure here).
            return Promise.reject(new Error('response lost'));
          }

          // Attempt 2 (retry, same idempotencyKey): SaatMenu recognizes the
          // key and returns the SAME order that attempt 1 already created.
          return Promise.resolve(
            jsonResponse({
              invoice: {
                orderId: 'ORDER_001',
                customerName: 'Sok Dara',
                customerPhone: '+855 12 345 678',
                items: [
                  { productVariantId: 'VAR_1', quantity: 2, lineTotal: 240 },
                ],
                total: 240,
              },
            }),
          );
        }

        return Promise.resolve(
          jsonResponse({ message: 'not found' }, false, 404),
        );
      });

      await expect(
        service.placeOrder(waterConfig, orderRequest),
      ).rejects.toThrow(ServiceUnavailableException);

      const retryInvoice = await service.placeOrder(waterConfig, orderRequest);

      expect(retryInvoice.orderId).toBe('ORDER_001');
      expect(capturedOrderBodies).toHaveLength(2);
      expect(capturedOrderBodies[0].idempotencyKey).toBe(
        orderRequest.idempotencyKey,
      );
      expect(capturedOrderBodies[1].idempotencyKey).toBe(
        orderRequest.idempotencyKey,
      );
    });

    it('recovers a committed order on retry even after the product becomes unavailable', async () => {
      // Same "response lost" scenario as above, but the product sells out
      // (dropped from /products, e.g. isAvailable=true no longer matches)
      // between attempt 1 and the retry. A fresh availability check on the
      // retry would 404 it, so this only works if placeOrder replays the
      // variant it already resolved on attempt 1 instead of re-validating.
      let productStillAvailable = true;
      let orderCallCount = 0;
      const orderVariantIds: string[] = [];

      fetchMock.mockImplementation((url: URL, init?: RequestInit) => {
        const path = url.pathname;

        if (path.endsWith('/products')) {
          const data = productStillAvailable
            ? remoteProducts
            : remoteProducts.filter((p) => p.id !== 'PRODUCT_001');

          return Promise.resolve(jsonResponse({ data, total: data.length }));
        }

        if (path.endsWith('/product-categories')) {
          return Promise.resolve(jsonResponse(remoteCategories));
        }

        if (path.endsWith('/product-variants')) {
          return Promise.resolve(jsonResponse(remoteVariants));
        }

        if (path.endsWith('/orders/merchant')) {
          orderCallCount += 1;
          const body = JSON.parse(init?.body as string) as {
            items: Array<{ productVariantId: string }>;
          };
          orderVariantIds.push(body.items[0].productVariantId);

          if (orderCallCount === 1) {
            // Attempt 1 commits upstream, but the response is lost — and
            // the product sells out immediately after.
            productStillAvailable = false;
            return Promise.reject(new Error('response lost'));
          }

          return Promise.resolve(
            jsonResponse({
              invoice: {
                orderId: 'ORDER_001',
                customerName: 'Sok Dara',
                customerPhone: '+855 12 345 678',
                items: [
                  { productVariantId: 'VAR_1', quantity: 2, lineTotal: 240 },
                ],
                total: 240,
              },
            }),
          );
        }

        return Promise.resolve(
          jsonResponse({ message: 'not found' }, false, 404),
        );
      });

      await expect(
        service.placeOrder(waterConfig, orderRequest),
      ).rejects.toThrow(ServiceUnavailableException);

      // Without replay, this retry would 404 (NotFoundException) because
      // the product no longer appears in a fresh /products fetch.
      const retryInvoice = await service.placeOrder(waterConfig, orderRequest);

      expect(retryInvoice.orderId).toBe('ORDER_001');
      expect(orderCallCount).toBe(2);
      expect(orderVariantIds).toEqual(['VAR_1', 'VAR_1']);
    });
  });

  describe('paymentResult', () => {
    it('returns the mocked successful payment result regardless of payload', async () => {
      const result = await service.paymentResult(waterConfig, {});

      expect(result.status).toBe('SUCCESS');
      expect(result.referenceId).toBe('MOCK_REFERENCE_001');
      expect(result.transactionId).toBe('MOCK_TRANSACTION_001');
    });

    it('logs the PAYMENT_RESULT operation as successful', async () => {
      await service.paymentResult(waterConfig, { transactionId: 'TXN_1' });

      expect(monitoring.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          operation: 'PAYMENT_RESULT',
          result: IntegrationResult.SUCCESS,
          connectionStatus: ConnectionStatus.CONNECTED,
          httpStatus: 200,
        }),
      );
    });
  });

  describe('webhook', () => {
    it('echoes the received event', async () => {
      const response = await service.webhook(waterConfig, {
        event: 'payment_success',
      });

      expect(response).toEqual({
        success: true,
        received: true,
        event: 'payment_success',
      });
    });

    it('logs the WEBHOOK operation including the event name', async () => {
      await service.webhook(waterConfig, { event: 'payment_failure' });

      expect(monitoring.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          operation: 'WEBHOOK',
          result: IntegrationResult.SUCCESS,
          message: 'Webhook event: payment_failure',
        }),
      );
    });
  });
});
