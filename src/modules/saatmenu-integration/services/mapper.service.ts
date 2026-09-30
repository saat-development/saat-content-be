import { Injectable } from '@nestjs/common';
import {
  SaatMenuProduct,
  SaatMenuCheckoutResponse,
  SaatMenuInvoice,
  SaatMenuPaymentResult,
} from '../interfaces/saatmenu.interfaces';

import { ProductDetailsDto } from '../dto/product-detail.dto';
import { CheckoutResponseDto } from '../dto/checkout-response.dto';
import { InvoiceDto } from '../dto/invoice.dto';
import { PaymentResultDto } from '../dto/payment-result.dto';
import { ProductSummaryDto } from '../dto/product-summary.dto';

@Injectable()
export class MapperService {
  mapProductDetail(product: SaatMenuProduct): ProductDetailsDto {
    return {
      id: product.id,
      name: product.name,
      description: product.description ?? '',
      price: product.price ?? undefined,
      currency: product.currency,
      categoryId: product.categoryId,
      categoryName: product.category,
      image: product.image,
      images: product.images,
      isAvailable: product.isAvailable,
      productType: product.productType,
      brand: product.brand,
      specifications: product.specifications,
      variants: product.variants,
    };
  }

  mapProductSummary(product: SaatMenuProduct): ProductSummaryDto {
    if (product.price === null) {
      // Callers (SaatmenuClientService.getProducts) already omit unpriced
      // products before mapping; a null price here means that invariant was
      // violated, so fail loudly instead of fabricating a $0 price.
      throw new Error(`Cannot summarize product ${product.id} without a price`);
    }

    return {
      id: product.id,
      name: product.name,
      description: product.description ?? '',
      price: product.price,
      currency: product.currency,
      categoryId: product.categoryId,
      categoryName: product.category,
      image: product.image,
      isAvailable: product.isAvailable,
      productType: product.productType,
      brand: product.brand,
      specifications: product.specifications,
      variants: product.variants,
    };
  }

  mapCheckoutResponse(response: SaatMenuCheckoutResponse): CheckoutResponseDto {
    return {
      checkoutUrl: response.checkoutUrl,
      sessionId: response.sessionId,
      status: response.status,
    };
  }

  mapInvoice(invoice: SaatMenuInvoice): InvoiceDto {
    return {
      orderId: invoice.orderId,
      orderNumber: invoice.orderNumber,
      customerName: invoice.customerName,
      customerPhone: invoice.customerPhone,
      items: invoice.items.map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
        lineTotal: item.lineTotal,
      })),
      total: invoice.total,
      currency: invoice.currency,
    };
  }

  mapPaymentResult(result: SaatMenuPaymentResult): PaymentResultDto {
    return {
      status: result.status,
      message: result.message ?? '',
      referenceId: result.referenceId ?? '',
      transactionId: result.transactionId ?? '',
    };
  }
}
