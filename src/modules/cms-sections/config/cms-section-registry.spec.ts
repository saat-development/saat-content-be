import { ProjectCode } from '../../../common/enums/project-code.enum';
import {
  GENERIC_SECTION_TYPES,
  hasCuratedSections,
  isValidSectionForProject,
  normalizePageKey,
  pageKeysEqual,
} from './cms-section-registry';

describe('cms-section-registry', () => {
  describe('isValidSectionForProject — curated pages', () => {
    it('accepts a real WATER Home section (sectionKey + sectionType both match)', () => {
      expect(
        isValidSectionForProject(ProjectCode.WATER, 'Home', 'HERO', 'HERO'),
      ).toBe(true);
      expect(
        isValidSectionForProject(
          ProjectCode.WATER,
          'Home',
          'BENEFITS',
          'FEATURES',
        ),
      ).toBe(true);
    });

    it('accepts a real WATER About/Contact/Solutions section', () => {
      expect(
        isValidSectionForProject(
          ProjectCode.WATER,
          'About',
          'ABOUT_WHO_WE_ARE',
          'ABOUT',
        ),
      ).toBe(true);
      expect(
        isValidSectionForProject(
          ProjectCode.WATER,
          'Contact',
          'CONTACT_INFO',
          'CONTACT',
        ),
      ).toBe(true);
      expect(
        isValidSectionForProject(
          ProjectCode.WATER,
          'Solutions',
          'SOLUTIONS_VENDING',
          'CARDS',
        ),
      ).toBe(true);
    });

    it('accepts every WATER About section from the 9-section restructure', () => {
      const expectedTypes: Record<string, string> = {
        ABOUT_HERO: 'HERO',
        ABOUT_WHO_WE_ARE: 'ABOUT',
        ABOUT_PURPOSE: 'CUSTOM',
        ABOUT_MISSION_VISION: 'CUSTOM',
        ABOUT_CORE_VALUE: 'CARDS',
        ABOUT_SOLUTION: 'CARDS',
        ABOUT_GALLERY: 'CUSTOM',
        ABOUT_PARTNER: 'CUSTOM',
        ABOUT_CTA: 'CTA',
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
        CONTACT_HERO: 'HERO',
        CONTACT_INFO: 'CONTACT',
        CONTACT_LOCATION: 'CONTACT',
        CONTACT_CTA: 'CTA',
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
      // ABOUT_MISSION and ABOUT_VISION were merged into ABOUT_MISSION_VISION;
      // ABOUT_WHY_CHOOSE was renamed to ABOUT_CORE_VALUE; CONTACT_OFFICE was
      // renamed to CONTACT_LOCATION; CONTACT_HELP was deleted outright. None
      // of the old keys should validate for WATER any more, even with their
      // old sectionType.
      expect(
        isValidSectionForProject(
          ProjectCode.WATER,
          'About',
          'ABOUT_MISSION',
          'ABOUT',
        ),
      ).toBe(false);
      expect(
        isValidSectionForProject(
          ProjectCode.WATER,
          'About',
          'ABOUT_VISION',
          'ABOUT',
        ),
      ).toBe(false);
      expect(
        isValidSectionForProject(
          ProjectCode.WATER,
          'About',
          'ABOUT_WHY_CHOOSE',
          'CARDS',
        ),
      ).toBe(false);
      expect(
        isValidSectionForProject(
          ProjectCode.WATER,
          'Contact',
          'CONTACT_OFFICE',
          'CONTACT',
        ),
      ).toBe(false);
      expect(
        isValidSectionForProject(
          ProjectCode.WATER,
          'Contact',
          'CONTACT_HELP',
          'CONTACT',
        ),
      ).toBe(false);
    });

    it('rejects a WASH-style sectionKey under WATER About/Contact (cross-project mismatch)', () => {
      expect(
        isValidSectionForProject(
          ProjectCode.WATER,
          'About',
          'about-mission',
          'About',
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
      // HERO is a real WATER Home sectionKey, but its sectionType is "HERO", not "CTA".
      expect(
        isValidSectionForProject(ProjectCode.WATER, 'Home', 'HERO', 'CTA'),
      ).toBe(false);
    });

    it('normalizes pageKey casing before the registry lookup, instead of silently falling through to the always-accepting generic fallback', () => {
      // "home" (lowercase) must resolve to the same curated WATER Home
      // registry entries as "Home" — previously it missed the exact-key
      // lookup and fell through to GENERIC_SECTION_TYPES, which accepts
      // any sectionType and defeats the registry entirely.
      expect(
        isValidSectionForProject(ProjectCode.WATER, 'home', 'HERO', 'HERO'),
      ).toBe(true);
      expect(
        isValidSectionForProject(ProjectCode.WATER, 'HOME', 'HERO', 'HERO'),
      ).toBe(true);
      expect(
        isValidSectionForProject(ProjectCode.WATER, 'hOmE', 'HERO', 'HERO'),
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
