import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCoreTables1784098456219 implements MigrationInterface {
  name = 'CreateCoreTables1784098456219';

  public async up(queryRunner: QueryRunner): Promise<void> {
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
      `CREATE TYPE "public"."users_role_enum" AS ENUM('ADMIN', 'OWNER')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."users_status_enum" AS ENUM('ACTIVE', 'INVITED', 'DISABLED')`,
    );
    await queryRunner.query(
      `CREATE TABLE "users" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "email" character varying NOT NULL, "password_hash" character varying NOT NULL, "full_name" character varying NOT NULL, "phone" character varying, "role" "public"."users_role_enum" NOT NULL DEFAULT 'OWNER', "status" "public"."users_status_enum" NOT NULL DEFAULT 'ACTIVE', "must_change_password" boolean NOT NULL DEFAULT false, "last_login_at" TIMESTAMP, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_97672ac88f789774dd47f7c8be3" UNIQUE ("email"), CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "refresh_tokens" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "token_hash" character varying NOT NULL, "user_id" uuid NOT NULL, "family" uuid NOT NULL, "expires_at" TIMESTAMP NOT NULL, "revoked_at" TIMESTAMP, "created_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_a7838d2ba25be1342091b6695f1" UNIQUE ("token_hash"), CONSTRAINT "PK_7d8bee0204106019488c4c50ffa" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_968936751ab847471635be8dc0" ON "refresh_tokens"  ("family") `,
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
    await queryRunner.query(
      `ALTER TABLE "refresh_tokens" ADD CONSTRAINT "FK_3ddc983c5f7bcf132fd8732c3f4" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "refresh_tokens" DROP CONSTRAINT "FK_3ddc983c5f7bcf132fd8732c3f4"`,
    );
    await queryRunner.query(
      `ALTER TABLE "owners" DROP CONSTRAINT "FK_f6bd589d3b8a701bf4e96ea9323"`,
    );
    await queryRunner.query(
      `ALTER TABLE "branches" DROP CONSTRAINT "FK_f9bc6014ebb3ccd5bcaf85d218e"`,
    );
    await queryRunner.query(
      `ALTER TABLE "machines" DROP CONSTRAINT "FK_552bf1d7f86b283d2dff1050cad"`,
    );
    await queryRunner.query(
      `ALTER TABLE "machines" DROP CONSTRAINT "FK_ae5fc7c913a1a9d741f6651fe04"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_968936751ab847471635be8dc0"`,
    );
    await queryRunner.query(`DROP TABLE "refresh_tokens"`);
    await queryRunner.query(`DROP TABLE "users"`);
    await queryRunner.query(`DROP TYPE "public"."users_status_enum"`);
    await queryRunner.query(`DROP TYPE "public"."users_role_enum"`);
    await queryRunner.query(`DROP TABLE "owners"`);
    await queryRunner.query(`DROP TYPE "public"."owners_project_enum"`);
    await queryRunner.query(`DROP TABLE "branches"`);
    await queryRunner.query(`DROP TYPE "public"."branches_status_enum"`);
    await queryRunner.query(`DROP TABLE "machines"`);
    await queryRunner.query(`DROP TYPE "public"."machines_status_enum"`);
    await queryRunner.query(`DROP TYPE "public"."machines_mode_enum"`);
    await queryRunner.query(`DROP TYPE "public"."machines_type_enum"`);
    await queryRunner.query(`DROP TYPE "public"."machines_project_enum"`);
  }
}
