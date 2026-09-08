import { Injectable } from '@nestjs/common';
import {
  SaatMenuProduct,
  SaatMenuCheckoutResponse,
  SaatMenuPaymentResult,
} from '../interfaces/saatmenu.interfaces';

import { ProductDetailsDto } from '../dto/product-detail.dto';
import { CheckoutResponseDto } from '../dto/checkout-response.dto';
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
      price: product.price,
      currency: product.currency,
      categoryId: product.categoryId,
      categoryName: product.category,
      image: product.image,
    };
  }

  mapCheckoutResponse(response: SaatMenuCheckoutResponse): CheckoutResponseDto {
    return {
      checkoutUrl: response.checkoutUrl,
      sessionId: response.sessionId,
      status: response.status,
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
