import { ProjectCode } from '../../../common/enums/project-code.enum';

export type CmsSectionRegistryEntry = {
  sectionKey: string;
  sectionType: string;
};

const WASH_SECTIONS: Record<string, CmsSectionRegistryEntry[]> = {
  Home: [
    { sectionKey: 'home-hero', sectionType: 'Hero' },
    { sectionKey: 'home-benefits', sectionType: 'Cards' },
    { sectionKey: 'home-services', sectionType: 'Cards' },
    { sectionKey: 'home-how-it-works', sectionType: 'Cards' },
    { sectionKey: 'home-about', sectionType: 'Cards' },
    { sectionKey: 'home-faq', sectionType: 'FAQ' },
    { sectionKey: 'home-cta', sectionType: 'CTA' },
  ],
  About: [
    { sectionKey: 'about-hero', sectionType: 'Hero' },
    { sectionKey: 'about-who-we-are', sectionType: 'About' },
    { sectionKey: 'about-mission', sectionType: 'About' },
    { sectionKey: 'about-vision', sectionType: 'About' },
    { sectionKey: 'about-why-choose', sectionType: 'Cards' },
    { sectionKey: 'about-eco', sectionType: 'Cards' },
  ],
  Contact: [
    { sectionKey: 'contact-hero', sectionType: 'Hero' },
    { sectionKey: 'contact-info', sectionType: 'Contact' },
    { sectionKey: 'contact-office', sectionType: 'Contact' },
    { sectionKey: 'contact-help', sectionType: 'Contact' },
  ],
};

const WATER_SECTIONS: Record<string, CmsSectionRegistryEntry[]> = {
  Home: [
    { sectionKey: 'home-hero', sectionType: 'HERO' },
    { sectionKey: 'home-benefits', sectionType: 'FEATURES' },
    { sectionKey: 'home-about', sectionType: 'CUSTOM' },
    { sectionKey: 'home-featured-products', sectionType: 'CARDS' },
    { sectionKey: 'home-how-it-works', sectionType: 'FEATURES' },
    { sectionKey: 'home-impact', sectionType: 'STATS' },
    { sectionKey: 'home-testimonials', sectionType: 'CUSTOM' },
    { sectionKey: 'home-partners', sectionType: 'CUSTOM' },
    { sectionKey: 'home-faq', sectionType: 'FAQ' },
    { sectionKey: 'home-water-vending-map', sectionType: 'CUSTOM' },
    { sectionKey: 'home-cta', sectionType: 'CTA' },
  ],

  About: [
    { sectionKey: 'about-hero', sectionType: 'HERO' },
    { sectionKey: 'about-who-we-are', sectionType: 'ABOUT' },
    { sectionKey: 'about-purpose', sectionType: 'CUSTOM' },
    { sectionKey: 'about-mission-vision', sectionType: 'CUSTOM' },
    { sectionKey: 'about-core-value', sectionType: 'CARDS' },
    { sectionKey: 'about-solution', sectionType: 'CARDS' },
    { sectionKey: 'about-gallery', sectionType: 'CUSTOM' },
    { sectionKey: 'about-partner', sectionType: 'CUSTOM' },
    { sectionKey: 'about-cta', sectionType: 'CTA' },
  ],

  Contact: [
    { sectionKey: 'contact-hero', sectionType: 'HERO' },
    { sectionKey: 'contact-info', sectionType: 'CONTACT' },
    { sectionKey: 'contact-location', sectionType: 'CONTACT' },
    { sectionKey: 'contact-cta', sectionType: 'CTA' },
  ],

  Solutions: [
    { sectionKey: 'solutions-hero', sectionType: 'HERO' },
    { sectionKey: 'solutions-household-filters', sectionType: 'CARDS' },
    { sectionKey: 'solutions-vending', sectionType: 'CARDS' },
    { sectionKey: 'solutions-business', sectionType: 'CARDS' },
    { sectionKey: 'solutions-replacement-filters', sectionType: 'CARDS' },
    { sectionKey: 'solutions-installation-education', sectionType: 'CARDS' },
  ],
};

const REGISTRY: Record<
  ProjectCode,
  Record<string, CmsSectionRegistryEntry[]>
> = {
  [ProjectCode.WASH]: WASH_SECTIONS,
  [ProjectCode.WATER]: WATER_SECTIONS,
};

