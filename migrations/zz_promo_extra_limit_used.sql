-- Track how much of extra_withdraw_limit was consumed by each withdrawal request
-- so extra_withdraw_limit is deducted on withdraw (not reused infinitely every month)
-- and can be accurately refunded on cancel / partial payout.
ALTER TABLE promo_prize_queue
  ADD COLUMN IF NOT EXISTS extra_limit_used NUMERIC(12, 2) NOT NULL DEFAULT 0;

-- Clean up corrupted string 'NaN' values previously written by parseInt(limitGroupId)
UPDATE promo_player_balances
SET limit_group_id = NULL
WHERE limit_group_id = 'NaN' OR TRIM(limit_group_id) = '';
