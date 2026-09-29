import { ConflictException, NotFoundException } from '@nestjs/common';
import { QueryFailedError, Repository } from 'typeorm';

import { ContentStatus } from '../../common/enums/content-status.enum';
import { LanguageCode } from '../../common/enums/language-code.enum';
import { ProjectCode } from '../../common/enums/project-code.enum';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { CmsUpdateAction } from '../realtime/cms-update-action.enum';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { CmsTranslationsService } from './cms-translations.service';
import { CmsVersionsService } from './cms-versions.service';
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
  let manager: { getRepository: jest.Mock };
  let auditRecord: jest.Mock;
  let emitCmsUpdated: jest.Mock;
  let captureSnapshot: jest.Mock;

  const section = {
    id: 'section-1',
    project: ProjectCode.WATER,
    status: ContentStatus.DRAFT,
  } as CmsSection;

  const publishedSection = {
    ...section,
    status: ContentStatus.PUBLISHED,
  } as CmsSection;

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

    manager = {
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
    emitCmsUpdated = jest.fn();
    captureSnapshot = jest.fn().mockResolvedValue(undefined);

    service = new CmsTranslationsService(
      translationRepo as unknown as Repository<CmsSectionTranslation>,
      sectionRepo as unknown as Repository<CmsSection>,
      { record: auditRecord } as unknown as AuditLogsService,
      { emitCmsUpdated } as unknown as RealtimeGateway,
      { captureSnapshot } as unknown as CmsVersionsService,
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
      expect(captureSnapshot).toHaveBeenCalledWith(
        'section-1',
        'user-1',
        manager,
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

    it('emits cms:updated with translation-updated when the section is published', async () => {
      managerSectionRepo.findOne.mockResolvedValue(publishedSection);
      managerTranslationRepo.findOne.mockResolvedValue(null);

      await service.upsert('section-1', LanguageCode.EN, dto, 'user-1');

      expect(emitCmsUpdated).toHaveBeenCalledWith({
        project: publishedSection.project,
        sectionId: 'section-1',
        action: CmsUpdateAction.TRANSLATION_UPDATED,
      });
    });

    it('does not emit when the section is a draft', async () => {
      managerSectionRepo.findOne.mockResolvedValue(section);
      managerTranslationRepo.findOne.mockResolvedValue(null);

      await service.upsert('section-1', LanguageCode.EN, dto, 'user-1');

      expect(emitCmsUpdated).not.toHaveBeenCalled();
    });

    it('does not fail the save when the socket emission throws', async () => {
      managerSectionRepo.findOne.mockResolvedValue(publishedSection);
      managerTranslationRepo.findOne.mockResolvedValue(null);
      emitCmsUpdated.mockImplementationOnce(() => {
        throw new Error('socket down');
      });

      const result = await service.upsert(
        'section-1',
        LanguageCode.EN,
        dto,
        'user-1',
      );

      expect(result.title).toBe(dto.title);
      expect(emitCmsUpdated).toHaveBeenCalled();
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
      expect(captureSnapshot).toHaveBeenCalledWith(
        'section-1',
        'user-1',
        manager,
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

    it('emits cms:updated with translation-deleted when deleting from a published WASH section', async () => {
      managerSectionRepo.findOne.mockResolvedValue({
        ...publishedSection,
        project: ProjectCode.WASH,
      });
      managerTranslationRepo.findOne.mockResolvedValue({
        sectionId: 'section-1',
        language: LanguageCode.EN,
      });

      await service.remove('section-1', LanguageCode.EN, 'user-1');

      expect(emitCmsUpdated).toHaveBeenCalledWith({
        project: ProjectCode.WASH,
        sectionId: 'section-1',
        action: CmsUpdateAction.TRANSLATION_DELETED,
      });
    });

    it('emits cms:updated with translation-deleted when deleting from a published WATER section', async () => {
      managerSectionRepo.findOne.mockResolvedValue({
        ...publishedSection,
        project: ProjectCode.WATER,
      });
      managerTranslationRepo.findOne.mockResolvedValue({
        sectionId: 'section-1',
        language: LanguageCode.EN,
      });

      await service.remove('section-1', LanguageCode.EN, 'user-1');

      expect(emitCmsUpdated).toHaveBeenCalledWith({
        project: ProjectCode.WATER,
        sectionId: 'section-1',
        action: CmsUpdateAction.TRANSLATION_DELETED,
      });
    });

    it('does not emit when deleting a translation from a draft section', async () => {
      managerSectionRepo.findOne.mockResolvedValue(section);
      managerTranslationRepo.findOne.mockResolvedValue({
        sectionId: 'section-1',
        language: LanguageCode.EN,
      });

      await service.remove('section-1', LanguageCode.EN, 'user-1');

      expect(emitCmsUpdated).not.toHaveBeenCalled();
    });

    it('does not emit when the delete fails', async () => {
      managerSectionRepo.findOne.mockResolvedValue(publishedSection);
      managerTranslationRepo.findOne.mockResolvedValue({
        sectionId: 'section-1',
        language: LanguageCode.EN,
      });
      managerTranslationRepo.remove.mockRejectedValueOnce(new Error('db down'));

      await expect(
        service.remove('section-1', LanguageCode.EN, 'user-1'),
      ).rejects.toThrow('db down');

      expect(emitCmsUpdated).not.toHaveBeenCalled();
    });

    it('does not fail the deletion when the socket emission throws', async () => {
      managerSectionRepo.findOne.mockResolvedValue(publishedSection);
      managerTranslationRepo.findOne.mockResolvedValue({
        sectionId: 'section-1',
        language: LanguageCode.EN,
      });
      emitCmsUpdated.mockImplementationOnce(() => {
        throw new Error('socket down');
      });

      await expect(
        service.remove('section-1', LanguageCode.EN, 'user-1'),
      ).resolves.toBeUndefined();

      expect(emitCmsUpdated).toHaveBeenCalled();
    });
  });
});
