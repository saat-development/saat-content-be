import { ConflictException, NotFoundException } from '@nestjs/common';
import { QueryFailedError, Repository } from 'typeorm';

import { LanguageCode } from '../../common/enums/language-code.enum';
import { ProjectCode } from '../../common/enums/project-code.enum';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { CmsTranslationsService } from './cms-translations.service';
import { UpsertCmsTranslationDto } from './dto/upsert-cms-translation.dto';
import { CmsSection } from './entities/cms-section.entity';
import { CmsSectionTranslation } from './entities/cms-section-translation.entity';

function makeUniqueConstraintError(): QueryFailedError {
  return new QueryFailedError(
    'INSERT INTO cms_section_translations',
    [],
    Object.assign(new Error('duplicate key'), { code: '23505' }),
  );
}

describe('CmsTranslationsService', () => {
  let service: CmsTranslationsService;
  let translationRepo: {
    manager: { transaction: jest.Mock };
    find: jest.Mock;
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    remove: jest.Mock;
  };
  let sectionRepo: { exists: jest.Mock };
  let managerTranslationRepo: Record<string, jest.Mock>;
  let managerSectionRepo: Record<string, jest.Mock>;
  let auditRecord: jest.Mock;

  const section = { id: 'section-1', project: ProjectCode.WATER } as CmsSection;

  beforeEach(() => {
    managerTranslationRepo = {
      findOne: jest.fn(),
      create: jest.fn().mockImplementation((data) => ({ ...data })),
      save: jest.fn().mockImplementation(async (t) => t),
      remove: jest.fn().mockResolvedValue(undefined),
    };
    managerSectionRepo = {
      findOne: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
    };

    const manager = {
      getRepository: jest.fn((entity) =>
        entity === CmsSection ? managerSectionRepo : managerTranslationRepo,
      ),
    };

    translationRepo = {
      manager: { transaction: jest.fn((cb) => cb(manager)) },
      find: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
      remove: jest.fn(),
    };

    sectionRepo = { exists: jest.fn().mockResolvedValue(true) };
    auditRecord = jest.fn().mockResolvedValue(undefined);

    service = new CmsTranslationsService(
      translationRepo as unknown as Repository<CmsSectionTranslation>,
      sectionRepo as unknown as Repository<CmsSection>,
      { record: auditRecord } as unknown as AuditLogsService,
    );
  });

  describe('findAll', () => {
    it('returns translations ordered by language', async () => {
      const translations = [
        { language: LanguageCode.EN },
        { language: LanguageCode.KM },
      ] as CmsSectionTranslation[];
      translationRepo.find.mockResolvedValue(translations);

      const result = await service.findAll('section-1');

      expect(sectionRepo.exists).toHaveBeenCalledWith({
        where: { id: 'section-1' },
      });
      expect(translationRepo.find).toHaveBeenCalledWith({
        where: { sectionId: 'section-1' },
        order: { language: 'ASC' },
      });
      expect(result).toEqual(translations);
    });

    it('throws NotFoundException when the section does not exist', async () => {
      sectionRepo.exists.mockResolvedValue(false);

      await expect(service.findAll('missing')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('findOne', () => {
    it('returns the requested language translation', async () => {
      const translation = {
        language: LanguageCode.KM,
      } as CmsSectionTranslation;
      translationRepo.findOne.mockResolvedValue(translation);

      const result = await service.findOne('section-1', LanguageCode.KM);

      expect(result).toEqual(translation);
    });

    it('throws NotFoundException when the translation is missing', async () => {
      translationRepo.findOne.mockResolvedValue(null);

      await expect(
        service.findOne('section-1', LanguageCode.KM),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('upsert', () => {
    const dto: UpsertCmsTranslationDto = {
      title: 'Hello',
      subtitle: 'Sub',
      description: 'Desc',
      contentJson: { key: 'value' },
      buttonText: 'Go',
      buttonUrl: '/go',
    };

    it('creates a new translation with defaults for missing fields', async () => {
      managerSectionRepo.findOne.mockResolvedValue(section);
      managerTranslationRepo.findOne.mockResolvedValue(null);

      const result = await service.upsert(
        'section-1',
        LanguageCode.EN,
        { title: 'Hello' },
        'user-1',
      );

      expect(managerTranslationRepo.create).toHaveBeenCalledWith({
        sectionId: 'section-1',
        language: LanguageCode.EN,
        title: 'Hello',
        subtitle: null,
        description: null,
        contentJson: {},
        buttonText: null,
        buttonUrl: null,
      });
      expect(auditRecord).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'SECTION_TRANSLATION_CREATED' }),
        expect.anything(),
      );
      expect(result.title).toBe('Hello');
      expect(managerSectionRepo.update).toHaveBeenCalledWith(
        { id: 'section-1' },
        { updatedBy: 'user-1' },
      );
    });

    it('updates only provided fields on an existing translation', async () => {
      managerSectionRepo.findOne.mockResolvedValue(section);
      managerTranslationRepo.findOne.mockResolvedValue({
        sectionId: 'section-1',
        language: LanguageCode.EN,
        title: 'Old',
        subtitle: 'Old sub',
        description: null,
        contentJson: {},
        buttonText: null,
        buttonUrl: null,
      });

      await service.upsert('section-1', LanguageCode.EN, dto, 'user-1');

      expect(managerTranslationRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Hello',
          subtitle: 'Sub',
          description: 'Desc',
          contentJson: { key: 'value' },
          buttonText: 'Go',
          buttonUrl: '/go',
        }),
      );
      expect(auditRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'SECTION_TRANSLATION_UPDATED',
          metadata: {
            language: LanguageCode.EN,
            changedFields: Object.keys(dto),
          },
        }),
        expect.anything(),
      );
    });

    it('leaves existing fields untouched when the dto omits them', async () => {
      managerSectionRepo.findOne.mockResolvedValue(section);
      managerTranslationRepo.findOne.mockResolvedValue({
        sectionId: 'section-1',
        language: LanguageCode.KM,
        title: 'Keep me',
        subtitle: 'Keep sub',
      });

      await service.upsert('section-1', LanguageCode.KM, {}, 'user-1');

      expect(managerTranslationRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Keep me', subtitle: 'Keep sub' }),
      );
    });

    it('throws NotFoundException when the section is missing', async () => {
      managerSectionRepo.findOne.mockResolvedValue(null);

      await expect(
        service.upsert('missing', LanguageCode.EN, dto, 'user-1'),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws ConflictException on a unique constraint violation', async () => {
      managerSectionRepo.findOne.mockResolvedValue(section);
      managerTranslationRepo.findOne.mockResolvedValue(null);
      managerTranslationRepo.save.mockRejectedValueOnce(
        makeUniqueConstraintError(),
      );

      await expect(
        service.upsert('section-1', LanguageCode.KM, dto, 'user-1'),
      ).rejects.toThrow(ConflictException);
    });

    it('rethrows unrelated errors', async () => {
      managerSectionRepo.findOne.mockRejectedValueOnce(new Error('boom'));

      await expect(
        service.upsert('section-1', LanguageCode.EN, dto, 'user-1'),
      ).rejects.toThrow('boom');
    });
  });

  describe('remove', () => {
    it('removes the translation and audits the deletion', async () => {
      managerSectionRepo.findOne.mockResolvedValue(section);
      managerTranslationRepo.findOne.mockResolvedValue({
        sectionId: 'section-1',
        language: LanguageCode.EN,
      });

      await service.remove('section-1', LanguageCode.EN, 'user-1');

      expect(managerTranslationRepo.remove).toHaveBeenCalled();
      expect(managerSectionRepo.update).toHaveBeenCalledWith(
        { id: 'section-1' },
        { updatedBy: 'user-1' },
      );
      expect(auditRecord).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'SECTION_TRANSLATION_DELETED' }),
        expect.anything(),
      );
    });

    it('throws NotFoundException when the section is missing', async () => {
      managerSectionRepo.findOne.mockResolvedValue(null);

      await expect(
        service.remove('missing', LanguageCode.EN, 'user-1'),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws NotFoundException when the translation is missing', async () => {
      managerSectionRepo.findOne.mockResolvedValue(section);
      managerTranslationRepo.findOne.mockResolvedValue(null);

      await expect(
        service.remove('section-1', LanguageCode.KM, 'user-1'),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
