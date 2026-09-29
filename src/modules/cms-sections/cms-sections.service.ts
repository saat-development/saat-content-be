import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  EntityManager,
  In,
  IsNull,
  QueryFailedError,
  Repository,
} from 'typeorm';
import { ContentStatus } from '../../common/enums/content-status.enum';
import { MediaProject } from '../../common/enums/media-project.enum';
import { MediaType } from '../../common/enums/media-type.enum';
import { ProjectCode } from '../../common/enums/project-code.enum';
import { LanguageCode } from '../../common/enums/language-code.enum';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { MediaAsset } from '../media/entities/media-asset.entity';
import { CmsUpdateAction } from '../realtime/cms-update-action.enum';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { CmsTranslationsService } from './cms-translations.service';
import { CmsVersionsService } from './cms-versions.service';
import {
  findLegacyAliasKey,
  isValidSectionForProject,
  pageKeysEqual,
} from './config/cms-section-registry';
import { CreateCmsSectionWithTranslationsDto } from './dto/create-cms-section-with-translations.dto';
import { CreateCmsSectionDto } from './dto/create-cms-section.dto';
import { GetCmsSectionsQueryDto } from './dto/get-cms-sections-query.dto';
import { ReorderCmsSectionsDto } from './dto/reorder-cms-section.dto';
import { SaveCmsSectionDto } from './dto/save-cms-section.dto';
import { UpdateCmsSectionStatusDto } from './dto/update-cms-section-status.dto';
import { UpdateCmsSectionDto } from './dto/update-cms-section.dto';
import { CmsSection } from './entities/cms-section.entity';

type PostgresDriverError = {
  code?: string;
};

@Injectable()
export class CmsService {
  private readonly logger = new Logger(CmsService.name);

  constructor(
    @InjectRepository(CmsSection)
    private readonly cmsSectionRepository: Repository<CmsSection>,
    @InjectRepository(MediaAsset)
    private readonly mediaRepository: Repository<MediaAsset>,
    private readonly auditLogsService: AuditLogsService,
    private readonly realtimeGateway: RealtimeGateway,
    private readonly cmsVersionsService: CmsVersionsService,
    private readonly cmsTranslationsService: CmsTranslationsService,
  ) {}

