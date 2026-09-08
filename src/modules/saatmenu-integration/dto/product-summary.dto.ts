export class ProductSummaryDto {
  id!: string;
  name!: string;
  price!: number;
  currency!: string;
  categoryId?: string;
  categoryName?: string;
  image?: string;
}
