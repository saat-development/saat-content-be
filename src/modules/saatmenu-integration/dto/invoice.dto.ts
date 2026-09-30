export class InvoiceItemDto {
  productId!: string;
  quantity!: number;
  lineTotal!: number;
}

export class InvoiceDto {
  orderId!: string;
  /** Human-readable sequential order number (e.g. 42), shown to the customer instead of orderId. */
  orderNumber!: number;
  customerName!: string;
  customerPhone!: string;
  items!: InvoiceItemDto[];
  total!: number;
  currency!: string;
}