  async create(dto: CreateCmsSectionDto, userId: string) {
    let sectionId: string;

    try {
      sectionId = await this.cmsSectionRepository.manager.transaction(
        async (manager) => {
          const savedSection = await this.createSectionRow(
            manager,
            dto,
            userId,
          );

          await this.auditLogsService.record(
            {
              actorUserId: userId,
              project: savedSection.project,
              action: 'SECTION_CREATED',
              entityType: 'CMS_SECTION',
              entityId: savedSection.id,
              description: `CMS section ${savedSection.sectionKey} created`,
              metadata: {
                pageKey: savedSection.pageKey,
                sectionKey: savedSection.sectionKey,
                sectionType: savedSection.sectionType,
                displayOrder: savedSection.displayOrder,
              },
            },
            manager,
          );
          await this.cmsVersionsService.captureSnapshot(
            savedSection.id,
            userId,
            manager,
          );

          return savedSection.id;
        },
      );
    } catch (error: unknown) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          'A CMS section with this project and section key already exists',
        );
      }

      throw error;
    }

    return this.findSectionOrThrow(sectionId);
  }

  async createWithTranslations(
    dto: CreateCmsSectionWithTranslationsDto,
    userId: string,
  ) {
    let sectionId: string;

    try {
      sectionId = await this.cmsSectionRepository.manager.transaction(
        async (manager) => {
          const savedSection = await this.createSectionRow(
            manager,
            dto,
            userId,
          );

          const translationLanguages: LanguageCode[] = [];

          for (const language of [LanguageCode.EN, LanguageCode.KM]) {
            const translationDto = dto.translations?.[language];

            if (!translationDto) {
              continue;
            }

            await this.cmsTranslationsService.applyTranslationUpsert(
              manager,
              savedSection.id,
              language,
              translationDto,
            );

            translationLanguages.push(language);
          }

          await this.auditLogsService.record(
            {
              actorUserId: userId,
              project: savedSection.project,
              action: 'SECTION_CREATED',
              entityType: 'CMS_SECTION',
              entityId: savedSection.id,
              description: `CMS section ${savedSection.sectionKey} created`,
              metadata: {
                pageKey: savedSection.pageKey,
                sectionKey: savedSection.sectionKey,
                sectionType: savedSection.sectionType,
                displayOrder: savedSection.displayOrder,
                translationLanguages,
              },
            },
            manager,
          );

          await this.cmsVersionsService.captureSnapshot(
            savedSection.id,
            userId,
            manager,
          );

          return savedSection.id;
        },
      );
    } catch (error: unknown) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          'A CMS section with this project and section key already exists',
        );
      }

      throw error;
    }

    return this.findSectionOrThrow(sectionId);
  }

  private async createSectionRow(
    manager: EntityManager,
    dto: CreateCmsSectionDto,
    userId: string,
  ): Promise<CmsSection> {
    this.assertValidSectionForProject(
      dto.project,
      dto.pageKey,
      dto.sectionKey,
      dto.sectionType,
    );

    await this.assertNoLegacyAliasConflict(
      dto.project,
      dto.pageKey,
      dto.sectionKey,
      manager,
    );

    if (dto.primaryMediaId) {
      await this.validateImageMedia(dto.primaryMediaId, dto.project, manager);
    }

    const repository = manager.getRepository(CmsSection);

    const section = repository.create({
      project: dto.project,
      pageKey: dto.pageKey,
      sectionKey: dto.sectionKey,
      sectionType: dto.sectionType,
      displayOrder: dto.displayOrder ?? 0,
      status: ContentStatus.DRAFT,
      createdBy: userId,
      updatedBy: userId,
      archivedAt: null,
      primaryMediaId: dto.primaryMediaId ?? null,
      publishAt: null,
      unpublishAt: null,
    });

    return repository.save(section);
  }

  async findAll(query: GetCmsSectionsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const queryBuilder =
      this.cmsSectionRepository.createQueryBuilder('section');

    if (query.project) {
      queryBuilder.andWhere('section.project = :project', {
        project: query.project,
      });
    }

    if (query.status) {
      queryBuilder.andWhere('section.status = :status', {
        status: query.status,
      });
    }

    if (query.pageKey) {
      queryBuilder.andWhere('LOWER(section.pageKey) = LOWER(:pageKey)', {
        pageKey: query.pageKey,
      });
    }

    queryBuilder
      .orderBy('section.project', 'ASC')
      .addOrderBy('section.pageKey', 'ASC')
      .addOrderBy('section.displayOrder', 'ASC')
      .addOrderBy('section.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    const [data, total] = await queryBuilder.getManyAndCount();

    return {
      data,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string) {
    return this.findSectionOrThrow(id);
  }

  async update(id: string, dto: UpdateCmsSectionDto, userId: string) {
    const notifyState: {
      originalProject?: ProjectCode;
      savedProject?: ProjectCode;
      isPublic?: boolean;
    } = {};

    try {
      await this.cmsSectionRepository.manager.transaction(async (manager) => {
        const repository = manager.getRepository(CmsSection);

        const section = await repository.findOne({
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });

        if (!section) {
          throw new NotFoundException('CMS section not found');
        }

        const originalProject = section.project;
        section.updatedBy = userId;

        const savedSection = await this.applySectionFieldUpdate(
          manager,
          section,
          dto,
        );

        await this.auditLogsService.record(
          {
            actorUserId: userId,
            project: savedSection.project,
            action: 'SECTION_UPDATED',
            entityType: 'CMS_SECTION',
            entityId: savedSection.id,
            description: `CMS section ${savedSection.sectionKey} updated`,
            metadata: {
              changedFields: this.getChangedFields(dto),
            },
          },
          manager,
        );

        await this.cmsVersionsService.captureSnapshot(
          savedSection.id,
          userId,
          manager,
        );

        if (savedSection.status === ContentStatus.PUBLISHED) {
          notifyState.originalProject = originalProject;
          notifyState.savedProject = savedSection.project;
          notifyState.isPublic = true;
        }
      });
    } catch (error: unknown) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          'A CMS section with this project and section key already exists',
        );
      }

      throw error;
    }

    if (
      notifyState.isPublic &&
      notifyState.originalProject &&
      notifyState.savedProject
    ) {
      if (notifyState.originalProject !== notifyState.savedProject) {
        this.safeEmitCmsUpdated({
          project: notifyState.originalProject,
          sectionId: id,
          action: CmsUpdateAction.UPDATED,
        });
      }

      this.safeEmitCmsUpdated({
        project: notifyState.savedProject,
        sectionId: id,
        action: CmsUpdateAction.UPDATED,
      });
    }

    return this.findSectionOrThrow(id);
  }

  async save(id: string, dto: SaveCmsSectionDto, userId: string) {
    const notifyState: {
      originalProject?: ProjectCode;
      savedProject?: ProjectCode;
      isPublic?: boolean;
    } = {};

    try {
      await this.cmsSectionRepository.manager.transaction(async (manager) => {
        const repository = manager.getRepository(CmsSection);

        const section = await repository.findOne({
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });

        if (!section) {
          throw new NotFoundException('CMS section not found');
        }

        const originalProject = section.project;
        section.updatedBy = userId;

        const savedSection = await this.applySectionFieldUpdate(
          manager,
          section,
          dto.section,
        );

        const translationLanguages: LanguageCode[] = [];

        for (const language of [LanguageCode.EN, LanguageCode.KM]) {
          const translationDto = dto.translations?.[language];

          if (!translationDto) {
            continue;
          }

          await this.cmsTranslationsService.applyTranslationUpsert(
            manager,
            id,
            language,
            translationDto,
          );

          translationLanguages.push(language);
        }

        await this.auditLogsService.record(
          {
            actorUserId: userId,
            project: savedSection.project,
            action: 'SECTION_SAVED',
            entityType: 'CMS_SECTION',
            entityId: savedSection.id,
            description: `CMS section ${savedSection.sectionKey} saved`,
            metadata: {
              changedFields: this.getChangedFields(dto.section),
              translationLanguages,
            },
          },
          manager,
        );

        await this.cmsVersionsService.captureSnapshot(
          savedSection.id,
          userId,
          manager,
        );

        if (savedSection.status === ContentStatus.PUBLISHED) {
          notifyState.originalProject = originalProject;
          notifyState.savedProject = savedSection.project;
          notifyState.isPublic = true;
        }
      });
    } catch (error: unknown) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          'A CMS section with this project and section key already exists',
        );
      }

      throw error;
    }

    if (
      notifyState.isPublic &&
      notifyState.originalProject &&
      notifyState.savedProject
    ) {
      if (notifyState.originalProject !== notifyState.savedProject) {
        this.safeEmitCmsUpdated({
          project: notifyState.originalProject,
          sectionId: id,
          action: CmsUpdateAction.UPDATED,
        });
      }

      this.safeEmitCmsUpdated({
        project: notifyState.savedProject,
        sectionId: id,
        action: CmsUpdateAction.UPDATED,
      });
    }

    return this.findSectionOrThrow(id);
  }

  private async applySectionFieldUpdate(
    manager: EntityManager,
    section: CmsSection,
    dto: UpdateCmsSectionDto,
  ): Promise<CmsSection> {
    if (dto.primaryMediaId) {
      await this.validateImageMedia(
        dto.primaryMediaId,
        dto.project ?? section.project,
        manager,
      );
    }

    if (dto.project !== undefined) {
      section.project = dto.project;
    }

    if (dto.pageKey !== undefined) {
      section.pageKey = dto.pageKey;
    }

    if (dto.sectionKey !== undefined) {
      section.sectionKey = dto.sectionKey;
    }

    if (dto.sectionType !== undefined) {
      section.sectionType = dto.sectionType;
    }

    const identityFieldChanged =
      dto.project !== undefined ||
      dto.pageKey !== undefined ||
      dto.sectionKey !== undefined ||
      dto.sectionType !== undefined;

    if (identityFieldChanged) {
      this.assertValidSectionForProject(
        section.project,
        section.pageKey,
        section.sectionKey,
        section.sectionType,
      );

      await this.assertNoLegacyAliasConflict(
        section.project,
        section.pageKey,
        section.sectionKey,
        manager,
        section.id,
      );
    }

    if (dto.displayOrder !== undefined) {
      section.displayOrder = dto.displayOrder;
    }

    if (dto.primaryMediaId !== undefined) {
      section.primaryMediaId = dto.primaryMediaId;
    }

    const repository = manager.getRepository(CmsSection);

    return repository.save(section);
  }

  async updateStatus(
    id: string,
    dto: UpdateCmsSectionStatusDto,
    userId: string,
  ) {
    const notifyState: { project?: ProjectCode; action?: CmsUpdateAction } = {};

    const savedSection = await this.cmsSectionRepository.manager.transaction(
      async (manager) => {
        const repository = manager.getRepository(CmsSection);

        const section = await repository.findOne({
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });

        if (!section) {
          throw new NotFoundException('CMS section not found');
        }

        const previousStatus = section.status;

        section.status = dto.status;
        section.updatedBy = userId;
        section.archivedAt =
          dto.status === ContentStatus.ARCHIVED ? new Date() : null;

        const saved = await repository.save(section);

        await this.auditLogsService.record(
          {
            actorUserId: userId,
            project: saved.project,
            action: this.getStatusAuditAction(dto.status),
            entityType: 'CMS_SECTION',
            entityId: saved.id,
            description: `CMS section ${saved.sectionKey} status changed to ${dto.status}`,
            metadata: {
              status: dto.status,
            },
          },
          manager,
        );

        await this.cmsVersionsService.captureSnapshot(
          saved.id,
          userId,
          manager,
        );

        const action = this.getVisibilityChangeAction(
          previousStatus,
          saved.status,
        );

        if (action) {
          notifyState.project = saved.project;
          notifyState.action = action;
        }

        return saved;
      },
    );

    if (notifyState.project && notifyState.action) {
      this.safeEmitCmsUpdated({
        project: notifyState.project,
        sectionId: savedSection.id,
        action: notifyState.action,
      });
    }

    return savedSection;
  }

  private safeEmitCmsUpdated(
    payload: Parameters<RealtimeGateway['emitCmsUpdated']>[0],
  ): void {
    try {
      this.realtimeGateway.emitCmsUpdated(payload);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`cms:updated notification failed: ${message}`);
    }
  }

  private getVisibilityChangeAction(
    previousStatus: ContentStatus,
    nextStatus: ContentStatus,
  ): CmsUpdateAction | null {
    const wasPublic = previousStatus === ContentStatus.PUBLISHED;
    const isPublic = nextStatus === ContentStatus.PUBLISHED;

    if (wasPublic === isPublic) {
      return null;
    }

    if (isPublic) {
      return CmsUpdateAction.PUBLISHED;
    }

    return nextStatus === ContentStatus.ARCHIVED
      ? CmsUpdateAction.ARCHIVED
      : CmsUpdateAction.HIDDEN;
  }

  async reorder(dto: ReorderCmsSectionsDto, userId: string) {
    const ids = dto.items.map((item) => item.id);

    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException(
        'A section cannot appear more than once in the reorder request',
      );
    }

    const sections = await this.cmsSectionRepository.findBy({
      id: In(ids),
    });

    if (sections.length !== ids.length) {
      throw new NotFoundException('One or more CMS sections were not found');
    }

    const hasWrongSection = sections.some(
      (section) =>
        section.project !== dto.project ||
        !pageKeysEqual(section.pageKey, dto.pageKey),
    );

    if (hasWrongSection) {
      throw new BadRequestException(
        'All reordered sections must belong to the selected project and page',
      );
    }

    let isPubliclyRelevant = false;

    await this.cmsSectionRepository.manager.transaction(async (manager) => {
      const repository = manager.getRepository(CmsSection);

      for (const item of dto.items) {
        const current = await repository.findOne({
          where: { id: item.id },
          lock: { mode: 'pessimistic_write' },
        });

        if (!current) {
          throw new NotFoundException('CMS section not found');
        }

        if (current.status === ContentStatus.PUBLISHED) {
          isPubliclyRelevant = true;
        }

        await manager.update(
          CmsSection,
          { id: item.id },
          {
            displayOrder: item.displayOrder,
            updatedBy: userId,
          },
        );

        await this.cmsVersionsService.captureSnapshot(item.id, userId, manager);
      }

      await this.auditLogsService.record(
        {
          actorUserId: userId,
          project: dto.project,
          action: 'SECTION_REORDERED',
          entityType: 'CMS_SECTION',
          entityId: null,
          description: `CMS sections reordered for ${dto.pageKey}`,
          metadata: {
            pageKey: dto.pageKey,
            sectionIds: ids,
          },
        },
        manager,
      );
    });

    if (isPubliclyRelevant) {
      this.safeEmitCmsUpdated({
        project: dto.project,
        action: CmsUpdateAction.REORDERED,
      });
    }

    return this.cmsSectionRepository.find({
      where: {
        id: In(ids),
      },
      order: {
        displayOrder: 'ASC',
      },
    });
  }

  private async findSectionOrThrow(id: string) {
    const section = await this.cmsSectionRepository.findOne({
      where: {
        id,
      },
      relations: { translations: true, primaryMedia: true },
    });

    if (!section) {
      throw new NotFoundException('CMS section not found');
    }

    return section;
  }

  private getStatusAuditAction(status: ContentStatus): string {
    if (status === ContentStatus.PUBLISHED) {
      return 'SECTION_PUBLISHED';
    }

    if (status === ContentStatus.HIDDEN) {
      return 'SECTION_HIDDEN';
    }

    if (status === ContentStatus.ARCHIVED) {
      return 'SECTION_ARCHIVED';
    }

    return 'SECTION_UPDATED';
  }

  private getChangedFields(dto: object): string[] {
    return Object.entries(dto)
      .filter(([, value]) => value !== undefined)
      .map(([field]) => field);
  }

  private assertValidSectionForProject(
    project: ProjectCode,
    pageKey: string,
    sectionKey: string,
    sectionType: string,
  ): void {
    if (!isValidSectionForProject(project, pageKey, sectionKey, sectionType)) {
      throw new BadRequestException(
        `sectionKey "${sectionKey}" with sectionType "${sectionType}" is not valid for project ${project}, page "${pageKey}"`,
      );
    }
  }

  private async assertNoLegacyAliasConflict(
    project: ProjectCode,
    pageKey: string,
    sectionKey: string,
    manager: EntityManager,
    excludeId?: string,
  ): Promise<void> {
    const legacyKey = findLegacyAliasKey(project, pageKey, sectionKey);

    if (!legacyKey) {
      return;
    }

    const repository = manager.getRepository(CmsSection);

    const legacyRow = await repository.findOne({
      where: { project, sectionKey: legacyKey },
      lock: { mode: 'pessimistic_write' },
    });

    if (
      legacyRow &&
      legacyRow.id !== excludeId &&
      pageKeysEqual(legacyRow.pageKey, pageKey)
    ) {
      throw new ConflictException(
        `Cannot save sectionKey "${sectionKey}" for project ${project}, page "${pageKey}": a row still exists under its legacy key "${legacyKey}" on this page. Run the data migration to rename it (or remove/rename it manually) before writing the canonical key.`,
      );
    }
  }

  private isUniqueConstraintError(error: unknown): boolean {
    if (!(error instanceof QueryFailedError)) {
      return false;
    }

    const driverError = error.driverError as PostgresDriverError;

    return driverError.code === '23505';
  }

  private async validateImageMedia(
    mediaId: string,
    project: ProjectCode,
    manager: EntityManager,
  ): Promise<void> {
    const mediaProject = this.toMediaProject(project);
    const mediaRepository = manager.getRepository(MediaAsset);

    const media = await mediaRepository.findOne({
      where: {
        id: mediaId,
        mediaType: MediaType.IMAGE,
        project: In([mediaProject, MediaProject.GENERAL]),
        deletedAt: IsNull(),
      },
      lock: { mode: 'pessimistic_write' },
    });

    if (!media) {
      throw new BadRequestException(
        `primaryMediaId must reference an active image from ${project} or GENERAL media`,
      );
    }
  }

  private toMediaProject(project: ProjectCode): MediaProject {
    return project === ProjectCode.WATER
      ? MediaProject.WATER
      : MediaProject.WASH;
  }
}
