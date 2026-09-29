import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash } from 'crypto';
import { EntityManager, Repository } from 'typeorm';
import { ContentStatus } from '../../common/enums/content-status.enum';
import { MediaProject } from '../../common/enums/media-project.enum';
import { MediaType } from '../../common/enums/media-type.enum';
import { ProjectCode } from '../../common/enums/project-code.enum';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { MediaAsset } from '../media/entities/media-asset.entity';
import { CmsUpdateAction } from '../realtime/cms-update-action.enum';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { GetCmsSectionVersionsQueryDto } from './dto/get-cms-section-versions-query.dto';
import { RollbackCmsSectionDto } from './dto/rollback-cms-section.dto';
import { CmsSection } from './entities/cms-section.entity';
import { CmsSectionTranslation } from './entities/cms-section-translation.entity';
import { CmsSectionVersion } from './entities/cms-section-version.entity';
import { isValidSectionForProject } from './config/cms-section-registry';
import {
  CmsSectionSnapshot,
  CmsSectionSnapshotWithResolvedMedia,
} from './interfaces/cms-section-snapshot.interface';

export interface RollbackResult {
  rolledBack: boolean;
  reason?: 'no-change';
  preRollbackVersionNumber?: number;
  preRollbackVersionReused?: boolean;
  warnings: string[];
}

type PublicVersionListItem = {
  id: string;
  versionNumber: number;
  creator: {
    id: string;
    fullName: string;
    email: string;
  } | null;
  createdAt: Date;
};

/** Recursively sorts object keys (arrays keep their own order — order is semantically meaningful inside contentJson, e.g. a Hero's stats list) so two snapshots with the same content but different key-insertion order still compare equal. */
function sortObjectKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortObjectKeysDeep);
  }

  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return Object.keys(record)
      .sort()
      .reduce<Record<string, unknown>>((acc, key) => {
        acc[key] = sortObjectKeysDeep(record[key]);
        return acc;
      }, {});
  }

  return value;
}

/** The `translations` array itself is order-independent (looked up by language, not position), unlike arrays nested inside a translation's own contentJson — so it's sorted by language before the generic key-sort, separately from sortObjectKeysDeep's array pass-through. */
function normalizeSnapshotForComparison(snapshot: CmsSectionSnapshot): unknown {
  const sortedTranslations = [...snapshot.translations].sort((a, b) =>
    a.language.localeCompare(b.language),
  );

  return sortObjectKeysDeep({
    section: snapshot.section,
    translations: sortedTranslations,
  });
}

function snapshotsAreEquivalent(
  a: CmsSectionSnapshot,
  b: CmsSectionSnapshot,
): boolean {
  return (
    JSON.stringify(normalizeSnapshotForComparison(a)) ===
    JSON.stringify(normalizeSnapshotForComparison(b))
  );
}

function computeContentHash(snapshot: CmsSectionSnapshot): string {
  return createHash('sha256')
    .update(JSON.stringify(normalizeSnapshotForComparison(snapshot)))
    .digest('hex');
}

@Injectable()
export class CmsVersionsService {
  private readonly logger = new Logger(CmsVersionsService.name);

  constructor(
    @InjectRepository(CmsSectionVersion)
    private readonly versionRepository: Repository<CmsSectionVersion>,
    @InjectRepository(CmsSection)
    private readonly sectionRepository: Repository<CmsSection>,
    @InjectRepository(MediaAsset)
    private readonly mediaRepository: Repository<MediaAsset>,
    private readonly auditLogsService: AuditLogsService,
    private readonly realtimeGateway: RealtimeGateway,
  ) {}

  private buildSnapshot(
    section: CmsSection,
    translations: CmsSectionTranslation[],
  ): CmsSectionSnapshot {
    return {
      section: {
        sectionKey: section.sectionKey,
        sectionType: section.sectionType,
        displayOrder: section.displayOrder,
        status: section.status,
        primaryMediaId: section.primaryMediaId,
      },
      translations: translations.map((translation) => ({
        language: translation.language,
        title: translation.title,
        subtitle: translation.subtitle,
        description: translation.description,
        contentJson: translation.contentJson,
        buttonText: translation.buttonText,
        buttonUrl: translation.buttonUrl,
      })),
    };
  }

