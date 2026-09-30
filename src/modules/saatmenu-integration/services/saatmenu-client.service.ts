import {
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { lookup } from 'dns/promises';
import { isIP } from 'net';
import { Agent } from 'undici';
import { IntegrationResult } from '../../../common/enums/integration-result.enum';
import { ConnectionStatus } from '../../../common/enums/connection-status.enum';
import {
  SaatMenuProduct,
  SaatMenuProductVariant,
  SaatMenuCategory,
  SaatMenuCheckoutRequest,
  SaatMenuCheckoutResponse,
  SaatMenuOrderRequest,
  SaatMenuInvoice,
  SaatMenuPaymentResult,
  SaatMenuWebhookEvent,
  MerchantConfig,
} from '../interfaces/saatmenu.interfaces';
import { IntegrationMonitoringService } from '../../integration-monitoring/integration-monitoring.service';
import { HealthResponseDto } from '../../integration-monitoring/dto/health-response.dto';

interface RemoteProductCategory {
  id: string;
  name: string;
}

interface RemoteProductVariant {
  id: string;
  productId: string;
  name?: string;
  sku?: string;
  price: number | null;
  isDefault?: boolean;
  isActive?: boolean;
  attributes?: Record<string, string>;
}

interface RemoteProductImage {
  id: string;
  productId: string;
  url: string;
  isPrimary?: boolean;
  sortOrder?: number;
}

interface RemoteProduct {
  id: string;
  name: string;
  description?: string | null;
  categoryId?: string | null;
  isAvailable?: boolean;
  productType?: string | null;
  brand?: string | null;
  specifications?: Record<string, string> | null;
}

interface RemoteOrderResponse {
  invoice: {
    orderId: string;
    /** Human-readable sequential order number (e.g. 42), shown to the customer instead of orderId. */
    orderNumber: number;
    customerName: string;
    customerPhone: string;
    items: Array<{
      productVariantId: string;
      quantity: number;
      lineTotal: number;
    }>;
    total: number;
  };
}

interface RemoteProductPage {
  data: RemoteProduct[];
  total: number;
}

interface PinnedAddress {
  address: string;
  family: number;
}

const DEFAULT_CURRENCY = 'USD';
const REQUEST_TIMEOUT_MS = 10_000;
// Hard bound on how many upstream pages a single request will scan when it
// needs the full catalog (search/category filtering, or a direct product
// lookup for detail/checkout). Prevents an unbounded/never-terminating loop
// if the upstream API misreports `total` while still returning nonempty
// pages, and caps how much a single unauthenticated request can amplify
// into authenticated upstream calls.
const MAX_CATALOG_PAGES = 20;
const CATALOG_PAGE_SIZE = 100;

@Injectable()
export class SaatmenuClientService {
  constructor(
    private readonly integrationMonitoringService: IntegrationMonitoringService,
  ) {}

  private readonly logger = new Logger(SaatmenuClientService.name);

  /**
   * In-memory replay cache for placeOrder: maps an idempotencyKey to the
   * variant/price it was resolved against on first use, so a retry of that
   * same key skips re-validating current availability and goes straight to
   * /orders/merchant — see placeOrder for why that matters. Capped to bound
   * memory; this is a single-process best-effort cache, not a durable store,
   * so a restart or multi-instance deployment loses it (an in-flight retry
   * would then fall back to a fresh availability check, same as before this
   * cache existed).
   */
  private readonly resolvedOrderAttempts = new Map<
    string,
    { productId: string; variantId: string; unitPrice: number }
  >();
  private static readonly MAX_RESOLVED_ORDER_ATTEMPTS = 10_000;

  private rememberResolvedOrderAttempt(
    idempotencyKey: string,
    attempt: { productId: string; variantId: string; unitPrice: number },
  ): void {
    if (
      this.resolvedOrderAttempts.size >=
      SaatmenuClientService.MAX_RESOLVED_ORDER_ATTEMPTS
    ) {
      const oldestKey: string | undefined = Array.from(
        this.resolvedOrderAttempts.keys(),
      )[0];

      if (oldestKey !== undefined) {
        this.resolvedOrderAttempts.delete(oldestKey);
      }
    }

    this.resolvedOrderAttempts.set(idempotencyKey, attempt);
  }

  private async writeLog(
    data: Parameters<IntegrationMonitoringService['createLog']>[0],
  ): Promise<void> {
    try {
      await this.integrationMonitoringService.createLog(data);
    } catch (error) {
      this.logger.error('Failed to write integration log', error);
    }
  }

  /**
   * Validates the configured API base URL before any credential is attached
   * to a request, and resolves it to the exact addresses that will be used
   * (returned as `pinnedAddresses` for fetchFromApi to pin the connection
   * to — see there for why that matters).
   *
   * apiBaseUrl is admin-editable via the settings API: a settings user could
   * update only apiBaseUrl while leaving the existing encrypted API key
   * intact, then trigger any public catalog/checkout route to have that key
   * sent to whatever host they chose. HTTPS and a private-address check
   * alone don't stop this — they don't stop a *public* attacker-controlled
   * HTTPS server either. So SAAT_ALLOWED_HOSTS is mandatory here: requests
   * fail closed (503) unless it's configured with at least one trusted host,
   * and the base URL's host must be on that list.
   */
  private async resolveSafeBaseUrl(
    baseUrl: string,
  ): Promise<{ url: URL; pinnedAddresses: PinnedAddress[] }> {
    let url: URL;

    try {
      url = new URL(baseUrl);
    } catch {
      throw new ServiceUnavailableException('Invalid SaatMenu API base URL');
    }

    if (url.protocol !== 'https:') {
      throw new ServiceUnavailableException(
        'SaatMenu API base URL must use https',
      );
    }

    const allowedHosts = (process.env.SAAT_ALLOWED_HOSTS ?? '')
      .split(',')
      .map((host) => host.trim().toLowerCase())
      .filter(Boolean);

    if (allowedHosts.length === 0) {
      throw new ServiceUnavailableException(
        'SaatMenu API is not configured: SAAT_ALLOWED_HOSTS must list at least one trusted host',
      );
    }

    if (!allowedHosts.includes(url.hostname.toLowerCase())) {
      throw new ServiceUnavailableException(
        'SaatMenu API base URL host is not on the allowed hosts list',
      );
    }

    const pinnedAddresses = await this.resolvePublicAddresses(url.hostname);

    return { url, pinnedAddresses };
  }

  /**
   * Resolves a hostname (already allowlist-checked) to its addresses and
   * rejects any that are loopback/private/link-local — an allowlisted
   * *hostname* can still resolve to a private address via DNS rebinding.
   * Returns the resolved addresses so the caller can pin the actual network
   * connection to them (fetchFromApi), since fetch's own independent
   * resolution could otherwise land on a different, unvalidated address.
   */
  private async resolvePublicAddresses(
    hostname: string,
  ): Promise<PinnedAddress[]> {
    const literalFamily = isIP(hostname);

    if (literalFamily) {
      if (this.isBlockedHost(hostname)) {
        throw new ServiceUnavailableException(
          'SaatMenu API base URL host is not allowed',
        );
      }

      return [{ address: hostname, family: literalFamily }];
    }

    let addresses: PinnedAddress[];

    try {
      addresses = await lookup(hostname, { all: true });
    } catch (error) {
      throw new ServiceUnavailableException(
        `Failed to resolve SaatMenu API host: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
      );
    }

    if (addresses.length === 0) {
      throw new ServiceUnavailableException(
        'SaatMenu API host did not resolve to any address',
      );
    }

    if (addresses.some((entry) => this.isBlockedHost(entry.address))) {
      throw new ServiceUnavailableException(
        'SaatMenu API base URL host resolves to a disallowed address',
      );
    }

    return addresses;
  }

  private isBlockedHost(hostname: string): boolean {
    const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');

    if (host === 'localhost' || host === '0.0.0.0') {
      return true;
    }

    if (
      host === '::1' ||
      host.startsWith('fe80:') ||
      /^f[cd][0-9a-f]{2}:/.test(host)
    ) {
      return true;
    }

    const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);

    if (ipv4Match) {
      const a = Number(ipv4Match[1]);
      const b = Number(ipv4Match[2]);

      if (
        a === 127 ||
        a === 10 ||
        a === 0 ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) ||
        (a === 169 && b === 254)
      ) {
        return true;
      }
    }

    return false;
  }

  /** Joins an endpoint path onto the base URL while preserving any base pathname (e.g. /api/v1/). */
  private buildUrl(base: URL, path: string): URL {
    const basePath = base.pathname.endsWith('/')
      ? base.pathname
      : `${base.pathname}/`;
    const relativePath = path.replace(/^\/+/, '');

    return new URL(`${basePath}${relativePath}`, base.origin);
  }

  private async fetchFromApi<T>(
    config: MerchantConfig,
    path: string,
    searchParams?: Record<string, string>,
    body?: unknown,
  ): Promise<T> {
    const { url: base, pinnedAddresses } = await this.resolveSafeBaseUrl(
      config.baseUrl,
    );
    const url = this.buildUrl(base, path);

    for (const [key, value] of Object.entries(searchParams ?? {})) {
      url.searchParams.set(key, value);
    }

    // Only GET catalog reads take a `brand` query override — a POST body
    // (e.g. placing an order) has no such param, so leave those alone.
    if (config.brand && body === undefined && !url.searchParams.has('brand')) {
      url.searchParams.set('brand', config.brand);
    }

    // Pin the connection to exactly the addresses validated above, so the
    // socket fetch actually opens cannot differ from (e.g. via a second,
    // independent DNS resolution racing a rebind) what was checked.
    const dispatcher = new Agent({
      connect: {
        lookup: (
          _hostname: string,
          options: { all?: boolean },
          callback: (
            error: Error | null,
            address: PinnedAddress[] | string,
            family?: number,
          ) => void,
        ) => {
          if (options?.all) {
            callback(null, pinnedAddresses);
          } else {
            callback(
              null,
              pinnedAddresses[0].address,
              pinnedAddresses[0].family,
            );
          }
        },
      },
    });

    try {
      let response: Response;

      try {
        response = await fetch(url, {
          method: body === undefined ? 'GET' : 'POST',
          headers: {
            Authorization: `Bearer ${config.apiKey}`,
            ...(body === undefined
              ? {}
              : { 'Content-Type': 'application/json' }),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
          // Never auto-follow redirects: an upstream redirect response
          // would otherwise resend the Bearer API key to whatever host it
          // names.
          redirect: 'manual',
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          // @ts-expect-error -- `dispatcher` is a Node/undici fetch extension not in the DOM lib types.
          dispatcher,
        });
      } catch (error) {
        throw new ServiceUnavailableException(
          `Failed to reach SaatMenu API at ${path}: ${
            error instanceof Error ? error.message : 'Unknown error'
          }`,
        );
      }

      if (!response.ok) {
        throw new ServiceUnavailableException(
          `SaatMenu API request to ${path} failed with status ${response.status}`,
        );
      }

      try {
        return (await response.json()) as T;
      } catch (error) {
        throw new ServiceUnavailableException(
          `SaatMenu API returned an invalid JSON response for ${path}: ${
            error instanceof Error ? error.message : 'Unknown error'
          }`,
        );
      }
    } finally {
      await dispatcher.close();
    }
  }

  private parseProductPage(body: unknown, path: string): RemoteProductPage {
    const candidate = body as Partial<RemoteProductPage> | null;

    if (
      !candidate ||
      typeof candidate !== 'object' ||
      !Array.isArray(candidate.data) ||
      typeof candidate.total !== 'number' ||
      !Number.isFinite(candidate.total)
    ) {
      throw new ServiceUnavailableException(
        `SaatMenu API returned a malformed response for ${path}`,
      );
    }

    return candidate as RemoteProductPage;
  }

  private async fetchProductsPage(
    config: MerchantConfig,
    page: number,
    limit: number,
  ): Promise<RemoteProductPage> {
    const body = await this.fetchFromApi<unknown>(config, '/products', {
      isAvailable: 'true',
      page: String(page),
      limit: String(limit),
    });

    return this.parseProductPage(body, '/products');
  }

  /**
   * Scans the full upstream catalog, bounded to MAX_CATALOG_PAGES. Only used
   * when the caller needs to search across every product (a search/category
   * filter, or a direct id lookup for detail/checkout) rather than a single
   * storefront listing page.
   */
  private async fetchAllProducts(
    config: MerchantConfig,
  ): Promise<RemoteProduct[]> {
    const products: RemoteProduct[] = [];

    for (let page = 1; page <= MAX_CATALOG_PAGES; page += 1) {
      const body = await this.fetchProductsPage(
        config,
        page,
        CATALOG_PAGE_SIZE,
      );

      products.push(...body.data);

      if (products.length >= body.total || body.data.length === 0) {
        return products;
      }
    }

    throw new ServiceUnavailableException(
      'SaatMenu product catalog exceeded the maximum supported page count',
    );
  }

  /**
   * Category names are cosmetic display data only (ProductSummaryDto/
   * ProductDetailsDto don't even include them, and filtering matches on
   * categoryId, not this map) — so a /product-categories failure must not
   * take down product listing. Falls back to an empty map and logs instead.
   */
  private async fetchCategoryMap(
    config: MerchantConfig,
  ): Promise<Map<string, string>> {
    try {
      const categories = await this.fetchFromApi<RemoteProductCategory[]>(
        config,
        '/product-categories',
      );

      return new Map(
        categories.map((category) => [category.id, category.name]),
      );
    } catch (error) {
      this.logger.warn(
        `Failed to fetch SaatMenu categories; continuing without category names: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
      );

      return new Map();
    }
  }

  /**
   * A variant with a price — displayable to callers (in the `variants`
   * list) regardless of isActive, since an inactive variant should still be
   * shown, just disabled/unselectable, not hidden entirely. `sku` is NOT
   * required here: it's an optional upstream field (SaatMenu's contract
   * marks it optional), so a priced variant without one must still be
   * displayable and sellable — gating on it would make previously-working
   * catalog entries and orders disappear/404.
   */
  private isDisplayableVariant(
    variant: RemoteProductVariant,
  ): variant is RemoteProductVariant & { price: number } {
    return variant.price != null;
  }

  /**
   * A variant that can actually be selected and charged for right now:
   * displayable AND active. This is the single predicate shared by every
   * codepath that needs "is this a real, currently-orderable option" — the
   * displayed/min price, product saleability, and the auto-selected
   * fallback variant in placeOrder when the caller omits productVariantId.
   * All three must agree, so the displayed price always matches something
   * actually present in the `variants` list and actually orderable.
   */
  private isOrderableVariant(
    variant: RemoteProductVariant,
  ): variant is RemoteProductVariant & { price: number } {
    return this.isDisplayableVariant(variant) && variant.isActive !== false;
  }

  private toSaatMenuVariant(
    variant: RemoteProductVariant,
  ): SaatMenuProductVariant | null {
    if (!this.isDisplayableVariant(variant)) {
      return null;
    }

    return {
      id: variant.id,
      name: variant.name ?? '',
      sku: variant.sku,
      price: variant.price,
      isDefault: variant.isDefault ?? false,
      isActive: variant.isActive ?? true,
      attributes: variant.attributes ?? undefined,
    };
  }

  private async fetchVariants(
    config: MerchantConfig,
  ): Promise<RemoteProductVariant[]> {
    return this.fetchFromApi<RemoteProductVariant[]>(
      config,
      '/product-variants',
    );
  }

  /** Displayable (priced) variants, grouped by product. */
  private groupDisplayableVariants(
    variants: RemoteProductVariant[],
  ): Map<string, SaatMenuProductVariant[]> {
    const variantsByProductId = new Map<string, SaatMenuProductVariant[]>();

    for (const variant of variants) {
      const mapped = this.toSaatMenuVariant(variant);

      if (!mapped) {
        continue;
      }

      const existing = variantsByProductId.get(variant.productId);

      if (existing) {
        existing.push(mapped);
      } else {
        variantsByProductId.set(variant.productId, [mapped]);
      }
    }

    return variantsByProductId;
  }

  /**
   * Min price per product, computed only from isOrderableVariant matches —
   * the same variants exposed in the displayable `variants` list, further
   * narrowed to active ones. A variant that's missing a sku (so it's not in
   * `variants` at all) or inactive (shown there, but disabled) must never
   * set the displayed price or make an otherwise-unsellable product appear
   * saleable; see isOrderableVariant for why all three codepaths share it.
   */
  private groupMinPrice(variants: RemoteProductVariant[]): Map<string, number> {
    const minPriceByProductId = new Map<string, number>();

    for (const variant of variants) {
      if (!this.isOrderableVariant(variant)) {
        continue;
      }

      const currentMin = minPriceByProductId.get(variant.productId);

      if (currentMin === undefined || variant.price < currentMin) {
        minPriceByProductId.set(variant.productId, variant.price);
      }
    }

    return minPriceByProductId;
  }

  /**
   * Images are cosmetic display data only, same as categories — a
   * /product-images failure must not take down product listing. Falls back
   * to an empty map and logs instead.
   */
  private async fetchImageMap(
    config: MerchantConfig,
  ): Promise<Map<string, RemoteProductImage[]>> {
    try {
      const images = await this.fetchFromApi<RemoteProductImage[]>(
        config,
        '/product-images',
      );

      const imagesByProductId = new Map<string, RemoteProductImage[]>();

      for (const image of images) {
        const existing = imagesByProductId.get(image.productId);

        if (existing) {
          existing.push(image);
        } else {
          imagesByProductId.set(image.productId, [image]);
        }
      }

      for (const productImages of imagesByProductId.values()) {
        productImages.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
      }

      return imagesByProductId;
    } catch (error) {
      this.logger.warn(
        `Failed to fetch SaatMenu product images; continuing without images: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
      );

      return new Map();
    }
  }

  /** Full catalog + lookups, for the id-search paths (detail, checkout). Bounded by fetchAllProducts. */
  private async fetchCatalog(config: MerchantConfig): Promise<{
    products: RemoteProduct[];
    categoriesById: Map<string, string>;
    variantsByProductId: Map<string, SaatMenuProductVariant[]>;
    minPriceByProductId: Map<string, number>;
    imagesByProductId: Map<string, RemoteProductImage[]>;
  }> {
    const [products, categoriesById, variants, imagesByProductId] =
      await Promise.all([
        this.fetchAllProducts(config),
        this.fetchCategoryMap(config),
        this.fetchVariants(config),
        this.fetchImageMap(config),
      ]);

    return {
      products,
      categoriesById,
      variantsByProductId: this.groupDisplayableVariants(variants),
      minPriceByProductId: this.groupMinPrice(variants),
      imagesByProductId,
    };
  }

  private toSaatMenuProduct(
    product: RemoteProduct,
    categoriesById: Map<string, string>,
    variantsByProductId: Map<string, SaatMenuProductVariant[]>,
    minPriceByProductId: Map<string, number>,
    imagesByProductId: Map<string, RemoteProductImage[]>,
  ): SaatMenuProduct {
    const images = imagesByProductId.get(product.id) ?? [];
    const primaryImage = images.find((image) => image.isPrimary) ?? images[0];

    return {
      id: product.id,
      name: product.name,
      description: product.description ?? undefined,
      categoryId: product.categoryId ?? undefined,
      category: product.categoryId
        ? categoriesById.get(product.categoryId)
        : undefined,
      price: minPriceByProductId.get(product.id) ?? null,
      currency: DEFAULT_CURRENCY,
      image: primaryImage?.url,
      images: images.map((image) => image.url),
      isAvailable: product.isAvailable ?? undefined,
      productType: product.productType ?? undefined,
      brand: product.brand ?? undefined,
      specifications: product.specifications ?? undefined,
      variants: variantsByProductId.get(product.id),
    };
  }

  private isSaleable(
    product: SaatMenuProduct,
  ): product is SaatMenuProduct & { price: number } {
    return product.price !== null;
  }

  async getProducts(
    config: MerchantConfig,
    options?: {
      search?: string;
      category?: string;
      page?: number;
      limit?: number;
    },
  ): Promise<{ data: SaatMenuProduct[]; total: number }> {
    const startTime = Date.now();
    const page = options?.page ?? 1;
    const limit = options?.limit ?? 20;

    try {
      this.logger.log(`Fetching products for merchant: ${config.merchantId}`);

      // Saleability (a priced variant) can only be known after fetching
      // variants, so filtering — and therefore an accurate `total` and
      // pagination — has to happen over the whole (bounded) catalog rather
      // than a single upstream page; slicing an upstream page first would
      // make pages sparse and `total` overcount unsellable products.
      const {
        products,
        categoriesById,
        variantsByProductId,
        minPriceByProductId,
        imagesByProductId,
      } = await this.fetchCatalog(config);

      let mapped = products
        .map((product) =>
          this.toSaatMenuProduct(
            product,
            categoriesById,
            variantsByProductId,
            minPriceByProductId,
            imagesByProductId,
          ),
        )
        .filter((product) => this.isSaleable(product));

      if (options?.category) {
        // Accept both the categoryId (current contract) and the display
        // name (what the original API accepted), so existing callers using
        // ?category=<name> keep working.
        mapped = mapped.filter(
          (product) =>
            product.categoryId === options.category ||
            product.category === options.category,
        );
      }

      if (options?.search) {
        const search = options.search.toLowerCase();

        mapped = mapped.filter(
          (product) =>
            product.name.toLowerCase().includes(search) ||
            (product.description ?? '').toLowerCase().includes(search),
        );
      }

      const startIndex = (page - 1) * limit;
      const result = {
        data: mapped.slice(startIndex, startIndex + limit),
        total: mapped.length,
      };

      await this.writeLog({
        project: config.project,
        operation: 'GET_PRODUCTS',
        result: IntegrationResult.SUCCESS,
        connectionStatus: ConnectionStatus.CONNECTED,
        httpStatus: 200,
        responseTimeMs: Date.now() - startTime,
        message: 'Products retrieved successfully',
      });

      return result;
    } catch (error) {
      await this.writeLog({
        project: config.project,
        operation: 'GET_PRODUCTS',
        result: IntegrationResult.FAILURE,
        connectionStatus: ConnectionStatus.DISCONNECTED,
        httpStatus: error instanceof NotFoundException ? 404 : 503,
        responseTimeMs: Date.now() - startTime,
        message: error instanceof Error ? error.message : 'Unknown error',
      });

      throw error;
    }
  }

  /**
   * Real, project-scoped connection probe for the admin "Test Connection"
   * action. Deliberately never throws: any failure (network, timeout,
   * malformed response, or the base-URL/SSRF validation in fetchFromApi)
   * is reported back as a DISCONNECTED health result rather than a 5xx, so
   * the admin UI can render the outcome instead of falling into its
   * page-level error state.
   */
  async testConnection(config: MerchantConfig): Promise<HealthResponseDto> {
    const startTime = Date.now();

    try {
      await this.fetchFromApi<unknown>(config, '/product-categories');
      const responseTimeMs = Date.now() - startTime;

      await this.writeLog({
        project: config.project,
        operation: 'TEST_CONNECTION',
        result: IntegrationResult.SUCCESS,
        connectionStatus: ConnectionStatus.CONNECTED,
        httpStatus: 200,
        responseTimeMs,
        message: 'Connection test succeeded',
      });

      return {
        status: ConnectionStatus.CONNECTED,
        provider: 'SaatMenu',
        lastChecked: new Date(),
        responseTimeMs,
        message: 'Successfully connected to the configured SaatMenu API',
      };
    } catch (error) {
      const responseTimeMs = Date.now() - startTime;
      const message = error instanceof Error ? error.message : 'Unknown error';
      const httpStatus =
        error instanceof HttpException ? error.getStatus() : 503;

      await this.writeLog({
        project: config.project,
        operation: 'TEST_CONNECTION',
        result: IntegrationResult.FAILURE,
        connectionStatus: ConnectionStatus.DISCONNECTED,
        httpStatus,
        responseTimeMs,
        message,
      });

      return {
        status: ConnectionStatus.DISCONNECTED,
        provider: 'SaatMenu',
        lastChecked: new Date(),
        responseTimeMs,
        message,
      };
    }
  }

  async getCategories(config: MerchantConfig): Promise<SaatMenuCategory[]> {
    const categories = await this.fetchFromApi<RemoteProductCategory[]>(
      config,
      '/product-categories',
    );

    // Dedupe by id, not name — two distinct categories can share a display
    // name, and merging them by name would make one unselectable.
    const byId = new Map<string, SaatMenuCategory>(
      categories.map((category) => [
        category.id,
        { id: category.id, name: category.name },
      ]),
    );

    return Array.from(byId.values());
  }

  async getProductDetails(
    config: MerchantConfig,
    productId: string,
  ): Promise<SaatMenuProduct> {
    const startTime = Date.now();

    try {
      this.logger.log(
        `Getting details for product ${productId} for merchant: ${config.merchantId}`,
      );

      const {
        products,
        categoriesById,
        variantsByProductId,
        minPriceByProductId,
        imagesByProductId,
      } = await this.fetchCatalog(config);

      const product = products.find((item) => item.id === productId);

      if (!product) {
        throw new NotFoundException(
          `Product ${productId} not found for merchant: ${config.merchantId}`,
        );
      }

      const mapped = this.toSaatMenuProduct(
        product,
        categoriesById,
        variantsByProductId,
        minPriceByProductId,
        imagesByProductId,
      );

      await this.writeLog({
        project: config.project,
        operation: 'GET_PRODUCT_DETAIL',
        result: IntegrationResult.SUCCESS,
        connectionStatus: ConnectionStatus.CONNECTED,
        httpStatus: 200,
        responseTimeMs: Date.now() - startTime,
        message: `Retrieved product ${productId}`,
      });

      return mapped;
    } catch (error) {
      await this.writeLog({
        project: config.project,
        operation: 'GET_PRODUCT_DETAIL',
        result: IntegrationResult.FAILURE,
        connectionStatus:
          error instanceof NotFoundException
            ? ConnectionStatus.CONNECTED
            : ConnectionStatus.DISCONNECTED,
        httpStatus: error instanceof NotFoundException ? 404 : 503,
        responseTimeMs: Date.now() - startTime,
        message: error instanceof Error ? error.message : 'Unknown error',
      });

      throw error;
    }
  }

  async checkout(
    config: MerchantConfig,
    request: SaatMenuCheckoutRequest,
  ): Promise<SaatMenuCheckoutResponse> {
    const startTime = Date.now();

    try {
      this.logger.log(
        `Initiating checkout for product ${request.productId} for merchant: ${config.merchantId}`,
      );

      const { products, minPriceByProductId } = await this.fetchCatalog(config);
      const product = products.find((item) => item.id === request.productId);

      // A product with no priced variant is unsellable — getProducts()
      // already omits it from the storefront listing, so checkout must
      // reject it too rather than trusting a directly-submitted product id.
      if (!product || !minPriceByProductId.has(product.id)) {
        throw new NotFoundException(
          `Product ${request.productId} not found for merchant: ${config.merchantId}`,
        );
      }

      const response: SaatMenuCheckoutResponse = {
        checkoutUrl: `https://saatmenu.com/checkout/${request.productId}`,
        sessionId: 'MOCK_SESSION_001',
        status: 'PENDING',
      };

      await this.writeLog({
        project: config.project,
        operation: 'CHECKOUT',
        result: IntegrationResult.SUCCESS,
        connectionStatus: ConnectionStatus.CONNECTED,
        httpStatus: 200,
        responseTimeMs: Date.now() - startTime,
        message: 'Checkout session created',
      });

      return response;
    } catch (error) {
      await this.writeLog({
        project: config.project,
        operation: 'CHECKOUT',
        result: IntegrationResult.FAILURE,
        connectionStatus:
          error instanceof NotFoundException
            ? ConnectionStatus.CONNECTED
            : ConnectionStatus.DISCONNECTED,
        httpStatus: error instanceof NotFoundException ? 404 : 500,
        responseTimeMs: Date.now() - startTime,
        message: error instanceof Error ? error.message : 'Unknown error',
      });

      throw error;
    }
  }

  /**
   * Places a real order against SaatMenu's `/orders/merchant` endpoint.
   * Orders the caller-selected `request.productVariantId` when given; a
   * caller without a variant picker can omit it and this falls back to the
   * product's cheapest (default) variant, same as before variant selection
   * existed.
   */
  async placeOrder(
    config: MerchantConfig,
    request: SaatMenuOrderRequest,
  ): Promise<SaatMenuInvoice> {
    const startTime = Date.now();

    try {
      this.logger.log(
        `Placing order for product ${request.productId} for merchant: ${config.merchantId}`,
      );

      // A retry of the SAME idempotencyKey must reach /orders/merchant even
      // if the product has since sold out or been removed — otherwise a
      // committed-but-lost-response order can never be recovered by the
      // client, because our own fresh availability check would 404 it
      // before SaatMenu's idempotency on the key ever gets a chance to
      // return the original invoice. So the variant resolved for a key is
      // cached and replayed on any later attempt with that same key,
      // instead of re-validating current availability.
      const cachedAttempt = this.resolvedOrderAttempts.get(
        request.idempotencyKey,
      );
      let variantId: string;
      let unitPrice: number;

      if (cachedAttempt && cachedAttempt.productId === request.productId) {
        variantId = cachedAttempt.variantId;
        unitPrice = cachedAttempt.unitPrice;
      } else {
        const { products, minPriceByProductId } =
          await this.fetchCatalog(config);
        const product = products.find((item) => item.id === request.productId);

        if (!product || !minPriceByProductId.has(product.id)) {
          throw new NotFoundException(
            `Product ${request.productId} not found for merchant: ${config.merchantId}`,
          );
        }

        const variants = await this.fetchFromApi<RemoteProductVariant[]>(
          config,
          '/product-variants',
        );
        const productVariants = variants.filter(
          (variant) => variant.productId === product.id,
        );

        let selectedVariant: RemoteProductVariant | null;

        if (request.productVariantId) {
          // Caller selected a specific variant — it must belong to this
          // product and be orderable (priced, has a sku, active); never trust
          // it blindly. Uses the same isOrderableVariant predicate as the
          // displayed price/saleability, so a variant the customer could
          // see and pick is exactly a variant this accepts.
          selectedVariant =
            productVariants.find(
              (variant) =>
                variant.id === request.productVariantId &&
                this.isOrderableVariant(variant),
            ) ?? null;

          if (!selectedVariant) {
            throw new NotFoundException(
              `Variant ${request.productVariantId} not found or not orderable for product ${request.productId}`,
            );
          }
        } else {
          // Legacy behavior: no variant picker supplied one, so auto-select
          // the cheapest orderable variant on the customer's behalf — same
          // predicate as the displayed price, so this can never resolve to
          // a cheaper variant than what was shown to the customer.
          selectedVariant = productVariants
            .filter((variant) => this.isOrderableVariant(variant))
            .reduce<RemoteProductVariant | null>((min, variant) => {
              if (min === null || variant.price < (min.price as number)) {
                return variant;
              }

              return min;
            }, null);
        }

        if (!selectedVariant) {
          throw new NotFoundException(
            `Product ${request.productId} has no orderable variant for merchant: ${config.merchantId}`,
          );
        }

        variantId = selectedVariant.id;
        unitPrice = selectedVariant.price!;
        this.rememberResolvedOrderAttempt(request.idempotencyKey, {
          productId: request.productId,
          variantId,
          unitPrice,
        });
      }

      const orderResponse = await this.fetchFromApi<RemoteOrderResponse>(
        config,
        '/orders/merchant',
        undefined,
        {
          customerName: request.customerName,
          customerPhone: request.customerPhone,
          items: [
            {
              productVariantId: variantId,
              quantity: request.quantity,
            },
          ],
          // Forwarded unchanged from the caller, not regenerated here: a
          // client retrying the same logical order (lost response, timeout)
          // must resend the same key so SaatMenu's own idempotency on it
          // returns the original order instead of committing a duplicate.
          idempotencyKey: request.idempotencyKey,
        },
      );

      const lineTotal =
        orderResponse.invoice.items[0]?.lineTotal ??
        unitPrice * request.quantity;

      const invoice: SaatMenuInvoice = {
        orderId: orderResponse.invoice.orderId,
        orderNumber: orderResponse.invoice.orderNumber,
        customerName: orderResponse.invoice.customerName,
        customerPhone: orderResponse.invoice.customerPhone,
        items: [
          {
            productId: request.productId,
            quantity: request.quantity,
            lineTotal,
          },
        ],
        total: orderResponse.invoice.total,
        currency: DEFAULT_CURRENCY,
      };

      await this.writeLog({
        project: config.project,
        operation: 'PLACE_ORDER',
        result: IntegrationResult.SUCCESS,
        connectionStatus: ConnectionStatus.CONNECTED,
        httpStatus: 200,
        responseTimeMs: Date.now() - startTime,
        message: `Order ${invoice.orderId} placed for product ${request.productId}`,
      });

      return invoice;
    } catch (error) {
      await this.writeLog({
        project: config.project,
        operation: 'PLACE_ORDER',
        result: IntegrationResult.FAILURE,
        connectionStatus:
          error instanceof NotFoundException
            ? ConnectionStatus.CONNECTED
            : ConnectionStatus.DISCONNECTED,
        httpStatus: error instanceof NotFoundException ? 404 : 500,
        responseTimeMs: Date.now() - startTime,
        message: error instanceof Error ? error.message : 'Unknown error',
      });

      throw error;
    }
  }

  async paymentResult(
    config: MerchantConfig,
    data: Record<string, unknown>,
  ): Promise<SaatMenuPaymentResult> {
    if (!data || Object.keys(data).length === 0) {
      this.logger.log('No payment data provided');
    }

    await this.writeLog({
      project: config.project,
      operation: 'PAYMENT_RESULT',
      result: IntegrationResult.SUCCESS,
      connectionStatus: ConnectionStatus.CONNECTED,
      httpStatus: 200,
      message: 'Payment result received',
    });

    return {
      status: 'SUCCESS',
      referenceId: 'MOCK_REFERENCE_001',
      transactionId: 'MOCK_TRANSACTION_001',
      message: 'Payment processed successfully.',
    };
  }

  async webhook(
    config: MerchantConfig,
    payload: SaatMenuWebhookEvent,
  ): Promise<{ success: boolean; received: boolean; event: string }> {
    this.logger.log(`Processing webhook for merchant: ${config.merchantId}`);

    await this.writeLog({
      project: config.project,
      operation: 'WEBHOOK',
      result: IntegrationResult.SUCCESS,
      connectionStatus: ConnectionStatus.CONNECTED,
      httpStatus: 200,
      message: `Webhook event: ${payload.event}`,
    });

    return {
      success: true,
      received: true,
      event: payload.event,
    };
  }
}
