export class ProductVariantDto {
  id!: string;
  name!: string;
  sku?: string;
  price!: number;
  isDefault!: boolean;
  isActive!: boolean;
  attributes?: Record<string, string>;
}
