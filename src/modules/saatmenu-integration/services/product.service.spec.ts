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
      getProducts: jest.fn().mockResolvedValue(products),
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
    it('resolves the merchant and forwards search and category filters', async () => {
      await service.getProducts({
        project: ProjectCode.WATER,
        search: 'filter',
        category: 'Filter',
      } as ProductListQueryDto);

      expect(merchantResolver.resolve).toHaveBeenCalledWith(ProjectCode.WATER);
      expect(client.getProducts).toHaveBeenCalledWith(config, {
        search: 'filter',
        category: 'Filter',
      });
    });

    it('maps every product to a summary DTO', async () => {
      const result = await service.getProducts({
        project: ProjectCode.WATER,
      } as ProductListQueryDto);

      expect(mapper.mapProductSummary).toHaveBeenCalledTimes(3);
      expect(result.data).toEqual([{ id: 'P1' }, { id: 'P2' }, { id: 'P3' }]);
    });

    it('defaults limit to the full catalog length when not provided', async () => {
      const result = await service.getProducts({
        project: ProjectCode.WATER,
      } as ProductListQueryDto);

      expect(result.limit).toBe(3);
      expect(result.page).toBe(1);
      expect(result.data).toHaveLength(3);
    });

    it('slices the products for the requested page', async () => {
      const result = await service.getProducts({
        project: ProjectCode.WATER,
        page: 2,
        limit: 2,
      });

      expect(result.data).toEqual([{ id: 'P3' }]);
      expect(result.page).toBe(2);
      expect(result.limit).toBe(2);
    });

    it('returns an empty page beyond the catalog bounds', async () => {
      const result = await service.getProducts({
        project: ProjectCode.WATER,
        page: 5,
        limit: 2,
      });

      expect(result.data).toEqual([]);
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