export type WaterSectionKeyAlias = {
  /** The curated page this old key belonged to — an uncurated-page section that happens to share the same raw string (e.g. a "Products" section keyed "FAQ") must never be resolved through this alias. */
  pageKey: string;
  newKey: string;
};

/**
 * Every WATER sectionKey was renamed from UPPER_SNAKE to lowercase-kebab,
 * matching WASH's own convention (and, for the 8 Home keys, saatwater-fe's
 * hardcoded lookups). RenameWaterHomeSectionKeys and
 * RenameRemainingWaterSectionKeys migrate any existing row to its new key,
 * but until that migration has actually run in a given environment, a
 * WATER row still saved under an old key is a recognized alias of its
 * new-key counterpart here — used ONLY by the public read path
 * (resolveCanonicalSectionKey below, scoped to project WATER AND to the
 * alias's own intended pageKey) so saatwater-fe's key-based lookup keeps
 * finding already-persisted legacy rows. This is strictly a read-side
 * compatibility map: it must never be consulted by create/update
 * validation (isValidSectionForProject below does not use it) — new
 * writes, for every project, are always required to use the canonical
 * (new) key, and an old alias key must be rejected outright rather than
 * silently accepted.
 */
export const WATER_SECTION_KEY_ALIASES: Readonly<
  Record<string, WaterSectionKeyAlias>
> = {
  // Home (8, original rename)
  HERO: { pageKey: 'Home', newKey: 'home-hero' },
  BENEFITS: { pageKey: 'Home', newKey: 'home-benefits' },
  HOME_ABOUT_PREVIEW: { pageKey: 'Home', newKey: 'home-about' },
  HOW_IT_WORKS: { pageKey: 'Home', newKey: 'home-how-it-works' },
  IMPACT_STATS: { pageKey: 'Home', newKey: 'home-impact' },
  TESTIMONIALS: { pageKey: 'Home', newKey: 'home-testimonials' },
  VENDING_LOCATOR: { pageKey: 'Home', newKey: 'home-water-vending-map' },
  HOME_CTA: { pageKey: 'Home', newKey: 'home-cta' },
  // Home (3 more)
  FEATURED_PRODUCTS: { pageKey: 'Home', newKey: 'home-featured-products' },
  PARTNERS_LOGOS: { pageKey: 'Home', newKey: 'home-partners' },
  FAQ: { pageKey: 'Home', newKey: 'home-faq' },
  // About (9)
  ABOUT_HERO: { pageKey: 'About', newKey: 'about-hero' },
  ABOUT_WHO_WE_ARE: { pageKey: 'About', newKey: 'about-who-we-are' },
  ABOUT_PURPOSE: { pageKey: 'About', newKey: 'about-purpose' },
  ABOUT_MISSION_VISION: { pageKey: 'About', newKey: 'about-mission-vision' },
  ABOUT_CORE_VALUE: { pageKey: 'About', newKey: 'about-core-value' },
  ABOUT_SOLUTION: { pageKey: 'About', newKey: 'about-solution' },
  ABOUT_GALLERY: { pageKey: 'About', newKey: 'about-gallery' },
  ABOUT_PARTNER: { pageKey: 'About', newKey: 'about-partner' },
  ABOUT_CTA: { pageKey: 'About', newKey: 'about-cta' },
  // Contact (4)
  CONTACT_HERO: { pageKey: 'Contact', newKey: 'contact-hero' },
  CONTACT_INFO: { pageKey: 'Contact', newKey: 'contact-info' },
  CONTACT_LOCATION: { pageKey: 'Contact', newKey: 'contact-location' },
  CONTACT_CTA: { pageKey: 'Contact', newKey: 'contact-cta' },
  // Solutions (6)
  SOLUTIONS_HERO: { pageKey: 'Solutions', newKey: 'solutions-hero' },
  SOLUTIONS_HOUSEHOLD_FILTERS: {
    pageKey: 'Solutions',
    newKey: 'solutions-household-filters',
  },
  SOLUTIONS_VENDING: { pageKey: 'Solutions', newKey: 'solutions-vending' },
  SOLUTIONS_BUSINESS: { pageKey: 'Solutions', newKey: 'solutions-business' },
  SOLUTIONS_REPLACEMENT_FILTERS: {
    pageKey: 'Solutions',
    newKey: 'solutions-replacement-filters',
  },
  SOLUTIONS_INSTALLATION_EDUCATION: {
    pageKey: 'Solutions',
    newKey: 'solutions-installation-education',
  },
};

