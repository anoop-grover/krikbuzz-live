-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "RoleName" AS ENUM ('FAN', 'ADMIN');

-- CreateEnum
CREATE TYPE "PlayerRole" AS ENUM ('BATTER', 'BOWLER', 'ALL_ROUNDER', 'WICKET_KEEPER');

-- CreateEnum
CREATE TYPE "MatchStatus" AS ENUM ('SCHEDULED', 'LIVE', 'COMPLETED');

-- CreateEnum
CREATE TYPE "InningsStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED');

-- CreateEnum
CREATE TYPE "WicketType" AS ENUM ('BOWLED', 'CAUGHT', 'LBW', 'RUN_OUT', 'STUMPED', 'HIT_WICKET');

-- CreateEnum
CREATE TYPE "PredictionBucket" AS ENUM ('0-5', '6-10', '11+');

-- CreateEnum
CREATE TYPE "CommentarySource" AS ENUM ('AI', 'FALLBACK');

-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('WICKET', 'INNINGS_END', 'PREDICTION_SCORED');

-- CreateTable
CREATE TABLE "roles" (
    "name" "RoleName" NOT NULL,
    "description" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("name")
);

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "RoleName" NOT NULL DEFAULT 'FAN',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "teams" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "short_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "teams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "players" (
    "id" TEXT NOT NULL,
    "team_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" "PlayerRole" NOT NULL,
    "batting_order" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "players_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "matches" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "venue" TEXT NOT NULL,
    "status" "MatchStatus" NOT NULL DEFAULT 'SCHEDULED',
    "overs_per_innings" INTEGER NOT NULL,
    "last_seq" INTEGER NOT NULL DEFAULT 0,
    "home_team_id" TEXT NOT NULL,
    "away_team_id" TEXT NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "matches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "innings" (
    "id" TEXT NOT NULL,
    "match_id" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "batting_team_id" TEXT NOT NULL,
    "bowling_team_id" TEXT NOT NULL,
    "status" "InningsStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "runs" INTEGER NOT NULL DEFAULT 0,
    "wickets" INTEGER NOT NULL DEFAULT 0,
    "legal_balls" INTEGER NOT NULL DEFAULT 0,
    "extras" INTEGER NOT NULL DEFAULT 0,
    "started_at" TIMESTAMPTZ(3),
    "ended_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "innings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "balls" (
    "id" TEXT NOT NULL,
    "match_id" TEXT NOT NULL,
    "innings_id" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "over_number" INTEGER NOT NULL,
    "ball_number" INTEGER NOT NULL,
    "striker_id" TEXT NOT NULL,
    "non_striker_id" TEXT NOT NULL,
    "bowler_id" TEXT NOT NULL,
    "runs_off_bat" INTEGER NOT NULL DEFAULT 0,
    "wides" INTEGER NOT NULL DEFAULT 0,
    "no_balls" INTEGER NOT NULL DEFAULT 0,
    "byes" INTEGER NOT NULL DEFAULT 0,
    "leg_byes" INTEGER NOT NULL DEFAULT 0,
    "extras" INTEGER NOT NULL DEFAULT 0,
    "total_runs" INTEGER NOT NULL DEFAULT 0,
    "is_legal" BOOLEAN NOT NULL DEFAULT true,
    "is_wicket" BOOLEAN NOT NULL DEFAULT false,
    "wicket_type" "WicketType",
    "dismissed_player_id" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "balls_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commentaries" (
    "id" TEXT NOT NULL,
    "match_id" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "source" "CommentarySource" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "commentaries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "predictions" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "match_id" TEXT NOT NULL,
    "innings_number" INTEGER NOT NULL,
    "over_number" INTEGER NOT NULL,
    "bucket" "PredictionBucket" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "predictions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prediction_results" (
    "id" TEXT NOT NULL,
    "prediction_id" TEXT NOT NULL,
    "actual_runs" INTEGER NOT NULL,
    "actual_bucket" "PredictionBucket" NOT NULL,
    "points" INTEGER NOT NULL,
    "scored_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prediction_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_messages" (
    "id" TEXT NOT NULL,
    "match_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "match_id" TEXT,
    "type" "NotificationType" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "read_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_role_idx" ON "users"("role");

-- CreateIndex
CREATE UNIQUE INDEX "teams_name_key" ON "teams"("name");

-- CreateIndex
CREATE UNIQUE INDEX "teams_short_name_key" ON "teams"("short_name");

-- CreateIndex
CREATE UNIQUE INDEX "players_team_id_batting_order_key" ON "players"("team_id", "batting_order");

-- CreateIndex
CREATE INDEX "matches_status_starts_at_idx" ON "matches"("status", "starts_at");

-- CreateIndex
CREATE INDEX "matches_home_team_id_idx" ON "matches"("home_team_id");

-- CreateIndex
CREATE INDEX "matches_away_team_id_idx" ON "matches"("away_team_id");

-- CreateIndex
CREATE INDEX "innings_batting_team_id_idx" ON "innings"("batting_team_id");

-- CreateIndex
CREATE INDEX "innings_bowling_team_id_idx" ON "innings"("bowling_team_id");

-- CreateIndex
CREATE UNIQUE INDEX "innings_match_id_number_key" ON "innings"("match_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "innings_id_match_id_key" ON "innings"("id", "match_id");

-- CreateIndex
CREATE INDEX "balls_innings_id_over_number_idx" ON "balls"("innings_id", "over_number");

-- CreateIndex
CREATE INDEX "balls_innings_id_striker_id_idx" ON "balls"("innings_id", "striker_id");

-- CreateIndex
CREATE INDEX "balls_innings_id_bowler_id_idx" ON "balls"("innings_id", "bowler_id");

-- CreateIndex
CREATE UNIQUE INDEX "balls_match_id_seq_key" ON "balls"("match_id", "seq");

-- CreateIndex
CREATE UNIQUE INDEX "commentaries_match_id_seq_key" ON "commentaries"("match_id", "seq");

-- CreateIndex
CREATE INDEX "predictions_match_id_innings_number_over_number_idx" ON "predictions"("match_id", "innings_number", "over_number");

-- CreateIndex
CREATE UNIQUE INDEX "predictions_user_id_match_id_innings_number_over_number_key" ON "predictions"("user_id", "match_id", "innings_number", "over_number");

-- CreateIndex
CREATE UNIQUE INDEX "prediction_results_prediction_id_key" ON "prediction_results"("prediction_id");

-- CreateIndex
CREATE INDEX "chat_messages_match_id_created_at_idx" ON "chat_messages"("match_id", "created_at");

-- CreateIndex
CREATE INDEX "chat_messages_user_id_created_at_idx" ON "chat_messages"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "notifications_user_id_created_at_idx" ON "notifications"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "notifications_match_id_idx" ON "notifications"("match_id");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_role_fkey" FOREIGN KEY ("role") REFERENCES "roles"("name") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "players" ADD CONSTRAINT "players_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_home_team_id_fkey" FOREIGN KEY ("home_team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_away_team_id_fkey" FOREIGN KEY ("away_team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "innings" ADD CONSTRAINT "innings_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "innings" ADD CONSTRAINT "innings_batting_team_id_fkey" FOREIGN KEY ("batting_team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "innings" ADD CONSTRAINT "innings_bowling_team_id_fkey" FOREIGN KEY ("bowling_team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balls" ADD CONSTRAINT "balls_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balls" ADD CONSTRAINT "balls_innings_id_match_id_fkey" FOREIGN KEY ("innings_id", "match_id") REFERENCES "innings"("id", "match_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balls" ADD CONSTRAINT "balls_striker_id_fkey" FOREIGN KEY ("striker_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balls" ADD CONSTRAINT "balls_non_striker_id_fkey" FOREIGN KEY ("non_striker_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balls" ADD CONSTRAINT "balls_bowler_id_fkey" FOREIGN KEY ("bowler_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balls" ADD CONSTRAINT "balls_dismissed_player_id_fkey" FOREIGN KEY ("dismissed_player_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commentaries" ADD CONSTRAINT "commentaries_match_id_seq_fkey" FOREIGN KEY ("match_id", "seq") REFERENCES "balls"("match_id", "seq") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prediction_results" ADD CONSTRAINT "prediction_results_prediction_id_fkey" FOREIGN KEY ("prediction_id") REFERENCES "predictions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Everything below is hand-written: Prisma's schema language cannot express it.

-- Roles are reference data the app cannot run without, so they ship with the schema, not the seed.
INSERT INTO "roles" ("name", "description") VALUES
  ('FAN', 'Follows matches, predicts and chats'),
  ('ADMIN', 'Can also control match simulation');

ALTER TABLE "users"
  ADD CONSTRAINT "users_email_normalized" CHECK ("email" = lower(btrim("email")));

ALTER TABLE "matches"
  ADD CONSTRAINT "matches_two_teams" CHECK ("home_team_id" <> "away_team_id"),
  ADD CONSTRAINT "matches_overs_positive" CHECK ("overs_per_innings" > 0),
  ADD CONSTRAINT "matches_last_seq_nonnegative" CHECK ("last_seq" >= 0);

ALTER TABLE "innings"
  ADD CONSTRAINT "innings_two_teams" CHECK ("batting_team_id" <> "bowling_team_id"),
  ADD CONSTRAINT "innings_number_positive" CHECK ("number" >= 1),
  ADD CONSTRAINT "innings_totals_valid" CHECK (
    "legal_balls" >= 0 AND "wickets" BETWEEN 0 AND 10 AND "extras" >= 0 AND "runs" >= "extras"
  );

ALTER TABLE "balls"
  ADD CONSTRAINT "balls_position_valid" CHECK (
    "seq" >= 1 AND "over_number" >= 1 AND "ball_number" BETWEEN 1 AND 6
  ),
  ADD CONSTRAINT "balls_runs_nonnegative" CHECK (
    "runs_off_bat" BETWEEN 0 AND 6 AND "wides" >= 0 AND "no_balls" >= 0 AND "byes" >= 0 AND "leg_byes" >= 0
  ),
  ADD CONSTRAINT "balls_extras_add_up" CHECK ("extras" = "wides" + "no_balls" + "byes" + "leg_byes"),
  ADD CONSTRAINT "balls_total_adds_up" CHECK ("total_runs" = "runs_off_bat" + "extras"),
  ADD CONSTRAINT "balls_legality_matches_extras" CHECK ("is_legal" = ("wides" = 0 AND "no_balls" = 0)),
  ADD CONSTRAINT "balls_wicket_details" CHECK (
    "is_wicket" = ("wicket_type" IS NOT NULL) AND "is_wicket" = ("dismissed_player_id" IS NOT NULL)
  ),
  ADD CONSTRAINT "balls_two_batters" CHECK ("striker_id" <> "non_striker_id");

ALTER TABLE "predictions"
  ADD CONSTRAINT "predictions_position_valid" CHECK ("innings_number" >= 1 AND "over_number" >= 1);

ALTER TABLE "prediction_results"
  ADD CONSTRAINT "prediction_results_points_valid" CHECK ("points" IN (0, 3, 10) AND "actual_runs" >= 0);
