ALTER TABLE "drafts" ADD COLUMN "min_prices" jsonb NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "drafts_one_active_per_player" ON "drafts" USING btree ("player_id") WHERE status = 'active';