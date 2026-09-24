import { ProjectCode } from '../../../common/enums/project-code.enum';
import {
  GENERIC_SECTION_TYPES,
  hasCuratedSections,
  isValidSectionForProject,
  normalizePageKey,
  pageKeysEqual,
  resolveCanonicalSectionKey,
  WATER_SECTION_KEY_ALIASES,
} from './cms-section-registry';

describe('cms-section-registry', () => {
  describe('isValidSectionForProject — curated pages', () => {
    it('accepts a real WATER Home section (sectionKey + sectionType both match)', () => {
      expect(
        isValidSectionForProject(
          ProjectCode.WATER,
          'Home',
          'home-hero',
          'HERO',
        ),
      ).toBe(true);
      expect(
        isValidSectionForProject(
          ProjectCode.WATER,
          'Home',
          'home-benefits',
          'FEATURES',
        ),
      ).toBe(true);
    });

    it('accepts a real WATER About/Contact/Solutions section', () => {
      expect(
        isValidSectionForProject(
          ProjectCode.WATER,
          'About',
          'about-who-we-are',
          'ABOUT',
        ),
      ).toBe(true);
      expect(
        isValidSectionForProject(
          ProjectCode.WATER,
          'Contact',
          'contact-info',
          'CONTACT',
        ),
      ).toBe(true);
      expect(
        isValidSectionForProject(
          ProjectCode.WATER,
          'Solutions',
          'solutions-vending',
          'CARDS',
        ),
      ).toBe(true);
    });

    it('accepts every WATER About section from the 9-section restructure', () => {
      const expectedTypes: Record<string, string> = {
        'about-hero': 'HERO',
        'about-who-we-are': 'ABOUT',
        'about-purpose': 'CUSTOM',
        'about-mission-vision': 'CUSTOM',
        'about-core-value': 'CARDS',
        'about-solution': 'CARDS',
        'about-gallery': 'CUSTOM',
        'about-partner': 'CUSTOM',
        'about-cta': 'CTA',
      };

      for (const [sectionKey, sectionType] of Object.entries(expectedTypes)) {
        expect(
          isValidSectionForProject(
            ProjectCode.WATER,
            'About',
            sectionKey,
            sectionType,
          ),
        ).toBe(true);
      }
    });

    it('accepts every WATER Contact section from the 4-section restructure', () => {
      const expectedTypes: Record<string, string> = {
        'contact-hero': 'HERO',
        'contact-info': 'CONTACT',
        'contact-location': 'CONTACT',
        'contact-cta': 'CTA',
      };

      for (const [sectionKey, sectionType] of Object.entries(expectedTypes)) {
        expect(
          isValidSectionForProject(
            ProjectCode.WATER,
            'Contact',
            sectionKey,
            sectionType,
          ),
        ).toBe(true);
      }
    });

    it('rejects the old pre-restructure WATER About/Contact keys (renamed, merged, or deleted)', () => {
      // about-mission and about-vision were merged into about-mission-vision;
      // about-why-choose was renamed to about-core-value; contact-office was
      // renamed to contact-location; contact-help was deleted outright. None
      // of the old keys should validate for WATER any more, even with their
      // old sectionType.
      expect(
        isValidSectionForProject(
          ProjectCode.WATER,
          'About',
          'about-mission',
          'ABOUT',
        ),
      ).toBe(false);
      expect(
        isValidSectionForProject(
          ProjectCode.WATER,
          'About',
          'about-vision',
          'ABOUT',
        ),
      ).toBe(false);
      expect(
        isValidSectionForProject(
          ProjectCode.WATER,
          'About',
          'about-why-choose',
          'CARDS',
        ),
      ).toBe(false);
      expect(
        isValidSectionForProject(
          ProjectCode.WATER,
          'Contact',
          'contact-office',
          'CONTACT',
        ),
      ).toBe(false);
      expect(
        isValidSectionForProject(
          ProjectCode.WATER,
          'Contact',
          'contact-help',
          'CONTACT',
        ),
      ).toBe(false);
    });

    it('scopes strictly by project even though About/Contact keys now literally match WASH\'s own key strings (e.g. both projects have "about-hero")', () => {
      // Same sectionKey string as WASH's about-hero/about-who-we-are/
      // contact-hero/contact-info, but WATER's sectionType convention is
      // uppercase (HERO/ABOUT/CONTACT) while WASH's is capitalized
      // (Hero/About/Contact) — pairing a WATER key with WASH's sectionType
      // casing must still be rejected under project WATER.
      expect(
        isValidSectionForProject(
          ProjectCode.WATER,
          'About',
          'about-hero',
          'Hero',
        ),
      ).toBe(false);
      expect(
        isValidSectionForProject(
          ProjectCode.WATER,
          'Contact',
          'contact-info',
          'Contact',
        ),
      ).toBe(false);
      // And the reverse: WATER's own sectionType casing must not validate
      // under project WASH for the same shared key string.
      expect(
        isValidSectionForProject(
          ProjectCode.WASH,
          'About',
          'about-hero',
          'HERO',
        ),
      ).toBe(false);
      expect(
        isValidSectionForProject(
          ProjectCode.WASH,
          'Contact',
          'contact-info',
          'CONTACT',
        ),
      ).toBe(false);
    });

    it('accepts a real WASH Home/About/Contact section', () => {
      expect(
        isValidSectionForProject(ProjectCode.WASH, 'Home', 'home-hero', 'Hero'),
      ).toBe(true);
      expect(
        isValidSectionForProject(
          ProjectCode.WASH,
          'About',
          'about-mission',
          'About',
        ),
      ).toBe(true);
      expect(
        isValidSectionForProject(
          ProjectCode.WASH,
          'Contact',
          'contact-info',
          'Contact',
        ),
      ).toBe(true);
    });

    it('rejects a sectionKey that belongs to the other project (cross-project mismatch)', () => {
      // The exact bug found in the live database: a WASH-style sectionKey
      // saved under project WATER.
      expect(
        isValidSectionForProject(
          ProjectCode.WATER,
          'Home',
          'home-hero',
          'Hero',
        ),
      ).toBe(false);
      expect(
        isValidSectionForProject(ProjectCode.WASH, 'Home', 'HERO', 'HERO'),
      ).toBe(false);
    });

    it('rejects a sectionKey that does not exist at all for a curated page', () => {
      expect(
        isValidSectionForProject(
          ProjectCode.WATER,
          'Home',
          'NOT_A_REAL_SECTION',
          'HERO',
        ),
      ).toBe(false);
    });

    it('rejects a real sectionKey paired with the wrong sectionType for it', () => {
      // home-hero is a real WATER Home sectionKey, but its sectionType is "HERO", not "CTA".
      expect(
        isValidSectionForProject(ProjectCode.WATER, 'Home', 'home-hero', 'CTA'),
      ).toBe(false);
    });

    it('normalizes pageKey casing before the registry lookup, instead of silently falling through to the always-accepting generic fallback', () => {
      // "home" (lowercase) must resolve to the same curated WATER Home
      // registry entries as "Home" — previously it missed the exact-key
      // lookup and fell through to GENERIC_SECTION_TYPES, which accepts
      // any sectionType and defeats the registry entirely.
      expect(
        isValidSectionForProject(
          ProjectCode.WATER,
          'home',
          'home-hero',
          'HERO',
        ),
      ).toBe(true);
      expect(
        isValidSectionForProject(
          ProjectCode.WATER,
          'HOME',
          'home-hero',
          'HERO',
        ),
      ).toBe(true);
      expect(
        isValidSectionForProject(
          ProjectCode.WATER,
          'hOmE',
          'home-hero',
          'HERO',
        ),
      ).toBe(true);

      // A WASH-style key/type still doesn't belong under WATER, lowercase
      // pageKey or not — normalization must not weaken the actual check.
      expect(
        isValidSectionForProject(
          ProjectCode.WATER,
          'home',
          'home-hero',
          'Hero',
        ),
      ).toBe(false);
    });
  });

  describe('resolveCanonicalSectionKey / WATER_SECTION_KEY_ALIASES (regression: Codex finding — persisted rows must remain resolvable after the key rename)', () => {
    const OLD_KEY_PAGE_AND_TYPE: Record<
      string,
      { pageKey: string; sectionType: string }
    > = {
      HERO: { pageKey: 'Home', sectionType: 'HERO' },
      BENEFITS: { pageKey: 'Home', sectionType: 'FEATURES' },
      HOME_ABOUT_PREVIEW: { pageKey: 'Home', sectionType: 'CUSTOM' },
      HOW_IT_WORKS: { pageKey: 'Home', sectionType: 'FEATURES' },
      IMPACT_STATS: { pageKey: 'Home', sectionType: 'STATS' },
      TESTIMONIALS: { pageKey: 'Home', sectionType: 'CUSTOM' },
      VENDING_LOCATOR: { pageKey: 'Home', sectionType: 'CUSTOM' },
      HOME_CTA: { pageKey: 'Home', sectionType: 'CTA' },
      FEATURED_PRODUCTS: { pageKey: 'Home', sectionType: 'CARDS' },
      PARTNERS_LOGOS: { pageKey: 'Home', sectionType: 'CUSTOM' },
      FAQ: { pageKey: 'Home', sectionType: 'FAQ' },
      ABOUT_HERO: { pageKey: 'About', sectionType: 'HERO' },
      ABOUT_WHO_WE_ARE: { pageKey: 'About', sectionType: 'ABOUT' },
      ABOUT_PURPOSE: { pageKey: 'About', sectionType: 'CUSTOM' },
      ABOUT_MISSION_VISION: { pageKey: 'About', sectionType: 'CUSTOM' },
      ABOUT_CORE_VALUE: { pageKey: 'About', sectionType: 'CARDS' },
      ABOUT_SOLUTION: { pageKey: 'About', sectionType: 'CARDS' },
      ABOUT_GALLERY: { pageKey: 'About', sectionType: 'CUSTOM' },
      ABOUT_PARTNER: { pageKey: 'About', sectionType: 'CUSTOM' },
      ABOUT_CTA: { pageKey: 'About', sectionType: 'CTA' },
      CONTACT_HERO: { pageKey: 'Contact', sectionType: 'HERO' },
      CONTACT_INFO: { pageKey: 'Contact', sectionType: 'CONTACT' },
      CONTACT_LOCATION: { pageKey: 'Contact', sectionType: 'CONTACT' },
      CONTACT_CTA: { pageKey: 'Contact', sectionType: 'CTA' },
      SOLUTIONS_HERO: { pageKey: 'Solutions', sectionType: 'HERO' },
      SOLUTIONS_HOUSEHOLD_FILTERS: {
        pageKey: 'Solutions',
        sectionType: 'CARDS',
      },
      SOLUTIONS_VENDING: { pageKey: 'Solutions', sectionType: 'CARDS' },
      SOLUTIONS_BUSINESS: { pageKey: 'Solutions', sectionType: 'CARDS' },
      SOLUTIONS_REPLACEMENT_FILTERS: {
        pageKey: 'Solutions',
        sectionType: 'CARDS',
      },
      SOLUTIONS_INSTALLATION_EDUCATION: {
        pageKey: 'Solutions',
        sectionType: 'CARDS',
      },
    };

    it('resolves every one of the 30 renamed WATER sectionKeys to its new canonical key, for project WATER on its own intended page', () => {
      for (const [oldKey, { pageKey, newKey }] of Object.entries(
        WATER_SECTION_KEY_ALIASES,
      )) {
        expect(
          resolveCanonicalSectionKey(oldKey, ProjectCode.WATER, pageKey),
        ).toBe(newKey);
      }
    });

    it('does not resolve any alias for WASH — WASH has never used these keys and must never accept them (regression: alias leaking into WASH namespace)', () => {
      for (const [oldKey, { pageKey }] of Object.entries(
        WATER_SECTION_KEY_ALIASES,
      )) {
        expect(
          resolveCanonicalSectionKey(oldKey, ProjectCode.WASH, pageKey),
        ).toBe(oldKey);
      }
    });

    it('does not resolve an alias key when it belongs to a different (uncurated) page — a WATER "Products" section keyed "FAQ" must not be rewritten into the Home FAQ slot (regression: Codex finding — page-agnostic alias resolution)', () => {
      expect(
        resolveCanonicalSectionKey('FAQ', ProjectCode.WATER, 'Products'),
      ).toBe('FAQ');
      expect(
        resolveCanonicalSectionKey('ABOUT_HERO', ProjectCode.WATER, 'Checkout'),
      ).toBe('ABOUT_HERO');
      // Case-insensitive page match still resolves correctly on the real page.
      expect(resolveCanonicalSectionKey('FAQ', ProjectCode.WATER, 'home')).toBe(
        'home-faq',
      );
    });

    it('leaves an already-canonical or unrelated key untouched', () => {
      expect(
        resolveCanonicalSectionKey('home-hero', ProjectCode.WATER, 'Home'),
      ).toBe('home-hero');
      expect(
        resolveCanonicalSectionKey(
          'SOME_UNRELATED_KEY',
          ProjectCode.WATER,
          'Home',
        ),
      ).toBe('SOME_UNRELATED_KEY');
    });

    it('rejects every one of the 30 old alias keys for WATER create/update validation — writes must always use the canonical key, never the alias (regression: Codex finding — aliases must not be silently accepted on writes)', () => {
      for (const [oldKey, { pageKey, sectionType }] of Object.entries(
        OLD_KEY_PAGE_AND_TYPE,
      )) {
        expect(
          isValidSectionForProject(
            ProjectCode.WATER,
            pageKey,
            oldKey,
            sectionType,
          ),
        ).toBe(false);
      }
    });

    it('still accepts the canonical (new) key for every renamed WATER section — the rejection is specific to the raw alias, not a general regression', () => {
      for (const [oldKey, { newKey }] of Object.entries(
        WATER_SECTION_KEY_ALIASES,
      )) {
        const { pageKey, sectionType } = OLD_KEY_PAGE_AND_TYPE[oldKey];
        expect(
          isValidSectionForProject(
            ProjectCode.WATER,
            pageKey,
            newKey,
            sectionType,
          ),
        ).toBe(true);
      }
    });

    it('rejects a WASH create/update attempt using a WATER alias key (e.g. "HERO"), even paired with a plausible sectionType (regression: Codex finding — a WASH section must never be creatable under a WATER-legacy alias)', () => {
      expect(
        isValidSectionForProject(ProjectCode.WASH, 'Home', 'HERO', 'Hero'),
      ).toBe(false);
      expect(
        isValidSectionForProject(
          ProjectCode.WASH,
          'About',
          'ABOUT_HERO',
          'Hero',
        ),
      ).toBe(false);
    });
  });

  describe('normalizePageKey', () => {
    it('maps any casing of a known curated page to its canonical registry casing', () => {
      expect(normalizePageKey('home')).toBe('Home');
      expect(normalizePageKey('HOME')).toBe('Home');
      expect(normalizePageKey('  Home  ')).toBe('Home');
      expect(normalizePageKey('about')).toBe('About');
      expect(normalizePageKey('CONTACT')).toBe('Contact');
      expect(normalizePageKey('solutions')).toBe('Solutions');
    });

    it('leaves an unrecognized (uncurated) pageKey trimmed but otherwise untouched', () => {
      expect(normalizePageKey('Products')).toBe('Products');
      expect(normalizePageKey('  Products  ')).toBe('Products');
      expect(normalizePageKey('products')).toBe('products');
    });
  });

  describe('pageKeysEqual', () => {
    it('treats differently-cased pageKeys as the same page, curated or not', () => {
      expect(pageKeysEqual('Home', 'home')).toBe(true);
      expect(pageKeysEqual('HOME', 'hOmE')).toBe(true);
      expect(pageKeysEqual('Products', 'products')).toBe(true);
      expect(pageKeysEqual('  Home  ', 'home')).toBe(true);
    });

    it('does not treat genuinely different pages as equal', () => {
      expect(pageKeysEqual('Home', 'About')).toBe(false);
      expect(pageKeysEqual('products', 'product')).toBe(false);
    });
  });

  describe('isValidSectionForProject — uncurated pages (generic fallback)', () => {
    it('an entirely unknown WATER page still accepts a generic sectionType', () => {
      expect(hasCuratedSections(ProjectCode.WATER, 'Products')).toBe(false);

      for (const sectionType of GENERIC_SECTION_TYPES) {
        expect(
          isValidSectionForProject(
            ProjectCode.WATER,
            'Products',
            'any-free-typed-key',
            sectionType,
          ),
        ).toBe(true);
      }
    });

    it('an entirely unknown page (neither Home/About/Contact/Solutions) also falls back to generic types', () => {
      expect(
        isValidSectionForProject(
          ProjectCode.WATER,
          'Products',
          'anything',
          'Cards',
        ),
      ).toBe(true);
    });

    it('still rejects a non-generic, made-up sectionType on an uncurated page', () => {
      expect(
        isValidSectionForProject(
          ProjectCode.WATER,
          'Products',
          'any-free-typed-key',
          'TotallyMadeUp',
        ),
      ).toBe(false);
    });
  });

  describe('hasCuratedSections', () => {
    it('is true for pages with a real guided section list', () => {
      expect(hasCuratedSections(ProjectCode.WATER, 'Home')).toBe(true);
      expect(hasCuratedSections(ProjectCode.WATER, 'About')).toBe(true);
      expect(hasCuratedSections(ProjectCode.WATER, 'Contact')).toBe(true);
      expect(hasCuratedSections(ProjectCode.WATER, 'Solutions')).toBe(true);
      expect(hasCuratedSections(ProjectCode.WASH, 'Home')).toBe(true);
      expect(hasCuratedSections(ProjectCode.WASH, 'About')).toBe(true);
      expect(hasCuratedSections(ProjectCode.WASH, 'Contact')).toBe(true);
    });

    it('is false for any unknown page', () => {
      expect(hasCuratedSections(ProjectCode.WATER, 'Products')).toBe(false);
    });
  });
});
