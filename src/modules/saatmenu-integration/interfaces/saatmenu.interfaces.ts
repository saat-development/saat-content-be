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
