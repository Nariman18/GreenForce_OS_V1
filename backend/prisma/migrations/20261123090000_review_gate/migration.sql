-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('CLIENT_MEMBER', 'CLIENT_ADMIN', 'GW_ANALYST', 'GW_HEAD', 'GW_ADMIN');

-- CreateEnum
CREATE TYPE "OrganizationKind" AS ENUM ('CLIENT', 'GREEN_WAVE');

-- CreateEnum
CREATE TYPE "ClientTier" AS ENUM ('SEED', 'SPROUT', 'BLOOM');

-- CreateEnum
CREATE TYPE "SubmissionStatus" AS ENUM ('SUBMITTED', 'IN_REVIEW', 'AWAITING_SECOND_APPROVAL', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "RuleReviewDecision" AS ENUM ('PENDING', 'ACCEPTED', 'QUERIED');

-- CreateEnum
CREATE TYPE "EvidenceReviewStatus" AS ENUM ('PROVIDED', 'VERIFIED', 'REJECTED');

-- CreateEnum
CREATE TYPE "RejectReason" AS ENUM ('EVIDENCE_PROPERTY_MISMATCH', 'OUT_OF_SCOPE', 'SUSPECTED_ALTERED_DOCUMENT', 'DUPLICATE_SUBMISSION', 'OTHER');

-- CreateEnum
CREATE TYPE "PassportVersionStatus" AS ENUM ('VERIFIED', 'LEGACY_UNVERIFIED');

-- CreateEnum
CREATE TYPE "SealLevel" AS ENUM ('ADVANCED', 'QUALIFIED');

-- CreateTable
CREATE TABLE "organizations" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "OrganizationKind" NOT NULL DEFAULT 'CLIENT',
    "tier" "ClientTier",
    "country" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "organizations_pkey" PRIMARY KEY ("id")
);

-- Data: each distinct organisation name on existing users becomes a client organisation.
INSERT INTO "organizations" ("id", "name", "kind")
SELECT gen_random_uuid(), "organization", 'CLIENT' FROM (SELECT DISTINCT "organization" FROM "users") AS names;

ALTER TABLE "users" ADD COLUMN "organization_id" UUID,
ADD COLUMN "role" "UserRole" NOT NULL DEFAULT 'CLIENT_MEMBER';
UPDATE "users" AS u SET "organization_id" = o."id" FROM "organizations" AS o WHERE o."name" = u."organization";
-- Existing accounts were each client's only account, so they become client admins (they may submit for review).
UPDATE "users" SET "role" = 'CLIENT_ADMIN';
ALTER TABLE "users" ALTER COLUMN "organization_id" SET NOT NULL, DROP COLUMN "organization";

ALTER TABLE "projects" ADD COLUMN "organization_id" UUID;
UPDATE "projects" AS p SET "organization_id" = u."organization_id" FROM "users" AS u WHERE u."id" = p."owner_id";
ALTER TABLE "projects" ALTER COLUMN "organization_id" SET NOT NULL;

-- AlterTable
ALTER TABLE "audit_events" ADD COLUMN     "snapshot_fingerprint" TEXT,
ADD COLUMN     "submission_id" UUID,
ALTER COLUMN "project_id" DROP NOT NULL;

-- AlterTable
-- Data: every existing "verified" flag was set by the client on its own evidence (CTO feedback P0-01), so all
-- existing evidence returns to PROVIDED (awaiting Green Wave verification).
ALTER TABLE "evidence" DROP COLUMN "verified",
DROP COLUMN "verified_at",
ADD COLUMN     "review_note" TEXT,
ADD COLUMN     "review_status" "EvidenceReviewStatus" NOT NULL DEFAULT 'PROVIDED',
ADD COLUMN     "reviewed_at" TIMESTAMPTZ,
ADD COLUMN     "reviewed_by_id" UUID;

-- AlterTable
ALTER TABLE "passport_snapshots" ADD COLUMN     "countersigned_by_id" UUID,
ADD COLUMN     "seal_algorithm" TEXT,
ADD COLUMN     "seal_key_id" TEXT,
ADD COLUMN     "seal_level" "SealLevel",
ADD COLUMN     "seal_provider" TEXT,
ADD COLUMN     "seal_signature" TEXT,
ADD COLUMN     "sealed_at" TIMESTAMPTZ,
ADD COLUMN     "status" "PassportVersionStatus" NOT NULL DEFAULT 'LEGACY_UNVERIFIED',
ADD COLUMN     "submission_id" UUID;
-- Data: existing versions were self-issued by clients before the review gate, so they stay LEGACY_UNVERIFIED;
-- from now on only a Green Wave approval issues (VERIFIED) versions.
ALTER TABLE "passport_snapshots" ALTER COLUMN "status" SET DEFAULT 'VERIFIED';

-- AlterTable
ALTER TABLE "project_materials" ADD COLUMN     "quantity" DOUBLE PRECISION,
ADD COLUMN     "replaces_material_id" UUID,
ADD COLUMN     "spend_amount" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "suppliers" ADD COLUMN     "ecovadis_id" TEXT;

