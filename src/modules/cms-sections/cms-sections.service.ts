import {
  BadRequestException,
  ConflictException,
  Injectable,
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
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { MediaAsset } from '../media/entities/media-asset.entity';
import { CreateCmsSectionDto } from './dto/create-cms-section.dto';
import { GetCmsSectionsQueryDto } from './dto/get-cms-sections-query.dto';
import { ReorderCmsSectionsDto } from './dto/reorder-cms-section.dto';
import { UpdateCmsSectionStatusDto } from './dto/update-cms-section-status.dto';
import { UpdateCmsSectionDto } from './dto/update-cms-section.dto';
import { CmsSection } from './entities/cms-section.entity';

type PostgresDriverError = {
  code?: string;
};

@Injectable()
export class CmsService {
  constructor(
    @InjectRepository(CmsSection)
    private readonly cmsSectionRepository: Repository<CmsSection>,
    @InjectRepository(MediaAsset)
    private readonly mediaRepository: Repository<MediaAsset>,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async create(dto: CreateCmsSectionDto, userId: string) {
    let sectionId: string;

    try {
      sectionId = await this.cmsSectionRepository.manager.transaction(
        async (manager) => {
          if (dto.primaryMediaId) {
            await this.validateImageMedia(
              dto.primaryMediaId,
              dto.project,
              manager,
            );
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

          const savedSection = await repository.save(section);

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
      queryBuilder.andWhere('section.pageKey = :pageKey', {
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

        if (dto.displayOrder !== undefined) {
          section.displayOrder = dto.displayOrder;
        }

        if (dto.primaryMediaId !== undefined) {
          section.primaryMediaId = dto.primaryMediaId;
        }

        section.updatedBy = userId;

        const savedSection = await repository.save(section);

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
      });
    } catch (error: unknown) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          'A CMS section with this project and section key already exists',
        );
      }

      throw error;
    }

    return this.findSectionOrThrow(id);
  }

  async updateStatus(
    id: string,
    dto: UpdateCmsSectionStatusDto,
    userId: string,
  ) {
    return this.cmsSectionRepository.manager.transaction(async (manager) => {
      const repository = manager.getRepository(CmsSection);

      const section = await repository.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!section) {
        throw new NotFoundException('CMS section not found');
      }

      section.status = dto.status;
      section.updatedBy = userId;
      section.archivedAt =
        dto.status === ContentStatus.ARCHIVED ? new Date() : null;

      const savedSection = await repository.save(section);

      await this.auditLogsService.record(
        {
          actorUserId: userId,
          project: savedSection.project,
          action: this.getStatusAuditAction(dto.status),
          entityType: 'CMS_SECTION',
          entityId: savedSection.id,
          description: `CMS section ${savedSection.sectionKey} status changed to ${dto.status}`,
          metadata: {
            status: dto.status,
          },
        },
        manager,
      );

      return savedSection;
    });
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
        section.project !== dto.project || section.pageKey !== dto.pageKey,
    );

    if (hasWrongSection) {
      throw new BadRequestException(
        'All reordered sections must belong to the selected project and page',
      );
    }

    await this.cmsSectionRepository.manager.transaction(async (manager) => {
      for (const item of dto.items) {
        await manager.update(
          CmsSection,
          { id: item.id },
          {
            displayOrder: item.displayOrder,
            updatedBy: userId,
          },
        );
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
