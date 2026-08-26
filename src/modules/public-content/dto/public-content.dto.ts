export class PublicContentDto {
  id: string;

  project: string;

  pageKey: string;

  sectionKey: string;

  sectionType: string;

  displayOrder: number;

  primaryMediaId: string | null;

  publishAt: Date | null;

  unpublishAt: Date | null;

  translations: {
    language: string;
    title: string | null;
    subtitle: string | null;
    description: string | null;
    contentJson: Record<string, unknown>;
    buttonText: string | null;
    buttonUrl: string | null;
  }[];
}
