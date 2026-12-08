-- Spot book-mid prices can need more than 8 decimals (e.g. PEPE mid
-- 0.000003605). Store signal/position prices with 12 decimals so a
-- mid-tick entry is not rounded into an artificial PnL jump.
ALTER TABLE "signal_versions" ALTER COLUMN "entry" TYPE numeric(30, 12);
ALTER TABLE "signal_versions" ALTER COLUMN "stop_loss" TYPE numeric(30, 12);
ALTER TABLE "virtual_positions" ALTER COLUMN "entry_price" TYPE numeric(30, 12);
ALTER TABLE "virtual_positions" ALTER COLUMN "stop_loss" TYPE numeric(30, 12);
ALTER TABLE "virtual_positions" ALTER COLUMN "close_price" TYPE numeric(30, 12);
