import { Injectable } from '@nestjs/common';
import { ProductListQueryDto } from '../dto/product-list-query.dto';
import { MerchantResolverService } from './merchant-resolver.service';
import { SaatmenuClientService } from './saatmenu-client.service';
import { MapperService } from './mapper.service';
import { ProjectCode } from '../../../common/enums/project-code.enum';

@Injectable()
export class ProductService {
  constructor(
    private readonly merchantResolverService: MerchantResolverService,
    private readonly saatmenuClientService: SaatmenuClientService,
    private readonly mapperService: MapperService,
  ) {}

  async getProducts(query: ProductListQueryDto) {
    const merchantConfig = await this.merchantResolverService.resolve(
      query.project,
    );
    const page = query.page || 1;
    const limit = query.limit || 20;
    const { data, total } = await this.saatmenuClientService.getProducts(
      merchantConfig,
      {
        search: query.search,
        category: query.category,
        page,
        limit,
      },
    );

    return {
      data: data.map((product) =>
        this.mapperService.mapProductSummary(product),
      ),
      page,
      limit,
      total,
    };
  }

  async getCategories(project: ProjectCode) {
    const merchantConfig = await this.merchantResolverService.resolve(project);

    return this.saatmenuClientService.getCategories(merchantConfig);
  }

  async getProductDetail(project: ProjectCode, productId: string) {
    const merchantConfig = await this.merchantResolverService.resolve(project);
    const product = await this.saatmenuClientService.getProductDetails(
      merchantConfig,
      productId,
    );

    return this.mapperService.mapProductDetail(product);
  }
}
