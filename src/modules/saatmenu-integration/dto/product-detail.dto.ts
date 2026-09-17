import { ProductVariantDto } from './product-variant.dto';

export class ProductDetailsDto {
  id!: string;
  name!: string;
  description?: string;
  price?: number;
  currency?: string;
  categoryId?: string;
  categoryName?: string;
  image?: string;
  images?: string[];
  isAvailable?: boolean;
  productType?: string;
  brand?: string;
  specifications?: Record<string, string>;
  variants?: ProductVariantDto[];
}