  async captureSnapshot(
    sectionId: string,
    userId: string | null,
    manager: EntityManager,
  ): Promise<CmsSectionVersion> {
    const sectionRepository = manager.getRepository(CmsSection);
    const translationRepository = manager.getRepository(CmsSectionTranslation);
    const versionRepository = manager.getRepository(CmsSectionVersion);

    const section = await sectionRepository.findOne({
      where: { id: sectionId },
    });

    if (!section) {
      throw new NotFoundException('CMS section not found');
    }

    const translations = await translationRepository.find({
      where: { sectionId },
    });

    const snapshot = this.buildSnapshot(section, translations);
    const contentHash = computeContentHash(snapshot);

    const existingVersion = await versionRepository.findOne({
      where: { sectionId, contentHash },
    });

    if (existingVersion) {
      return existingVersion;
    }

    const nextVersionNumber = await this.nextVersionNumber(
      sectionId,
      versionRepository,
    );

    const version = versionRepository.create({
      sectionId,
      versionNumber: nextVersionNumber,
      snapshot,
      contentHash,
      createdBy: userId,
    });

    return versionRepository.save(version);
  }

  private async nextVersionNumber(
    sectionId: string,
    versionRepository: Repository<CmsSectionVersion>,
  ): Promise<number> {
    const maxResult = await versionRepository
      .createQueryBuilder('version')
      .select('MAX(version.versionNumber)', 'maxVersionNumber')
      .where('version.sectionId = :sectionId', { sectionId })
      .getRawOne<{ maxVersionNumber: string | null }>();

    return maxResult?.maxVersionNumber
      ? Number(maxResult.maxVersionNumber) + 1
      : 1;
  }

