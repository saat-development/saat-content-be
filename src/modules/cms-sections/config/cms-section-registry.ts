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
    { sectionKey: 'HERO', sectionType: 'HERO' },
    { sectionKey: 'BENEFITS', sectionType: 'FEATURES' },
    { sectionKey: 'HOME_ABOUT_PREVIEW', sectionType: 'CUSTOM' },
    { sectionKey: 'FEATURED_PRODUCTS', sectionType: 'CARDS' },
    { sectionKey: 'HOW_IT_WORKS', sectionType: 'FEATURES' },
    { sectionKey: 'IMPACT_STATS', sectionType: 'STATS' },
    { sectionKey: 'TESTIMONIALS', sectionType: 'CUSTOM' },
    { sectionKey: 'PARTNERS_LOGOS', sectionType: 'CUSTOM' },
    { sectionKey: 'FAQ', sectionType: 'FAQ' },
    { sectionKey: 'VENDING_LOCATOR', sectionType: 'CUSTOM' },
    { sectionKey: 'HOME_CTA', sectionType: 'CTA' },
  ],

  About: [
    { sectionKey: 'ABOUT_HERO', sectionType: 'HERO' },
    { sectionKey: 'ABOUT_WHO_WE_ARE', sectionType: 'ABOUT' },
    { sectionKey: 'ABOUT_PURPOSE', sectionType: 'CUSTOM' },
    { sectionKey: 'ABOUT_MISSION_VISION', sectionType: 'CUSTOM' },
    { sectionKey: 'ABOUT_CORE_VALUE', sectionType: 'CARDS' },
    { sectionKey: 'ABOUT_SOLUTION', sectionType: 'CARDS' },
    { sectionKey: 'ABOUT_GALLERY', sectionType: 'CUSTOM' },
    { sectionKey: 'ABOUT_PARTNER', sectionType: 'CUSTOM' },
    { sectionKey: 'ABOUT_CTA', sectionType: 'CTA' },
  ],

  Contact: [
    { sectionKey: 'CONTACT_HERO', sectionType: 'HERO' },
    { sectionKey: 'CONTACT_INFO', sectionType: 'CONTACT' },
    { sectionKey: 'CONTACT_LOCATION', sectionType: 'CONTACT' },
    { sectionKey: 'CONTACT_CTA', sectionType: 'CTA' },
  ],

  Solutions: [
    { sectionKey: 'SOLUTIONS_HERO', sectionType: 'HERO' },
    { sectionKey: 'SOLUTIONS_HOUSEHOLD_FILTERS', sectionType: 'CARDS' },
    { sectionKey: 'SOLUTIONS_VENDING', sectionType: 'CARDS' },
    { sectionKey: 'SOLUTIONS_BUSINESS', sectionType: 'CARDS' },
    { sectionKey: 'SOLUTIONS_REPLACEMENT_FILTERS', sectionType: 'CARDS' },
    { sectionKey: 'SOLUTIONS_INSTALLATION_EDUCATION', sectionType: 'CARDS' },
  ],
};

const REGISTRY: Record<
  ProjectCode,
  Record<string, CmsSectionRegistryEntry[]>
> = {
  [ProjectCode.WASH]: WASH_SECTIONS,
  [ProjectCode.WATER]: WATER_SECTIONS,
};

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

/**
 * Compares two pageKey values as "the same page" regardless of casing —
 * e.g. an ownership/grouping check comparing a request's pageKey against a
 * stored row's pageKey, where the stored value may predate normalization or
 * may not be a curated page at all (so normalizePageKey wouldn't rewrite
 * it). Plain case folding, not registry-aware, since equality here doesn't
 * depend on the page being curated.
 */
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
