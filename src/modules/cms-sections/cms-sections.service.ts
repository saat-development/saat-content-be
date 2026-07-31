import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, QueryFailedError, Repository } from 'typeorm';
import { ContentStatus } from '../../common/enums/content-status.enum';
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
  ) {}

  async create(dto: CreateCmsSectionDto, userId: string) {
    const section = this.cmsSectionRepository.create({
      project: dto.project,
      pageKey: dto.pageKey,
      sectionKey: dto.sectionKey,
      sectionType: dto.sectionType,
      displayOrder: dto.displayOrder ?? 0,
      status: ContentStatus.DRAFT,
      createdBy: userId,
      updatedBy: userId,
      archivedAt: null,
      primaryMediaId: null,
      publishAt: null,
      unpublishAt: null,
    });

    try {
      return await this.cmsSectionRepository.save(section);
    } catch (error: unknown) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          'A CMS section with this project and section key already exists',
        );
      }

      throw error;
    }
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
    const section = await this.findSectionOrThrow(id);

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

    section.updatedBy = userId;

    try {
      return await this.cmsSectionRepository.save(section);
    } catch (error: unknown) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          'A CMS section with this project and section key already exists',
        );
      }

      throw error;
    }
  }

  async updateStatus(
    id: string,
    dto: UpdateCmsSectionStatusDto,
    userId: string,
  ) {
    const section = await this.findSectionOrThrow(id);

    section.status = dto.status;
    section.updatedBy = userId;

    if (dto.status === ContentStatus.ARCHIVED) {
      section.archivedAt = new Date();
    } else {
      section.archivedAt = null;
    }

    return this.cmsSectionRepository.save(section);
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
    });

    if (!section) {
      throw new NotFoundException('CMS section not found');
    }

    return section;
  }

  private isUniqueConstraintError(error: unknown): boolean {
    if (!(error instanceof QueryFailedError)) {
      return false;
    }

    const driverError = error.driverError as PostgresDriverError;

    return driverError.code === '23505';
  }
}
