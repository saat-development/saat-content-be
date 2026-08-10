import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { LanguageCode } from '../../common/enums/language-code.enum';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { UpsertCmsTranslationDto } from './dto/upsert-cms-translation.dto';
import { CmsSectionTranslation } from './entities/cms-section-translation.entity';
import { CmsSection } from './entities/cms-section.entity';

type PostgresDriverError = {
  code?: string;
};

@Injectable()
export class CmsTranslationsService {
  constructor(
    @InjectRepository(CmsSectionTranslation)
    private readonly translationRepository: Repository<CmsSectionTranslation>,

    @InjectRepository(CmsSection)
    private readonly sectionRepository: Repository<CmsSection>,

    private readonly auditLogsService: AuditLogsService,
  ) {}

  async findAll(sectionId: string) {
    await this.ensureSectionExists(sectionId);

    return this.translationRepository.find({
      where: {
        sectionId,
      },
      order: {
        language: 'ASC',
      },
    });
  }

  async findOne(sectionId: string, language: LanguageCode) {
    await this.ensureSectionExists(sectionId);

    const translation = await this.translationRepository.findOne({
      where: {
        sectionId,
        language,
      },
    });

    if (!translation) {
      throw new NotFoundException(
        `CMS translation for language ${language} was not found`,
      );
    }

    return translation;
  }

  async upsert(
    sectionId: string,
    language: LanguageCode,
    dto: UpsertCmsTranslationDto,
    userId: string,
  ) {
    try {
      return await this.translationRepository.manager.transaction(
        async (manager) => {
          const sectionRepository = manager.getRepository(CmsSection);
          const translationRepository = manager.getRepository(
            CmsSectionTranslation,
          );

          const section = await sectionRepository.findOne({
            where: {
              id: sectionId,
            },
            lock: {
              mode: 'pessimistic_write',
            },
          });

          if (!section) {
            throw new NotFoundException('CMS section not found');
          }

          let translation = await translationRepository.findOne({
            where: {
              sectionId,
              language,
            },
          });

          const isCreating = !translation;

          if (!translation) {
            translation = translationRepository.create({
              sectionId,
              language,
              title: dto.title ?? null,
              subtitle: dto.subtitle ?? null,
              description: dto.description ?? null,
              contentJson: dto.contentJson ?? {},
              buttonText: dto.buttonText ?? null,
              buttonUrl: dto.buttonUrl ?? null,
            });
          } else {
            if (dto.title !== undefined) {
              translation.title = dto.title;
            }

            if (dto.subtitle !== undefined) {
              translation.subtitle = dto.subtitle;
            }

            if (dto.description !== undefined) {
              translation.description = dto.description;
            }

            if (dto.contentJson !== undefined) {
              translation.contentJson = dto.contentJson;
            }

            if (dto.buttonText !== undefined) {
              translation.buttonText = dto.buttonText;
            }

            if (dto.buttonUrl !== undefined) {
              translation.buttonUrl = dto.buttonUrl;
            }
          }

          const savedTranslation =
            await translationRepository.save(translation);

          await sectionRepository.update(
            { id: sectionId },
            { updatedBy: userId },
          );

          await this.auditLogsService.record(
            {
              actorUserId: userId,
              project: section.project,
              action: isCreating
                ? 'SECTION_TRANSLATION_CREATED'
                : 'SECTION_TRANSLATION_UPDATED',
              entityType: 'CMS_SECTION',
              entityId: sectionId,
              description: `${language} translation ${isCreating ? 'created' : 'updated'}`,
              metadata: {
                language,
                changedFields: this.getChangedFields(dto),
              },
            },
            manager,
          );

          return savedTranslation;
        },
      );
    } catch (error: unknown) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          `A ${language} translation already exists for this CMS section`,
        );
      }

      throw error;
    }
  }

  async remove(
    sectionId: string,
    language: LanguageCode,
    userId: string,
  ): Promise<void> {
    await this.translationRepository.manager.transaction(async (manager) => {
      const sectionRepository = manager.getRepository(CmsSection);
      const translationRepository = manager.getRepository(
        CmsSectionTranslation,
      );

      const section = await sectionRepository.findOne({
        where: {
          id: sectionId,
        },
        lock: {
          mode: 'pessimistic_write',
        },
      });

      if (!section) {
        throw new NotFoundException('CMS section not found');
      }

      const translation = await translationRepository.findOne({
        where: {
          sectionId,
          language,
        },
      });

      if (!translation) {
        throw new NotFoundException(
          `CMS translation for language ${language} was not found`,
        );
      }

      await translationRepository.remove(translation);

      await sectionRepository.update({ id: sectionId }, { updatedBy: userId });

      await this.auditLogsService.record(
        {
          actorUserId: userId,
          project: section.project,
          action: 'SECTION_TRANSLATION_DELETED',
          entityType: 'CMS_SECTION',
          entityId: sectionId,
          description: `${language} translation deleted`,
          metadata: {
            language,
          },
        },
        manager,
      );
    });
  }

  private async ensureSectionExists(sectionId: string): Promise<void> {
    const exists = await this.sectionRepository.exists({
      where: {
        id: sectionId,
      },
    });

    if (!exists) {
      throw new NotFoundException('CMS section not found');
    }
  }

  private getChangedFields(dto: object): string[] {
    return Object.entries(dto)
      .filter(([, value]) => value !== undefined)
      .map(([field]) => field);
  }

  private isUniqueConstraintError(error: unknown): boolean {
    if (!(error instanceof QueryFailedError)) {
      return false;
    }

    const driverError = error.driverError as PostgresDriverError;

    return driverError.code === '23505';
  }
}
