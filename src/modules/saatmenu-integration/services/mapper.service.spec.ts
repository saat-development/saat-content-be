import { MapperService } from './mapper.service';

describe('MapperService', () => {
  let service: MapperService;

  const fullProduct = {
    id: 'PRODUCT_001',
    name: 'Water Filter',
    description: 'A filter',
    categoryId: 'CAT_FILTER',
    category: 'Filter',
    price: 120,
    currency: 'USD',
    image: 'https://cdn.example.com/water-filter.jpg',
    images: [
      'https://cdn.example.com/water-filter.jpg',
      'https://cdn.example.com/water-filter-2.jpg',
    ],
  };

  beforeEach(() => {
    service = new MapperService();
  });

  describe('mapProductDetail', () => {
    it('maps every field of a full product payload', () => {
      const result = service.mapProductDetail(fullProduct);

      expect(result).toEqual({
        id: 'PRODUCT_001',
        name: 'Water Filter',
        description: 'A filter',
        price: 120,
        currency: 'USD',
        categoryId: 'CAT_FILTER',
        categoryName: 'Filter',
        image: 'https://cdn.example.com/water-filter.jpg',
        images: [
          'https://cdn.example.com/water-filter.jpg',
          'https://cdn.example.com/water-filter-2.jpg',
        ],
      });
    });

    it('defaults description to an empty string when missing', () => {
      const { description, ...productWithoutDescription } = fullProduct;

      const result = service.mapProductDetail(productWithoutDescription);

      expect(result.description).toBe('');
    });

    it('maps the category display name to categoryName, not category', () => {
      const result = service.mapProductDetail(fullProduct);

      expect(result).not.toHaveProperty('category');
      expect(result.categoryName).toBe('Filter');
    });

    it('maps a null price to undefined instead of fabricating a value', () => {
      const result = service.mapProductDetail({ ...fullProduct, price: null });

      expect(result.price).toBeUndefined();
    });
  });

  describe('mapProductSummary', () => {
    it('maps only summary fields', () => {
      const result = service.mapProductSummary(fullProduct);

      expect(result).toEqual({
        id: 'PRODUCT_001',
        name: 'Water Filter',
        description: 'A filter',
        price: 120,
        currency: 'USD',
        categoryId: 'CAT_FILTER',
        categoryName: 'Filter',
        image: 'https://cdn.example.com/water-filter.jpg',
      });
    });

    it('omits category and the images gallery even when present', () => {
      const result = service.mapProductSummary(fullProduct);

      expect(result).not.toHaveProperty('category');
      expect(result).not.toHaveProperty('images');
    });

    it('throws rather than defaulting a null price to zero', () => {
      expect(() =>
        service.mapProductSummary({ ...fullProduct, price: null }),
      ).toThrow(/without a price/);
    });
  });

  describe('mapCheckoutResponse', () => {
    it('passes through the checkout fields', () => {
      const result = service.mapCheckoutResponse({
        checkoutUrl: 'https://saatmenu.com/checkout/1',
        sessionId: 'SESSION_001',
        status: 'PENDING',
      });

      expect(result).toEqual({
        checkoutUrl: 'https://saatmenu.com/checkout/1',
        sessionId: 'SESSION_001',
        status: 'PENDING',
      });
    });
  });

  describe('mapPaymentResult', () => {
    it('maps a fully populated payment result', () => {
      const result = service.mapPaymentResult({
        status: 'SUCCESS',
        message: 'Payment processed successfully.',
        referenceId: 'REF_001',
        transactionId: 'TXN_001',
      });

      expect(result).toEqual({
        status: 'SUCCESS',
        message: 'Payment processed successfully.',
        referenceId: 'REF_001',
        transactionId: 'TXN_001',
      });
    });

    it.each(['message', 'referenceId', 'transactionId'] as const)(
      'defaults %s to an empty string when missing',
      (field) => {
        const input = {
          status: 'FAILED',
          message: 'declined',
          referenceId: 'ref',
          transactionId: 'txn',
        };
        delete input[field];

        const result = service.mapPaymentResult(input);

        expect(result[field]).toBe('');
        expect(result.status).toBe('FAILED');
      },
    );
  });

  describe('mapInvoice', () => {
    it('maps every field, including the human-readable orderNumber', () => {
      const result = service.mapInvoice({
        orderId: 'ORDER_001',
        orderNumber: 42,
        customerName: 'Sok Dara',
        customerPhone: '+855 12 345 678',
        items: [{ productId: 'PRODUCT_001', quantity: 2, lineTotal: 240 }],
        total: 240,
        currency: 'USD',
      });

      expect(result).toEqual({
        orderId: 'ORDER_001',
        orderNumber: 42,
        customerName: 'Sok Dara',
        customerPhone: '+855 12 345 678',
        items: [{ productId: 'PRODUCT_001', quantity: 2, lineTotal: 240 }],
        total: 240,
        currency: 'USD',
      });
    });
  });
});