/**
 * Resolves a possibly-legacy sectionKey to its canonical (current) form for
 * reads only. Scoped strictly to project WATER — WASH has never used any of
 * these alias strings and must never have them resolved, so any other
 * project's key is returned unchanged. Also scoped to the alias's own
 * intended pageKey (case-insensitively): an uncurated-page section that
 * happens to share the raw string (e.g. a "Products" section keyed "FAQ")
 * is returned unchanged rather than being misresolved into the curated
 * page's slot. This must only be called from the public read path, never
 * from create/update validation.
 */
export function resolveCanonicalSectionKey(
  sectionKey: string,
  project: ProjectCode,
  pageKey: string,
): string {
  if (project !== ProjectCode.WATER) return sectionKey;
  const alias = WATER_SECTION_KEY_ALIASES[sectionKey];
  if (!alias) return sectionKey;
  if (!pageKeysEqual(alias.pageKey, pageKey)) return sectionKey;
  return alias.newKey;
}

/**
 * Reverse lookup for WATER_SECTION_KEY_ALIASES: given a canonical
 * (new-style) sectionKey being written on a given page, returns the old
 * (legacy) key it was renamed from, or null if the key has no legacy
 * alias (WASH, or any WATER key never renamed).
 *
 * Used by create/update validation to prevent a canonical row from being
 * created (or a row from being renamed into a canonical key) while its
 * legacy-key row for the same page still exists — see
 * assertNoLegacyAliasConflict in cms-sections.service.ts. Without this
 * check, cms_sections' unique constraint on (project, section_key) would
 * not catch the collision, because the legacy row's raw key string
 * (e.g. "HERO") differs from the canonical one ("home-hero"): both rows
 * would persist side by side, the public-read compatibility shim would
 * resolve both to the same key and publish duplicates, and
 * RenameRemainingWaterSectionKeys' own preflight would later abort the
 * data migration outright.
 */
export function findLegacyAliasKey(
  project: ProjectCode,
  pageKey: string,
  sectionKey: string,
): string | null {
  if (project !== ProjectCode.WATER) return null;

  for (const [oldKey, alias] of Object.entries(WATER_SECTION_KEY_ALIASES)) {
    if (alias.newKey === sectionKey && pageKeysEqual(alias.pageKey, pageKey)) {
      return oldKey;
    }
  }

  return null;
}

export const GENERIC_SECTION_TYPES = [
  'Hero',
  'Introduction',
  'About',
  'Cards',
  'FAQ',
  'Contact',
  'CTA',
] as const;

const KNOWN_PAGE_KEYS = Array.from(
  new Set([...Object.keys(WASH_SECTIONS), ...Object.keys(WATER_SECTIONS)]),
);
const PAGE_KEY_CANONICAL_BY_LOWERCASE = new Map(
  KNOWN_PAGE_KEYS.map((key) => [key.toLowerCase(), key]),
);

export function normalizePageKey(pageKey: string): string {
  const trimmed = pageKey.trim();
  return PAGE_KEY_CANONICAL_BY_LOWERCASE.get(trimmed.toLowerCase()) ?? trimmed;
}

export function pageKeysEqual(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function getPageSections(
  project: ProjectCode,
  pageKey: string,
): CmsSectionRegistryEntry[] {
  return REGISTRY[project]?.[normalizePageKey(pageKey)] ?? [];
}

export function hasCuratedSections(
  project: ProjectCode,
  pageKey: string,
): boolean {
  return getPageSections(project, pageKey).length > 0;
}

/**
 * Used by create and identity-changing update validation — deliberately
 * exact-match only, with NO alias resolution for any project. A legacy
 * WATER alias key (e.g. "HERO") must be rejected here, not silently
 * canonicalized and accepted: accepting it would let the row persist under
 * the raw, unresolved key while validation treated it as if it were
 * already "home-hero", and would let WATER's legacy keys leak into WASH's
 * namespace (WASH has never used them and must never accept them either).
 */
export function isValidSectionForProject(
  project: ProjectCode,
  pageKey: string,
  sectionKey: string,
  sectionType: string,
): boolean {
  const curated = getPageSections(project, pageKey);

  if (curated.length > 0) {
    return curated.some(
      (entry) =>
        entry.sectionKey === sectionKey && entry.sectionType === sectionType,
    );
  }

  return (GENERIC_SECTION_TYPES as readonly string[]).includes(sectionType);
}
