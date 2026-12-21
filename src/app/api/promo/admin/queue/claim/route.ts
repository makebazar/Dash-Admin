import { NextResponse } from "next/server";
import { query, getClient } from "@/db";
import { cookies } from "next/headers";

export async function POST(request: Request) {
  let client;
  try {
    const { id, itemId, action, customAmount } = await request.json();
    const targetId = id || itemId;
    const userId = (await cookies()).get("session_user_id")?.value;

    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!targetId) {
      return NextResponse.json({ error: "Missing queue item id" }, { status: 400 });
    }

    client = await getClient();
    await client.query("BEGIN");

    // 1. Fetch details of the queue item first with row lock
    const itemRes = await client.query(
      `SELECT player_id, club_id, withdraw_amount, COALESCE(extra_limit_used, 0) as extra_limit_used,
              status, loyalty_type, reward_type, reward_value,
              prize_type, bar_product_id, deduct_inventory, inventory_item_id
       FROM promo_prize_queue WHERE id = $1 FOR UPDATE`,
      [targetId]
    );

    if (itemRes.rows.length === 0) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Item not found" }, { status: 404 });
    }

    const item = itemRes.rows[0];

    // Check admin access to the club
    try {
      const { requireClubApiAccess } = await import("@/lib/club-api-access");
      await requireClubApiAccess(String(item.club_id));
    } catch (e: any) {
      await client.query("ROLLBACK");
      return NextResponse.json(
        { error: e.message || "Forbidden" },
        { status: e.status || 403 }
      );
    }

    if (item.status !== "pending") {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Item is not in pending status" }, { status: 400 });
    }

    const status = action === "cancel" ? "canceled" : "claimed";

    let finalWithdrawAmount = parseFloat(item.withdraw_amount || "0");
    const originalExtraLimitUsed = parseFloat(item.extra_limit_used || "0");
    let finalExtraLimitUsed = action === "cancel" ? 0 : originalExtraLimitUsed;
    let refundDiff = 0;
    let extraRefundDiff = 0;

    if (action === "claim" && customAmount !== undefined && customAmount !== null) {
      const amountToClaim = parseFloat(String(customAmount));
      if (isNaN(amountToClaim) || amountToClaim < 0) {
        await client.query("ROLLBACK");
        return NextResponse.json({ error: "Некорректная измененная сумма" }, { status: 400 });
      }
      if (amountToClaim > finalWithdrawAmount) {
        await client.query("ROLLBACK");
        return NextResponse.json({ error: "Измененная сумма превышает запрошенную" }, { status: 400 });
      }
      refundDiff = finalWithdrawAmount - amountToClaim;
      finalWithdrawAmount = amountToClaim;
      // Refund extra_withdraw_limit first on partial payout
      extraRefundDiff = Math.min(refundDiff, originalExtraLimitUsed);
      finalExtraLimitUsed = Math.max(0, Math.round((originalExtraLimitUsed - extraRefundDiff) * 100) / 100);
    }

    // 2. Update queue entry
    await client.query(
      `UPDATE promo_prize_queue
       SET status = $1, withdraw_amount = $2, extra_limit_used = $3, claimed_at = NOW(), claimed_by_admin_id = $4
       WHERE id = $5`,
      [status, finalWithdrawAmount, finalExtraLimitUsed, userId, targetId]
    );

    if (refundDiff > 0) {
      // Refund the remaining difference to player's balance and extra_withdraw_limit
      await client.query(
        `UPDATE promo_player_balances 
         SET bonus_balance = COALESCE(bonus_balance, 0) + $1,
             extra_withdraw_limit = COALESCE(extra_withdraw_limit, 0) + $2,
             updated_at = NOW()
         WHERE player_id = $3 AND club_id = $4`,
        [refundDiff, extraRefundDiff, item.player_id, item.club_id]
      );

      // Log refund
      await client.query(
        `INSERT INTO promo_history (player_id, club_id, game_type, result_data)
         VALUES ($1, $2, 'WITHDRAW_REFUND', $3)`,
        [
          item.player_id,
          item.club_id,
          JSON.stringify({
            amount: refundDiff,
            extra_limit_refunded: extraRefundDiff > 0 ? extraRefundDiff : undefined,
            original_queue_id: targetId,
            note: `Частичный вывод: запрошено ${item.withdraw_amount} ₽, выдано ${finalWithdrawAmount} ₽`
          })
        ]
      );
    }

    // Update linked inventory item status if exists
    if (item.inventory_item_id) {
      if (action === "claim") {
        await client.query(
          `UPDATE promo_player_inventory
           SET status = 'claimed', claimed_at = NOW()
           WHERE id = $1`,
          [item.inventory_item_id]
        );
      } else if (action === "cancel") {
        await client.query(
          `UPDATE promo_player_inventory
           SET status = 'acquired', activated_at = NULL
           WHERE id = $1`,
          [item.inventory_item_id]
        );
      }
    }

    // 3. If claimed and it is a loyalty reward, deduct counters and apply rewards
    if (action === "claim" && item.loyalty_type) {
      // Fetch club settings to get targets
      const clubRes = await client.query(
        `SELECT promo_settings FROM clubs WHERE id = $1`,
        [item.club_id]
      );
      const settings = clubRes.rows[0]?.promo_settings || {};

      let target = 0;
      if (item.loyalty_type === "packages") {
        target = parseInt(settings.packages_accumulation_target || "5");
        await client.query(
          `UPDATE promo_package_progress 
           SET current_count = GREATEST(0, current_count - $1),
               accumulated_packages = GREATEST(0, COALESCE(accumulated_packages, 0) - $1),
               updated_at = NOW()
           WHERE player_id = $2 AND club_id = $3 AND (program_id = 'legacy_packages' OR program_id = 'legacy')`,
          [target, item.player_id, item.club_id]
        );
      } else if (item.loyalty_type === "visits") {
        target = parseInt(settings.packages_visits_target || "10");
        await client.query(
          `UPDATE promo_package_progress 
           SET current_count = GREATEST(0, current_count - $1),
               accumulated_visits = GREATEST(0, COALESCE(accumulated_visits, 0) - $1),
               updated_at = NOW()
           WHERE player_id = $2 AND club_id = $3 AND (program_id = 'legacy_visits' OR program_id = 'legacy')`,
          [target, item.player_id, item.club_id]
        );
      } else if (item.loyalty_type === "streak") {
        await client.query(
          `UPDATE promo_package_progress 
           SET current_count = 0,
               current_streak = 0,
               updated_at = NOW()
           WHERE player_id = $1 AND club_id = $2 AND (program_id = 'legacy_streak' OR program_id = 'legacy')`,
          [item.player_id, item.club_id]
        );
      } else {
        // Dynamic program_id: check if program exists in club settings
        const matchedProg = settings.loyalty_programs?.find((p: any) => p.id === item.loyalty_type);
        if (matchedProg) {
          const progTarget = matchedProg.target || 1;
          if (matchedProg.type === "visit_streak") {
            await client.query(
              `UPDATE promo_package_progress 
               SET current_count = 0, updated_at = NOW()
               WHERE player_id = $1 AND club_id = $2 AND program_id = $3`,
              [item.player_id, item.club_id, item.loyalty_type]
            );
          } else {
            await client.query(
              `UPDATE promo_package_progress 
               SET current_count = GREATEST(0, current_count - $1), updated_at = NOW()
               WHERE player_id = $2 AND club_id = $3 AND program_id = $4`,
              [progTarget, item.player_id, item.club_id, item.loyalty_type]
            );
          }
        }
      }

      // Credit digital rewards
      if (item.reward_type === "bonus_balance" && parseFloat(item.reward_value) > 0) {
        await client.query(
          `UPDATE promo_player_balances 
           SET bonus_balance = bonus_balance + $1, updated_at = NOW()
           WHERE player_id = $2 AND club_id = $3`,
          [parseFloat(item.reward_value), item.player_id, item.club_id]
        );
      } else if (item.reward_type === "ticket" && parseInt(item.reward_value) > 0) {
        await client.query(
          `INSERT INTO promo_tickets (player_id, club_id, status, source, expires_at, history_id)
           SELECT $1::uuid, $2::int, 'available', 'loyalty_reward', NULL, $3::uuid
           FROM generate_series(1, $4)`,
          [item.player_id, item.club_id, targetId, Math.floor(parseFloat(item.reward_value))]
        );
      } else if (item.reward_type === "xp") {
        // XP system removed
      }
    }

    // 3b. If claimed and it is a bar item — deduct inventory
    if (action === "claim" && item.prize_type === "bar_item" && item.deduct_inventory && item.bar_product_id) {
      const qtyToDeduct = Math.max(1, Math.floor(parseFloat(item.reward_value || "1")));
      await client.query(
        `UPDATE products
         SET quantity = GREATEST(0, COALESCE(quantity, 0) - $2), updated_at = NOW()
         WHERE id = $1`,
        [item.bar_product_id, qtyToDeduct]
      );
    }

    // 3c. If claimed and it is a withdrawal — credit to SmartShell bonus account
    if (action === "claim" && finalWithdrawAmount > 0) {
      try {
        const playerPhoneRes = await client.query(
          `SELECT phone_number FROM promo_players WHERE id = $1 LIMIT 1`,
          [item.player_id]
        );
        const phone = playerPhoneRes.rows[0]?.phone_number;
        if (phone) {
          const { getSmartShellClientForClub } = await import("@/lib/smartshell/shift-sync");
          const ssClient = await getSmartShellClientForClub(item.club_id);
          if (ssClient) {
            const ssUser = await ssClient.findClientByPhone(phone);
            if (ssUser && ssUser.uuid) {
              await ssClient.addBonusToClient(ssUser.uuid, finalWithdrawAmount);
            }
          }
        }
      } catch (err) {
        console.warn("[Admin Queue Claim] SmartShell bonus sync warning:", err);
      }
    }

    // 4. If canceled and it is a withdrawal, refund player balance and consumed extra_withdraw_limit
    if (action === "cancel" && item.withdraw_amount && parseFloat(item.withdraw_amount) > 0) {
      const refundAmount = parseFloat(item.withdraw_amount);
      await client.query(
        `UPDATE promo_player_balances
         SET bonus_balance = COALESCE(bonus_balance, 0) + $1,
             extra_withdraw_limit = COALESCE(extra_withdraw_limit, 0) + $2,
             updated_at = NOW()
         WHERE player_id = $3 AND club_id = $4`,
        [refundAmount, originalExtraLimitUsed, item.player_id, item.club_id]
      );

      // Log a refund event in promo_history
      await client.query(
        `INSERT INTO promo_history (player_id, club_id, game_type, result_data)
         VALUES ($1, $2, 'WITHDRAW_REFUND', $3)`,
        [
          item.player_id,
          item.club_id,
          JSON.stringify({
            amount: refundAmount,
            extra_limit_refunded: originalExtraLimitUsed > 0 ? originalExtraLimitUsed : undefined,
            original_queue_id: targetId,
          }),
        ]
      );
    }

    await client.query("COMMIT");

    const clubId = item.club_id;
    await query(`SELECT pg_notify('promo_queue_updates', $1)`, [clubId]);

    // Notify via SSE for instant UI updates in cashier app
    try {
      const { notifyInventoryClub } = await import("@/lib/inventory-events");
      notifyInventoryClub(String(clubId), {
        type: "PROMO_QUEUE_UPDATED",
        timestamp: Date.now(),
      });
    } catch (e) {
      console.error("[SSE] Failed to send promo notification:", e);
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    if (client) await client.query("ROLLBACK");
    console.error("Claim Prize Error:", error);
    return NextResponse.json({ error: "Internal Error" }, { status: 500 });
  } finally {
    if (client) client.release();
  }
}
