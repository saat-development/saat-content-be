import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateContentTables1784189237968 implements MigrationInterface {
  name = 'CreateContentTables1784189237968';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."cms_sections_project_enum" AS ENUM('WATER', 'WASH')`,
    );
    await queryRunner.query(
      `CREATE TABLE "cms_sections" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "project" "public"."cms_sections_project_enum" NOT NULL, "key" character varying NOT NULL, "title" character varying, "content" jsonb NOT NULL DEFAULT '{}', "visible" boolean NOT NULL DEFAULT true, "sort_order" integer NOT NULL DEFAULT '0', "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_9f4d17b12127be7dee9344af0b8" UNIQUE ("project", "key"), CONSTRAINT "PK_8a6c47187b3218a942778ad2e9f" PRIMARY KEY ("id"))`,
    );

    await queryRunner.query(
      `CREATE TYPE "public"."media_assets_project_enum" AS ENUM('WATER', 'WASH', 'GENERAL')`,
    );
    await queryRunner.query(
      `CREATE TABLE "media_assets" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "filename" character varying NOT NULL, "url" character varying NOT NULL, "project" "public"."media_assets_project_enum" NOT NULL, "size_bytes" integer NOT NULL, "created_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_ca47e9f67a5e5d8af1e75d66ee6" PRIMARY KEY ("id"))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "media_assets"`);
    await queryRunner.query(`DROP TYPE "public"."media_assets_project_enum"`);

    await queryRunner.query(`DROP TABLE "cms_sections"`);
    await queryRunner.query(`DROP TYPE "public"."cms_sections_project_enum"`);
  }
}
