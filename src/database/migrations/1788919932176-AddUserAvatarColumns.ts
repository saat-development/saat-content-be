import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddUserAvatarColumns1788919932176 implements MigrationInterface {
  name = 'AddUserAvatarColumns1788919932176';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" ADD "avatar_storage_key" character varying(500)`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD "avatar_mime_type" character varying(150)`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD "avatar_file_size_bytes" bigint`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" DROP COLUMN "avatar_file_size_bytes"`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" DROP COLUMN "avatar_mime_type"`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" DROP COLUMN "avatar_storage_key"`,
    );
  }
}
