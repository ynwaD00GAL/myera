CREATE TYPE "public"."coverage_level" AS ENUM('none', 'partial', 'full');--> statement-breakpoint
CREATE TYPE "public"."data_source" AS ENUM('openfootball', 'wikipedia', 'espn', 'football_data_org', 'football_data_co_uk', 'manual');--> statement-breakpoint
CREATE TYPE "public"."ingest_status" AS ENUM('running', 'ok', 'failed');--> statement-breakpoint
CREATE TYPE "public"."match_event_type" AS ENUM('goal', 'penalty_goal', 'own_goal', 'penalty_miss', 'yellow_card', 'second_yellow', 'red_card');--> statement-breakpoint
CREATE TYPE "public"."match_status" AS ENUM('scheduled', 'live', 'finished', 'postponed', 'abandoned', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."season_status" AS ENUM('upcoming', 'current', 'finished');--> statement-breakpoint
CREATE TABLE "competitions" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "competitions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"code" text NOT NULL,
	"name" text NOT NULL,
	"country" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "competitions_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "player_source_ids" (
	"source" "data_source" NOT NULL,
	"external_id" text NOT NULL,
	"player_id" integer NOT NULL,
	CONSTRAINT "player_source_ids_source_external_id_pk" PRIMARY KEY("source","external_id")
);
--> statement-breakpoint
CREATE TABLE "players" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "players_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"full_name" text,
	"date_of_birth" date,
	"nationality" text,
	"position" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "players_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "points_adjustments" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "points_adjustments_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"season_id" integer NOT NULL,
	"team_id" integer NOT NULL,
	"points" smallint NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "points_nonzero" CHECK ("points_adjustments"."points" <> 0)
);
--> statement-breakpoint
CREATE TABLE "seasons" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "seasons_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"competition_id" integer NOT NULL,
	"start_year" smallint NOT NULL,
	"label" text NOT NULL,
	"status" "season_status" DEFAULT 'upcoming' NOT NULL,
	"frozen_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "squad_memberships" (
	"season_id" integer NOT NULL,
	"team_id" integer NOT NULL,
	"player_id" integer NOT NULL,
	"shirt_number" smallint,
	"position" text,
	"source" "data_source" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "squad_memberships_season_id_team_id_player_id_pk" PRIMARY KEY("season_id","team_id","player_id")
);
--> statement-breakpoint
CREATE TABLE "team_seasons" (
	"season_id" integer NOT NULL,
	"team_id" integer NOT NULL,
	CONSTRAINT "team_seasons_season_id_team_id_pk" PRIMARY KEY("season_id","team_id")
);
--> statement-breakpoint
CREATE TABLE "team_source_ids" (
	"source" "data_source" NOT NULL,
	"external_id" text NOT NULL,
	"team_id" integer NOT NULL,
	CONSTRAINT "team_source_ids_source_external_id_pk" PRIMARY KEY("source","external_id")
);
--> statement-breakpoint
CREATE TABLE "teams" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "teams_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"short_name" text,
	"tla" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "teams_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "appearances" (
	"match_id" integer NOT NULL,
	"player_id" integer NOT NULL,
	"team_id" integer NOT NULL,
	"started" boolean NOT NULL,
	"shirt_number" smallint,
	"position" text,
	"minutes_played" smallint,
	"sub_on_minute" smallint,
	"sub_off_minute" smallint,
	"source" "data_source" NOT NULL,
	CONSTRAINT "appearances_match_id_player_id_pk" PRIMARY KEY("match_id","player_id")
);
--> statement-breakpoint
CREATE TABLE "match_events" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "match_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"match_id" integer NOT NULL,
	"type" "match_event_type" NOT NULL,
	"team_id" integer NOT NULL,
	"player_id" integer,
	"player_name_raw" text,
	"assist_player_id" integer,
	"minute" smallint,
	"added_time" smallint,
	"source" "data_source" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "player_known" CHECK ("match_events"."player_id" IS NOT NULL OR "match_events"."player_name_raw" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "match_source_ids" (
	"source" "data_source" NOT NULL,
	"external_id" text NOT NULL,
	"match_id" integer NOT NULL,
	CONSTRAINT "match_source_ids_source_external_id_pk" PRIMARY KEY("source","external_id")
);
--> statement-breakpoint
CREATE TABLE "matches" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "matches_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"season_id" integer NOT NULL,
	"matchday" smallint,
	"match_date" date NOT NULL,
	"kickoff_at" timestamp with time zone,
	"home_team_id" integer NOT NULL,
	"away_team_id" integer NOT NULL,
	"status" "match_status" DEFAULT 'scheduled' NOT NULL,
	"home_score" smallint,
	"away_score" smallint,
	"home_half_time_score" smallint,
	"away_half_time_score" smallint,
	"venue" text,
	"attendance" integer,
	"referee" text,
	"frozen_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "different_teams" CHECK ("matches"."home_team_id" <> "matches"."away_team_id"),
	CONSTRAINT "finished_has_score" CHECK ("matches"."status" <> 'finished' OR ("matches"."home_score" IS NOT NULL AND "matches"."away_score" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "player_team_season_stats" (
	"season_id" integer NOT NULL,
	"team_id" integer NOT NULL,
	"player_id" integer NOT NULL,
	"appearances" smallint,
	"starts" smallint,
	"sub_appearances" smallint,
	"minutes_played" integer,
	"goals" smallint,
	"penalty_goals" smallint,
	"assists" smallint,
	"yellow_cards" smallint,
	"red_cards" smallint,
	"source" "data_source" NOT NULL,
	"computed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "player_team_season_stats_season_id_team_id_player_id_pk" PRIMARY KEY("season_id","team_id","player_id")
);
--> statement-breakpoint
CREATE TABLE "season_coverage" (
	"season_id" integer PRIMARY KEY NOT NULL,
	"results" "coverage_level" DEFAULT 'none' NOT NULL,
	"scorers" "coverage_level" DEFAULT 'none' NOT NULL,
	"scorer_minutes" "coverage_level" DEFAULT 'none' NOT NULL,
	"assists" "coverage_level" DEFAULT 'none' NOT NULL,
	"lineups" "coverage_level" DEFAULT 'none' NOT NULL,
	"player_stats" "coverage_level" DEFAULT 'none' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "team_season_stats" (
	"season_id" integer NOT NULL,
	"team_id" integer NOT NULL,
	"position" smallint,
	"played" smallint DEFAULT 0 NOT NULL,
	"won" smallint DEFAULT 0 NOT NULL,
	"drawn" smallint DEFAULT 0 NOT NULL,
	"lost" smallint DEFAULT 0 NOT NULL,
	"goals_for" smallint DEFAULT 0 NOT NULL,
	"goals_against" smallint DEFAULT 0 NOT NULL,
	"home_won" smallint DEFAULT 0 NOT NULL,
	"home_drawn" smallint DEFAULT 0 NOT NULL,
	"home_lost" smallint DEFAULT 0 NOT NULL,
	"away_won" smallint DEFAULT 0 NOT NULL,
	"away_drawn" smallint DEFAULT 0 NOT NULL,
	"away_lost" smallint DEFAULT 0 NOT NULL,
	"points_adjustment" smallint DEFAULT 0 NOT NULL,
	"points" smallint DEFAULT 0 NOT NULL,
	"computed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "team_season_stats_season_id_team_id_pk" PRIMARY KEY("season_id","team_id")
);
--> statement-breakpoint
CREATE TABLE "ingest_runs" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "ingest_runs_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"job" text NOT NULL,
	"status" "ingest_status" DEFAULT 'running' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"requests_made" integer DEFAULT 0 NOT NULL,
	"cache_hits" integer DEFAULT 0 NOT NULL,
	"rows_written" integer DEFAULT 0 NOT NULL,
	"error" text,
	"details" jsonb
);
--> statement-breakpoint
CREATE TABLE "raw_payloads" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "raw_payloads_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"source" "data_source" NOT NULL,
	"request_key" text NOT NULL,
	"url" text NOT NULL,
	"http_status" smallint NOT NULL,
	"content_type" text,
	"etag" text,
	"last_modified" text,
	"content_hash" text NOT NULL,
	"body" text NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ingest_run_id" integer
);
--> statement-breakpoint
CREATE TABLE "user_follows" (
	"user_id" text NOT NULL,
	"competition_id" integer NOT NULL,
	"team_id" integer NOT NULL,
	"start_season_id" integer NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_follows_user_id_competition_id_team_id_pk" PRIMARY KEY("user_id","competition_id","team_id")
);
--> statement-breakpoint
ALTER TABLE "player_source_ids" ADD CONSTRAINT "player_source_ids_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "points_adjustments" ADD CONSTRAINT "points_adjustments_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "points_adjustments" ADD CONSTRAINT "points_adjustments_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seasons" ADD CONSTRAINT "seasons_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "squad_memberships" ADD CONSTRAINT "squad_memberships_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "squad_memberships" ADD CONSTRAINT "squad_memberships_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "squad_memberships" ADD CONSTRAINT "squad_memberships_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_seasons" ADD CONSTRAINT "team_seasons_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_seasons" ADD CONSTRAINT "team_seasons_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_source_ids" ADD CONSTRAINT "team_source_ids_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appearances" ADD CONSTRAINT "appearances_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appearances" ADD CONSTRAINT "appearances_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appearances" ADD CONSTRAINT "appearances_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_events" ADD CONSTRAINT "match_events_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_events" ADD CONSTRAINT "match_events_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_events" ADD CONSTRAINT "match_events_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_events" ADD CONSTRAINT "match_events_assist_player_id_players_id_fk" FOREIGN KEY ("assist_player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_source_ids" ADD CONSTRAINT "match_source_ids_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_home_team_id_teams_id_fk" FOREIGN KEY ("home_team_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_away_team_id_teams_id_fk" FOREIGN KEY ("away_team_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_team_season_stats" ADD CONSTRAINT "player_team_season_stats_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_team_season_stats" ADD CONSTRAINT "player_team_season_stats_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_team_season_stats" ADD CONSTRAINT "player_team_season_stats_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "season_coverage" ADD CONSTRAINT "season_coverage_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_season_stats" ADD CONSTRAINT "team_season_stats_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_season_stats" ADD CONSTRAINT "team_season_stats_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "raw_payloads" ADD CONSTRAINT "raw_payloads_ingest_run_id_ingest_runs_id_fk" FOREIGN KEY ("ingest_run_id") REFERENCES "public"."ingest_runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_follows" ADD CONSTRAINT "user_follows_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_follows" ADD CONSTRAINT "user_follows_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_follows" ADD CONSTRAINT "user_follows_start_season_id_seasons_id_fk" FOREIGN KEY ("start_season_id") REFERENCES "public"."seasons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "player_source_ids_player_id_index" ON "player_source_ids" USING btree ("player_id");--> statement-breakpoint
CREATE INDEX "points_adjustments_season_id_team_id_index" ON "points_adjustments" USING btree ("season_id","team_id");--> statement-breakpoint
CREATE UNIQUE INDEX "seasons_competition_id_start_year_index" ON "seasons" USING btree ("competition_id","start_year");--> statement-breakpoint
CREATE INDEX "squad_memberships_player_id_index" ON "squad_memberships" USING btree ("player_id");--> statement-breakpoint
CREATE INDEX "team_seasons_team_id_index" ON "team_seasons" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "team_source_ids_team_id_index" ON "team_source_ids" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "appearances_player_id_index" ON "appearances" USING btree ("player_id");--> statement-breakpoint
CREATE INDEX "appearances_team_id_index" ON "appearances" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "match_events_match_id_index" ON "match_events" USING btree ("match_id");--> statement-breakpoint
CREATE INDEX "match_events_player_id_index" ON "match_events" USING btree ("player_id");--> statement-breakpoint
CREATE INDEX "match_events_team_id_type_index" ON "match_events" USING btree ("team_id","type");--> statement-breakpoint
CREATE INDEX "match_source_ids_match_id_index" ON "match_source_ids" USING btree ("match_id");--> statement-breakpoint
CREATE UNIQUE INDEX "matches_season_id_home_team_id_away_team_id_index" ON "matches" USING btree ("season_id","home_team_id","away_team_id");--> statement-breakpoint
CREATE INDEX "matches_home_team_id_match_date_index" ON "matches" USING btree ("home_team_id","match_date");--> statement-breakpoint
CREATE INDEX "matches_away_team_id_match_date_index" ON "matches" USING btree ("away_team_id","match_date");--> statement-breakpoint
CREATE INDEX "matches_match_date_index" ON "matches" USING btree ("match_date");--> statement-breakpoint
CREATE INDEX "player_team_season_stats_player_id_index" ON "player_team_season_stats" USING btree ("player_id");--> statement-breakpoint
CREATE INDEX "player_team_season_stats_team_id_season_id_index" ON "player_team_season_stats" USING btree ("team_id","season_id");--> statement-breakpoint
CREATE INDEX "team_season_stats_team_id_index" ON "team_season_stats" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "ingest_runs_job_started_at_index" ON "ingest_runs" USING btree ("job","started_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "raw_payloads_source_request_key_content_hash_index" ON "raw_payloads" USING btree ("source","request_key","content_hash");--> statement-breakpoint
CREATE INDEX "raw_payloads_source_request_key_fetched_at_index" ON "raw_payloads" USING btree ("source","request_key","fetched_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "user_follows_one_primary" ON "user_follows" USING btree ("user_id") WHERE "user_follows"."is_primary";--> statement-breakpoint
CREATE INDEX "user_follows_team_id_index" ON "user_follows" USING btree ("team_id");