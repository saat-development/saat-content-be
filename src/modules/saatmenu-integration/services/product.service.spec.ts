import { ProjectCode } from '../../../common/enums/project-code.enum';
import {
  MerchantConfig,
  SaatMenuProduct,
} from '../interfaces/saatmenu.interfaces';
import { ProductListQueryDto } from '../dto/product-list-query.dto';
import { MapperService } from './mapper.service';
import { ProductService } from './product.service';
import { MerchantResolverService } from './merchant-resolver.service';
import { SaatmenuClientService } from './saatmenu-client.service';

describe('ProductService', () => {
  let service: ProductService;
  let merchantResolver: { resolve: jest.Mock };
  let client: { getProducts: jest.Mock; getProductDetails: jest.Mock };
  let mapper: {
    mapProductSummary: jest.Mock;
    mapProductDetail: jest.Mock;
  };

  const config: MerchantConfig = {
    project: ProjectCode.WATER,
    merchantId: 'MERCHANT_001',
    apiKey: 'key',
    baseUrl: 'https://api.saatmenu.com',
  };

  const products: SaatMenuProduct[] = [
    { id: 'P1', name: 'Filter', price: 120, currency: 'USD' },
    { id: 'P2', name: 'Replacement', price: 30, currency: 'USD' },
    { id: 'P3', name: 'Detergent', price: 25, currency: 'USD' },
  ];

  beforeEach(() => {
    merchantResolver = { resolve: jest.fn().mockResolvedValue(config) };
    client = {
      getProducts: jest
        .fn()
        .mockResolvedValue({ data: products, total: products.length }),
      getProductDetails: jest.fn(),
    };
    mapper = {
      mapProductSummary: jest
        .fn()
        .mockImplementation((product) => ({ id: product.id })),
      mapProductDetail: jest.fn(),
    };

    service = new ProductService(
      merchantResolver as unknown as MerchantResolverService,
      client as unknown as SaatmenuClientService,
      mapper as unknown as MapperService,
    );
  });

  describe('getProducts', () => {
    it('resolves the merchant and forwards search, category, page and limit', async () => {
      await service.getProducts({
        project: ProjectCode.WATER,
        search: 'filter',
        category: 'CAT_FILTER',
        page: 2,
        limit: 10,
      });

      expect(merchantResolver.resolve).toHaveBeenCalledWith(ProjectCode.WATER);
      expect(client.getProducts).toHaveBeenCalledWith(config, {
        search: 'filter',
        category: 'CAT_FILTER',
        page: 2,
        limit: 10,
      });
    });

    it('defaults page to 1 and limit to 20 when not provided', async () => {
      await service.getProducts({
        project: ProjectCode.WATER,
      } as ProductListQueryDto);

      expect(client.getProducts).toHaveBeenCalledWith(
        config,
        expect.objectContaining({ page: 1, limit: 20 }),
      );
    });

    it('maps every returned product to a summary DTO', async () => {
      const result = await service.getProducts({
        project: ProjectCode.WATER,
      } as ProductListQueryDto);

      expect(mapper.mapProductSummary).toHaveBeenCalledTimes(3);
      expect(result.data).toEqual([{ id: 'P1' }, { id: 'P2' }, { id: 'P3' }]);
    });

    it('passes through the total, page and limit reported by the client', async () => {
      client.getProducts.mockResolvedValue({ data: [products[0]], total: 7 });

      const result = await service.getProducts({
        project: ProjectCode.WATER,
        page: 3,
        limit: 1,
      });

      expect(result).toEqual({
        data: [{ id: 'P1' }],
        page: 3,
        limit: 1,
        total: 7,
      });
    });
  });

  describe('getProductDetail', () => {
    it('resolves the merchant, fetches details and maps the result', async () => {
      const detail: SaatMenuProduct = {
        id: 'P1',
        name: 'Filter',
        price: 120,
        currency: 'USD',
      };
      client.getProductDetails.mockResolvedValue(detail);
      mapper.mapProductDetail.mockReturnValue({ id: 'P1', name: 'Filter' });

      const result = await service.getProductDetail(ProjectCode.WASH, 'P1');

      expect(merchantResolver.resolve).toHaveBeenCalledWith(ProjectCode.WASH);
      expect(client.getProductDetails).toHaveBeenCalledWith(config, 'P1');
      expect(mapper.mapProductDetail).toHaveBeenCalledWith(detail);
      expect(result).toEqual({ id: 'P1', name: 'Filter' });
    });
  });
});
