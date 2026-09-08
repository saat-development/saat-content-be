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
}
