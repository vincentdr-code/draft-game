CREATE TABLE "card_stats" (
	"card_id" text NOT NULL,
	"week" text NOT NULL,
	"offers" integer DEFAULT 0 NOT NULL,
	"picks" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "card_stats_card_id_week_pk" PRIMARY KEY("card_id","week")
);
--> statement-breakpoint
CREATE TABLE "cards" (
	"id" text PRIMARY KEY NOT NULL,
	"slot" text NOT NULL,
	"name" text NOT NULL,
	"full_name" text NOT NULL,
	"season" integer NOT NULL,
	"team" text NOT NULL,
	"city_label" text NOT NULL,
	"rating" integer NOT NULL,
	"tier" text NOT NULL,
	"base_price" integer NOT NULL,
	"stat_line" text NOT NULL,
	"colors" jsonb NOT NULL,
	"draftable" boolean NOT NULL,
	"scheme" text
);
--> statement-breakpoint
CREATE TABLE "champions" (
	"id" text PRIMARY KEY NOT NULL,
	"season" integer NOT NULL,
	"team" text NOT NULL,
	"city_label" text NOT NULL,
	"name" text NOT NULL,
	"title" text NOT NULL,
	"cards" jsonb NOT NULL,
	"team_rating" real NOT NULL
);
--> statement-breakpoint
CREATE TABLE "drafts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"player_id" uuid NOT NULL,
	"week" text NOT NULL,
	"seed" integer NOT NULL,
	"slot_order" jsonb NOT NULL,
	"round" integer DEFAULT 0 NOT NULL,
	"cap_left" integer NOT NULL,
	"budget" integer NOT NULL,
	"min_prices" jsonb NOT NULL,
	"reroll_used" boolean DEFAULT false NOT NULL,
	"options" jsonb NOT NULL,
	"picks" jsonb NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "market_prices" (
	"card_id" text NOT NULL,
	"week" text NOT NULL,
	"price" integer NOT NULL,
	CONSTRAINT "market_prices_card_id_week_pk" PRIMARY KEY("card_id","week")
);
--> statement-breakpoint
CREATE TABLE "players" (
	"id" uuid PRIMARY KEY NOT NULL,
	"display_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "teams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"player_id" uuid NOT NULL,
	"draft_id" uuid NOT NULL,
	"cards" jsonb NOT NULL,
	"prices" jsonb NOT NULL,
	"team_rating" real NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "teams_draft_id_unique" UNIQUE("draft_id")
);
--> statement-breakpoint
ALTER TABLE "card_stats" ADD CONSTRAINT "card_stats_card_id_cards_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."cards"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drafts" ADD CONSTRAINT "drafts_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_prices" ADD CONSTRAINT "market_prices_card_id_cards_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."cards"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teams" ADD CONSTRAINT "teams_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teams" ADD CONSTRAINT "teams_draft_id_drafts_id_fk" FOREIGN KEY ("draft_id") REFERENCES "public"."drafts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cards_pool_idx" ON "cards" USING btree ("slot","draftable","tier");--> statement-breakpoint
CREATE INDEX "drafts_player_status_idx" ON "drafts" USING btree ("player_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "drafts_one_active_per_player" ON "drafts" USING btree ("player_id") WHERE status = 'active';