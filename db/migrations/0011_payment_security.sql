ALTER TABLE "order" ADD COLUMN IF NOT EXISTS "stripe_payment_intent_id" text;
--> statement-breakpoint
ALTER TABLE "order" ADD COLUMN IF NOT EXISTS "payload_hash" text;
--> statement-breakpoint
ALTER TABLE "order" ADD COLUMN IF NOT EXISTS "async_payment_pending" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "order_stripe_pi_idx" ON "order" USING btree ("stripe_payment_intent_id");
--> statement-breakpoint
ALTER TABLE "settings" ALTER COLUMN "cash_max_pence" SET DEFAULT 5000;
--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'item_price_positive') THEN
    ALTER TABLE "item" ADD CONSTRAINT "item_price_positive" CHECK ("price" >= 1);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'option_price_non_negative') THEN
    ALTER TABLE "option" ADD CONSTRAINT "option_price_non_negative" CHECK ("price_change" >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'offer_usage_bounds') THEN
    ALTER TABLE "offer" ADD CONSTRAINT "offer_usage_bounds" CHECK ("used_count" >= 0 AND ("usage_limit" IS NULL OR "used_count" <= "usage_limit"));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'order_money_bounds') THEN
    ALTER TABLE "order" ADD CONSTRAINT "order_money_bounds" CHECK ("subtotal" >= 0 AND "delivery_fee" >= 0 AND "discount" >= 0 AND "total" >= 0 AND "total" = "subtotal" + "delivery_fee" - "discount");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'order_item_bounds') THEN
    ALTER TABLE "order_item" ADD CONSTRAINT "order_item_bounds" CHECK ("unit_price" >= 0 AND "quantity" >= 1 AND "line_total" >= 0);
  END IF;
END $$;