  async findAll(sectionId: string, query: GetCmsSectionVersionsQueryDto) {
    await this.ensureSectionExists(sectionId);

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const [data, total] = await this.versionRepository.findAndCount({
      where: { sectionId },
      relations: { creator: true },
      order: { versionNumber: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    return {
      data: data.map((version) => this.toPublicVersion(version)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(
    sectionId: string,
    versionId: string,
  ): Promise<
    PublicVersionListItem & { snapshot: CmsSectionSnapshotWithResolvedMedia }
  > {
    await this.ensureSectionExists(sectionId);

    const version = await this.findVersionOrThrow(sectionId, versionId);
    const primaryMedia = await this.resolvePrimaryMedia(
      version.snapshot.section.primaryMediaId,
      this.mediaRepository,
    );

    return {
      ...this.toPublicVersion(version),
      snapshot: {
        ...version.snapshot,
        section: {
          ...version.snapshot.section,
          primaryMedia,
        },
      },
    };
  }

  private async resolvePrimaryMedia(
    primaryMediaId: string | null,
    mediaRepository: Repository<MediaAsset>,
  ): Promise<MediaAsset | null> {
    if (!primaryMediaId) {
      return null;
    }

    return mediaRepository.findOne({
      where: { id: primaryMediaId },
      withDeleted: true,
    });
  }

  private toMediaProject(project: ProjectCode): MediaProject {
    return project === ProjectCode.WATER
      ? MediaProject.WATER
      : MediaProject.WASH;
  }

  private toPublicVersion(version: CmsSectionVersion): PublicVersionListItem {
    return {
      id: version.id,
      versionNumber: version.versionNumber,
      creator: version.creator
        ? {
            id: version.creator.id,
            fullName: version.creator.fullName,
            email: version.creator.email,
          }
        : null,
      createdAt: version.createdAt,
    };
  }

  async remove(
    sectionId: string,
    versionId: string,
    userId: string,
  ): Promise<void> {
    await this.versionRepository.manager.transaction(async (manager) => {
      const sectionRepository = manager.getRepository(CmsSection);
      const versionRepository = manager.getRepository(CmsSectionVersion);

      const section = await sectionRepository.findOne({
        where: { id: sectionId },
      });

      if (!section) {
        throw new NotFoundException('CMS section not found');
      }

      const version = await versionRepository.findOne({
        where: { id: versionId, sectionId },
      });

      if (!version) {
        throw new NotFoundException(
          'CMS section version not found for this section',
        );
      }

      await versionRepository.remove(version);

      await this.auditLogsService.record(
        {
          actorUserId: userId,
          project: section.project,
          action: 'SECTION_VERSION_DELETED',
          entityType: 'CMS_SECTION',
          entityId: section.id,
          description: `Version ${version.versionNumber} deleted for CMS section ${section.sectionKey}`,
          metadata: {
            deletedVersionNumber: version.versionNumber,
          },
        },
        manager,
      );
    });
  }

  async rollback(
    sectionId: string,
    versionId: string,
    dto: RollbackCmsSectionDto,
    userId: string,
  ): Promise<RollbackResult> {
    const warnings: string[] = [];
    let preRollbackVersionNumber: number | undefined;
    let preRollbackVersionReused: boolean | undefined;
    let isNoOp = false;
    let notifyProject: CmsSection['project'] | undefined;

    await this.versionRepository.manager.transaction(async (manager) => {
      const sectionRepository = manager.getRepository(CmsSection);
      const translationRepository = manager.getRepository(
        CmsSectionTranslation,
      );
      const versionRepository = manager.getRepository(CmsSectionVersion);
      const mediaRepository = manager.getRepository(MediaAsset);

      const section = await sectionRepository.findOne({
        where: { id: sectionId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!section) {
        throw new NotFoundException('CMS section not found');
      }

      const targetVersion = await versionRepository.findOne({
        where: { id: versionId, sectionId },
      });

      if (!targetVersion) {
        throw new NotFoundException(
          'CMS section version not found for this section',
        );
      }

      const { snapshot } = targetVersion;
      const restoredSectionKey =
        snapshot.section.sectionKey ?? section.sectionKey;

      if (
        !isValidSectionForProject(
          section.project,
          section.pageKey,
          restoredSectionKey,
          snapshot.section.sectionType,
        )
      ) {
        throw new BadRequestException(
          `Cannot restore sectionKey "${restoredSectionKey}" with sectionType "${snapshot.section.sectionType}" for project ${section.project}, page "${section.pageKey}"`,
        );
      }

      if (restoredSectionKey !== section.sectionKey) {
        const conflictingSection = await sectionRepository.findOne({
          where: {
            project: section.project,
            sectionKey: restoredSectionKey,
          },
          lock: { mode: 'pessimistic_write' },
        });

        if (conflictingSection && conflictingSection.id !== section.id) {
          throw new ConflictException(
            `Cannot restore sectionKey "${restoredSectionKey}" because another CMS section already uses it`,
          );
        }
      }

      const currentTranslations = await translationRepository.find({
        where: { sectionId },
      });
      const currentSnapshot = this.buildSnapshot(section, currentTranslations);
      const currentHash = computeContentHash(currentSnapshot);
      const targetPrimaryMedia = await this.resolvePrimaryMedia(
        targetVersion.snapshot.section.primaryMediaId,
        mediaRepository,
      );

      if (
        targetVersion.snapshot.section.primaryMediaId &&
        (!targetPrimaryMedia || targetPrimaryMedia.deletedAt)
      ) {
        warnings.push(
          'primaryMediaId no longer resolves to an active media asset',
        );
      }

      const historicalMediaIsAllowed =
        !targetPrimaryMedia ||
        Boolean(targetPrimaryMedia.deletedAt) ||
        (targetPrimaryMedia.mediaType === MediaType.IMAGE &&
          [this.toMediaProject(section.project), MediaProject.GENERAL].includes(
            targetPrimaryMedia.project,
          ));

      if (
        targetPrimaryMedia &&
        !targetPrimaryMedia.deletedAt &&
        !historicalMediaIsAllowed
      ) {
        throw new BadRequestException(
          'Historical primaryMediaId must reference an active image from the section project or GENERAL media',
        );
      }

      isNoOp = targetVersion.contentHash
        ? targetVersion.contentHash === currentHash
        : snapshotsAreEquivalent(currentSnapshot, targetVersion.snapshot);

      if (!isNoOp) {
        const wasPublished = section.status === ContentStatus.PUBLISHED;
        const existingMatch = await versionRepository.findOne({
          where: { sectionId, contentHash: currentHash },
          order: { versionNumber: 'DESC' },
        });

        if (existingMatch) {
          preRollbackVersionNumber = existingMatch.versionNumber;
          preRollbackVersionReused = true;
        } else {
          const preRollbackVersion = await this.captureSnapshot(
            sectionId,
            userId,
            manager,
          );
          preRollbackVersionNumber = preRollbackVersion.versionNumber;
          preRollbackVersionReused = false;
        }

        section.sectionKey = restoredSectionKey;
        section.sectionType = snapshot.section.sectionType;
        section.displayOrder = snapshot.section.displayOrder;
        section.status = snapshot.section.status;
        section.archivedAt =
          snapshot.section.status === ContentStatus.ARCHIVED
            ? new Date()
            : null;
        section.primaryMediaId =
          targetPrimaryMedia &&
          !targetPrimaryMedia.deletedAt &&
          historicalMediaIsAllowed
            ? snapshot.section.primaryMediaId
            : null;
        section.updatedBy = userId;

        const savedSection = await sectionRepository.save(section);

        const snapshotLanguages = new Set(
          snapshot.translations.map((translation) => translation.language),
        );

        const translationsToDelete = currentTranslations.filter(
          (translation) => !snapshotLanguages.has(translation.language),
        );

        if (translationsToDelete.length > 0) {
          await translationRepository.remove(translationsToDelete);
        }

        for (const snapshotTranslation of snapshot.translations) {
          const existing = currentTranslations.find(
            (translation) =>
              translation.language === snapshotTranslation.language,
          );

          const translation =
            existing ??
            translationRepository.create({
              sectionId,
              language: snapshotTranslation.language,
            });

          translation.title = snapshotTranslation.title;
          translation.subtitle = snapshotTranslation.subtitle;
          translation.description = snapshotTranslation.description;
          translation.contentJson = snapshotTranslation.contentJson;
          translation.buttonText = snapshotTranslation.buttonText;
          translation.buttonUrl = snapshotTranslation.buttonUrl;

          await translationRepository.save(translation);
        }

        await this.auditLogsService.record(
          {
            actorUserId: userId,
            project: savedSection.project,
            action: 'SECTION_ROLLED_BACK',
            entityType: 'CMS_SECTION',
            entityId: savedSection.id,
            description: `CMS section ${savedSection.sectionKey} rolled back to version ${targetVersion.versionNumber}`,
            metadata: {
              rolledBackToVersion: targetVersion.versionNumber,
              preRollbackVersionNumber,
              preRollbackVersionReused,
              reason: dto.reason ?? null,
            },
          },
          manager,
        );

        if (wasPublished || savedSection.status === ContentStatus.PUBLISHED) {
          notifyProject = savedSection.project;
        }
      }
    });

    if (notifyProject) {
      this.safeEmitCmsUpdated({
        project: notifyProject,
        sectionId,
        action: CmsUpdateAction.ROLLED_BACK,
      });
    }

    if (isNoOp) {
      return { rolledBack: false, reason: 'no-change', warnings };
    }

    return {
      rolledBack: true,
      preRollbackVersionNumber,
      preRollbackVersionReused,
      warnings,
    };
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

  private async ensureSectionExists(sectionId: string): Promise<void> {
    const exists = await this.sectionRepository.exists({
      where: { id: sectionId },
    });

    if (!exists) {
      throw new NotFoundException('CMS section not found');
    }
  }

  private async findVersionOrThrow(
    sectionId: string,
    versionId: string,
  ): Promise<CmsSectionVersion> {
    const version = await this.versionRepository.findOne({
      where: { id: versionId, sectionId },
      relations: { creator: true },
    });

    if (!version) {
      throw new NotFoundException(
        'CMS section version not found for this section',
      );
    }

    return version;
  }
}
