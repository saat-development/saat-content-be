import { MigrationInterface, QueryRunner } from 'typeorm';

export class DropOwnerBranchMachineTables1784276862589 implements MigrationInterface {
  name = 'DropOwnerBranchMachineTables1784276862589';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "machines" CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS "branches" CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS "owners" CASCADE`);
    await queryRunner.query(
      `DROP TYPE IF EXISTS "public"."machines_project_enum"`,
    );
    await queryRunner.query(
      `DROP TYPE IF EXISTS "public"."machines_type_enum"`,
    );
    await queryRunner.query(
      `DROP TYPE IF EXISTS "public"."machines_mode_enum"`,
    );
    await queryRunner.query(
      `DROP TYPE IF EXISTS "public"."machines_status_enum"`,
    );
    await queryRunner.query(
      `DROP TYPE IF EXISTS "public"."branches_status_enum"`,
    );
    await queryRunner.query(
      `DROP TYPE IF EXISTS "public"."owners_project_enum"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."machines_project_enum" AS ENUM('WATER', 'WASH')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."machines_type_enum" AS ENUM('WATER_VENDING', 'WASH_BUSINESS', 'WASH_HOME')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."machines_mode_enum" AS ENUM('ONLINE', 'OFFLINE')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."machines_status_enum" AS ENUM('ONLINE', 'OFFLINE', 'MAINTENANCE')`,
    );
    await queryRunner.query(
      `CREATE TABLE "machines" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "serial_number" character varying NOT NULL, "model" character varying NOT NULL, "project" "public"."machines_project_enum" NOT NULL, "type" "public"."machines_type_enum" NOT NULL, "mode" "public"."machines_mode_enum" NOT NULL DEFAULT 'OFFLINE', "status" "public"."machines_status_enum" NOT NULL DEFAULT 'OFFLINE', "purchase_date" date, "installation_date" date, "warranty_months" integer, "price_setting" numeric(10,2), "duration_minutes" integer, "qr_code_url" character varying, "owner_id" uuid, "branch_id" uuid, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_c7c3a3353238c4e71535a30ddd3" UNIQUE ("serial_number"), CONSTRAINT "PK_7b0817c674bb984650c5274e713" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."branches_status_enum" AS ENUM('ACTIVE', 'MAINTENANCE', 'OFFLINE')`,
    );
    await queryRunner.query(
      `CREATE TABLE "branches" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying NOT NULL, "location" character varying NOT NULL, "status" "public"."branches_status_enum" NOT NULL DEFAULT 'ACTIVE', "owner_id" uuid NOT NULL, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_7f37d3b42defea97f1df0d19535" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."owners_project_enum" AS ENUM('WATER', 'WASH')`,
    );
    await queryRunner.query(
      `CREATE TABLE "owners" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "code" character varying NOT NULL, "business_name" character varying NOT NULL, "project" "public"."owners_project_enum" NOT NULL, "user_id" uuid NOT NULL, "notes" text, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_85db607eb6300b6ff7d8f4ed07f" UNIQUE ("code"), CONSTRAINT "UQ_1f1f1e1ea34d4ac6a403a643b9e" UNIQUE ("user_id", "project"), CONSTRAINT "PK_42838282f2e6b216301a70b02d6" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "machines" ADD CONSTRAINT "FK_ae5fc7c913a1a9d741f6651fe04" FOREIGN KEY ("owner_id") REFERENCES "owners"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "machines" ADD CONSTRAINT "FK_552bf1d7f86b283d2dff1050cad" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "branches" ADD CONSTRAINT "FK_f9bc6014ebb3ccd5bcaf85d218e" FOREIGN KEY ("owner_id") REFERENCES "owners"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "owners" ADD CONSTRAINT "FK_f6bd589d3b8a701bf4e96ea9323" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }
}
