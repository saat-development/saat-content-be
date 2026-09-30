import { ProjectCode } from '../../../common/enums/project-code.enum';

export interface MerchantConfig {
  project: ProjectCode;
  merchantId: string;
  apiKey: string;
  baseUrl: string;
  brand?: string;
  webhookUrl?: string;
  returnUrl?: string;
}

export interface SaatMenuProductVariant {
  id: string;
  name: string;
  /** Optional upstream: some SaatMenu catalog entries don't (yet) carry a sku — must not gate saleability/orderability on its presence. */
  sku?: string;
  price: number;
  isDefault: boolean;
  isActive: boolean;
  attributes?: Record<string, string>;
}

export interface SaatMenuProduct {
  id: string;
  name: string;
  description?: string;
  categoryId?: string;
  category?: string;
  price: number | null;
  currency: string;
  image?: string;
  images?: string[];
  isAvailable?: boolean;
  productType?: string;
  brand?: string;
  specifications?: Record<string, string>;
  variants?: SaatMenuProductVariant[];
}

export interface SaatMenuCategory {
  id: string;
  name: string;
}

export interface ProductQuery {
  project: ProjectCode;
  search?: string;
  category?: string;
  page?: number;
  limit?: number;
}

export interface SaatMenuCheckoutRequest {
  project: ProjectCode;
  productId: string;
  quantity: number;
  customerName?: string;
  customerEmail?: string;
}

export type CheckoutRequest = SaatMenuCheckoutRequest;

export interface SaatMenuCheckoutResponse {
  checkoutUrl: string;
  sessionId: string;
  status: string;
}

export interface SaatMenuOrderRequest {
  project: ProjectCode;
  productId: string;
  /** Caller-selected variant. When omitted, the cheapest active variant is auto-selected (legacy behavior for callers without a variant picker). */
  productVariantId?: string;
  quantity: number;
  customerName: string;
  customerPhone: string;
  idempotencyKey: string;
}

export interface SaatMenuOrderItem {
  productId: string;
  quantity: number;
  lineTotal: number;
}

export interface SaatMenuInvoice {
  orderId: string;
  /** Human-readable sequential order number (e.g. 42), shown to the customer instead of orderId. */
  orderNumber: number;
  customerName: string;
  customerPhone: string;
  items: SaatMenuOrderItem[];
  total: number;
  currency: string;
}

export interface SaatMenuPaymentResult {
  status: string;
  message?: string;
  referenceId?: string;
  transactionId?: string;
}

export interface SaatMenuWebhookEvent {
  event: string;
  transactionId?: string;
  status?: string;
  timestamp?: string;
}
