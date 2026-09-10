export class InvoiceItemDto {
  productId!: string;
  quantity!: number;
  lineTotal!: number;
}

export class InvoiceDto {
  orderId!: string;
  customerName!: string;
  customerPhone!: string;
  items!: InvoiceItemDto[];
  total!: number;
  currency!: string;
}
