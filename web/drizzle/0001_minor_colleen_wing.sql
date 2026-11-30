CREATE TABLE "games" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"opponent" jsonb NOT NULL,
	"human" jsonb NOT NULL,
	"seed" text NOT NULL,
	"engine_version" integer NOT NULL,
	"decisions" jsonb NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"result" jsonb,
	"prompt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"player_id" uuid NOT NULL,
	"team_id" uuid NOT NULL,
	"mode" text NOT NULL,
	"seed" integer NOT NULL,
	"schedule" jsonb NOT NULL,
	"wins" integer DEFAULT 0 NOT NULL,
	"point_diff" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"week" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "games_run_number" ON "games" USING btree ("run_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "runs_one_active_per_player" ON "runs" USING btree ("player_id") WHERE status = 'active';--> statement-breakpoint
CREATE INDEX "runs_leaderboard_idx" ON "runs" USING btree ("mode","week");--> statement-breakpoint
CREATE INDEX "runs_team_idx" ON "runs" USING btree ("team_id");