-- CreateTable
CREATE TABLE "submissions" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "status" "SubmissionStatus" NOT NULL DEFAULT 'SUBMITTED',
    "resubmission" BOOLEAN NOT NULL DEFAULT false,
    "snapshot_content" JSONB NOT NULL,
    "snapshot_fingerprint" TEXT NOT NULL,
    "requires_second_approval" BOOLEAN NOT NULL DEFAULT false,
    "submitted_by_id" UUID NOT NULL,
    "submitted_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "client_message" TEXT,
    "due_at" TIMESTAMPTZ NOT NULL,
    "assignee_id" UUID,
    "first_approver_id" UUID,
    "first_approved_at" TIMESTAMPTZ,
    "second_approver_id" UUID,
    "decided_at" TIMESTAMPTZ,
    "decision_message" TEXT,
    "reject_reason" "RejectReason",
    "change_requests" JSONB,

    CONSTRAINT "submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "submission_rule_reviews" (
    "submission_id" UUID NOT NULL,
    "rule_id" TEXT NOT NULL,
    "decision" "RuleReviewDecision" NOT NULL DEFAULT 'PENDING',
    "note" TEXT,
    "reviewed_by_id" UUID NOT NULL,
    "reviewed_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "submission_rule_reviews_pkey" PRIMARY KEY ("submission_id","rule_id")
);

-- CreateTable
CREATE TABLE "rule_sign_offs" (
    "id" UUID NOT NULL,
    "rule_id" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "signed_off_by_id" UUID NOT NULL,
    "signed_off_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "next_review_at" DATE NOT NULL,
    "note" TEXT,

    CONSTRAINT "rule_sign_offs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "eprel_products" (
    "registration_number" TEXT NOT NULL,
    "product_group" TEXT NOT NULL,
    "supplier_or_trademark" TEXT,
    "model_identifier" TEXT,
    "energy_class" TEXT,
    "energy_class_range" TEXT,
    "status" TEXT,
    "fetched_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "eprel_products_pkey" PRIMARY KEY ("registration_number")
);

-- CreateTable
CREATE TABLE "project_products" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "registration_number" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_esg_ratings" (
    "supplier_id" UUID NOT NULL,
    "overall_score" DOUBLE PRECISION NOT NULL,
    "environment" DOUBLE PRECISION,
    "labor_human_rights" DOUBLE PRECISION,
    "ethics" DOUBLE PRECISION,
    "sustainable_procurement" DOUBLE PRECISION,
    "medal" TEXT,
    "valid_until" DATE,
    "fetched_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "supplier_esg_ratings_pkey" PRIMARY KEY ("supplier_id")
);

-- CreateTable
CREATE TABLE "passport_shares" (
    "id" UUID NOT NULL,
    "passport_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "revoked_at" TIMESTAMPTZ,

    CONSTRAINT "passport_shares_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "passport_share_accesses" (
    "id" UUID NOT NULL,
    "share_id" UUID NOT NULL,
    "accessed_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip_hash" TEXT,
    "user_agent" TEXT,

    CONSTRAINT "passport_share_accesses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "organizations_name_key" ON "organizations"("name");

-- CreateIndex
CREATE INDEX "submissions_status_due_at_idx" ON "submissions"("status", "due_at");

-- CreateIndex
CREATE UNIQUE INDEX "submissions_project_id_number_key" ON "submissions"("project_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "rule_sign_offs_rule_id_version_key" ON "rule_sign_offs"("rule_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "project_products_project_id_registration_number_key" ON "project_products"("project_id", "registration_number");

-- CreateIndex
CREATE UNIQUE INDEX "passport_shares_token_hash_key" ON "passport_shares"("token_hash");

-- CreateIndex
CREATE INDEX "passport_share_accesses_share_id_accessed_at_idx" ON "passport_share_accesses"("share_id", "accessed_at");

-- CreateIndex
CREATE INDEX "audit_events_created_at_idx" ON "audit_events"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "passport_snapshots_submission_id_key" ON "passport_snapshots"("submission_id");

-- CreateIndex
CREATE INDEX "projects_organization_id_idx" ON "projects"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_ecovadis_id_key" ON "suppliers"("ecovadis_id");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_materials" ADD CONSTRAINT "project_materials_replaces_material_id_fkey" FOREIGN KEY ("replaces_material_id") REFERENCES "materials"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidence" ADD CONSTRAINT "evidence_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "passport_snapshots" ADD CONSTRAINT "passport_snapshots_countersigned_by_id_fkey" FOREIGN KEY ("countersigned_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "passport_snapshots" ADD CONSTRAINT "passport_snapshots_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_submitted_by_id_fkey" FOREIGN KEY ("submitted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_assignee_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_first_approver_id_fkey" FOREIGN KEY ("first_approver_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_second_approver_id_fkey" FOREIGN KEY ("second_approver_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_rule_reviews" ADD CONSTRAINT "submission_rule_reviews_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_rule_reviews" ADD CONSTRAINT "submission_rule_reviews_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rule_sign_offs" ADD CONSTRAINT "rule_sign_offs_signed_off_by_id_fkey" FOREIGN KEY ("signed_off_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_products" ADD CONSTRAINT "project_products_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_products" ADD CONSTRAINT "project_products_registration_number_fkey" FOREIGN KEY ("registration_number") REFERENCES "eprel_products"("registration_number") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_esg_ratings" ADD CONSTRAINT "supplier_esg_ratings_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "passport_shares" ADD CONSTRAINT "passport_shares_passport_id_fkey" FOREIGN KEY ("passport_id") REFERENCES "passport_snapshots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "passport_shares" ADD CONSTRAINT "passport_shares_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "passport_share_accesses" ADD CONSTRAINT "passport_share_accesses_share_id_fkey" FOREIGN KEY ("share_id") REFERENCES "passport_shares"("id") ON DELETE CASCADE ON UPDATE CASCADE;

