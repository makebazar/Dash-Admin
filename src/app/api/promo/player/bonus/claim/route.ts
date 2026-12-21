import { NextResponse } from "next/server";
import { query, getClient } from "@/db";
import { cookies } from "next/headers";
import {
  calculateWithdrawLimit,
  splitWithdrawLimitUsage,
} from "@/lib/promo-withdraw-limit";

export async function POST(request: Request) {
  let client;
  try {
    const { amount } = await request.json();
    const withdrawAmount = parseFloat(amount);

    if (isNaN(withdrawAmount) || withdrawAmount <= 0) {
      return NextResponse.json(
        { error: "Некорректная сумма" },
        { status: 400 },
      );
    }

    const cookieStore = await cookies();
    const playerId = cookieStore.get("promo_player_id")?.value;
    const activeClubIdStr = cookieStore.get("promo_active_club_id")?.value;

    if (!playerId || !activeClubIdStr) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const activeClubId = parseInt(activeClubIdStr);

    if (isNaN(activeClubId)) {
      return NextResponse.json({ error: "Invalid Club ID" }, { status: 400 });
    }

    client = await getClient();
    await client.query("BEGIN");

    // 1. Get player balance with row lock to prevent concurrent double-withdrawals
    const balanceResult = await client.query(
      `SELECT bonus_balance, limit_group_id, COALESCE(extra_withdraw_limit, 0) as extra_withdraw_limit
       FROM promo_player_balances
       WHERE player_id = $1 AND club_id = $2
       FOR UPDATE`,
      [playerId, activeClubId],
    );

    if (balanceResult.rowCount === 0) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Balance not found" }, { status: 404 });
    }

    const { bonus_balance, limit_group_id, extra_withdraw_limit } = balanceResult.rows[0];
    const currentBalance = parseFloat(bonus_balance);
    const extraLimit = parseFloat(extra_withdraw_limit || 0);

    if (withdrawAmount > currentBalance) {
      await client.query("ROLLBACK");
      return NextResponse.json(
        { error: "Недостаточно бонусов на балансе" },
        { status: 400 },
      );
    }

    // 1b. Validate monthly withdrawal limits if enabled
    const clubResult = await client.query(
      `SELECT promo_settings FROM clubs WHERE id = $1`,
      [activeClubId],
    );
    const promoSettings = clubResult.rows[0]?.promo_settings || {};

    let extraLimitUsed = 0;

    if (promoSettings.withdraw_limit_enabled === true) {
      const topupRes = await client.query(
        `SELECT COALESCE(SUM((result_data->>'amount')::float), 0) as total
         FROM promo_history
         WHERE player_id = $1 AND club_id = $2 AND (game_type ILIKE '%topup%' OR game_type = 'pos_sale') AND created_at >= date_trunc('month', CURRENT_DATE)`,
        [playerId, activeClubId],
      );
      const topups = parseFloat(topupRes.rows[0].total);

      const barRealRes = await client.query(
        `SELECT COALESCE(SUM(total_amount), 0) as total
         FROM shift_receipts
         WHERE promo_player_id = $1 AND club_id = $2
           AND payment_type IN ('cash', 'card', 'mixed')
           AND committed_at >= date_trunc('month', CURRENT_DATE)`,
        [playerId, activeClubId],
      );
      const monthlyBarReal = parseFloat(barRealRes.rows[0].total);
      const monthlyTopups = topups + monthlyBarReal;

      const withdrawRes = await client.query(
        `SELECT COALESCE(SUM(withdraw_amount), 0) as total,
                COALESCE(SUM(COALESCE(extra_limit_used, 0)), 0) as extra_used
         FROM promo_prize_queue
         WHERE player_id = $1 AND club_id = $2 AND status != 'canceled' AND created_at >= date_trunc('month', CURRENT_DATE)`,
        [playerId, activeClubId],
      );
      const normalWithdrawn = parseFloat(withdrawRes.rows[0].total);
      const monthlyExtraWithdrawn = parseFloat(withdrawRes.rows[0].extra_used);

      const barBonusRes = await client.query(
        `SELECT COALESCE(SUM((result_data->>'bonus_cost')::float), 0) as total
         FROM promo_history
         WHERE player_id = $1 AND club_id = $2
           AND game_type = 'BAR_BONUS_PURCHASE'
           AND created_at >= date_trunc('month', CURRENT_DATE)`,
        [playerId, activeClubId],
      );
      const monthlyBarBonus = parseFloat(barBonusRes.rows[0].total);
      const monthlyWithdrawn = normalWithdrawn + monthlyBarBonus;

      const limitInfo = calculateWithdrawLimit({
        monthlyTopups,
        monthlyWithdrawn,
        monthlyExtraWithdrawn,
        extraLimit,
        settings: promoSettings,
        limitGroupId: limit_group_id,
      });

      if (withdrawAmount > limitInfo.remainingLimit) {
        await client.query("ROLLBACK");
        return NextResponse.json(
          {
            error: `Превышен лимит вывода. Ваш доступный лимит на этот месяц составляет ${limitInfo.allowedLimit.toFixed(0)} ₽ (осталось ${limitInfo.remainingLimit.toFixed(0)} ₽). Пополните баланс клуба или совершите покупку в баре, чтобы увеличить лимит.`,
          },
          { status: 400 },
        );
      }

      const split = splitWithdrawLimitUsage(
        withdrawAmount,
        limitInfo.baseRemaining,
        extraLimit,
      );
      extraLimitUsed = split.usedFromExtra;
    }

    // 2. Try automatic bonus transfer to SmartShell client account
    const playerPhoneRes = await client.query(
      `SELECT phone_number FROM promo_players WHERE id = $1 LIMIT 1`,
      [playerId],
    );
    const phoneNumber = playerPhoneRes.rows[0]?.phone_number;

    let autoClaimed = false;
    let smartshellClientUuid: string | null = null;
    let smartshellError: string | null = null;

    if (phoneNumber) {
      try {
        const { getSmartShellClientForClub } = await import("@/lib/smartshell/shift-sync");
        const ssClient = await getSmartShellClientForClub(activeClubId);
        if (ssClient) {
          const ssUser = await ssClient.findClientByPhone(phoneNumber);
          if (ssUser && ssUser.uuid) {
            smartshellClientUuid = ssUser.uuid;
            const addRes = await ssClient.addBonusToClient(ssUser.uuid, withdrawAmount);
            if (addRes.success) {
              autoClaimed = true;
            } else {
              smartshellError = addRes.error || "SmartShell rejected bonus addition";
            }
          } else {
            smartshellError = "Гость не найден в базе SmartShell по номеру телефона";
          }
        }
      } catch (ssErr: any) {
        console.error("[Auto-Withdraw SmartShell Error]:", ssErr);
        smartshellError = ssErr.message || "SmartShell connection error";
      }
    }

    // 3. Deduct balance and consumed extra_withdraw_limit from Promo
    await client.query(
      `UPDATE promo_player_balances
       SET bonus_balance = bonus_balance - $3,
           extra_withdraw_limit = GREATEST(0, COALESCE(extra_withdraw_limit, 0) - $4),
           updated_at = NOW()
       WHERE player_id = $1 AND club_id = $2`,
      [playerId, activeClubId, withdrawAmount, extraLimitUsed],
    );

    // 4. Log in promo_history
    const historyRes = await client.query(
      `INSERT INTO promo_history (player_id, club_id, game_type, result_data)
       VALUES ($1, $2, 'WITHDRAW', $3)
       RETURNING id`,
      [
        playerId,
        activeClubId,
        JSON.stringify({
          amount: withdrawAmount,
          extra_limit_used: extraLimitUsed > 0 ? extraLimitUsed : undefined,
          auto_claimed: autoClaimed,
          smartshell_client_uuid: smartshellClientUuid,
          smartshell_error: smartshellError,
          created_at: new Date().toISOString(),
        }),
      ],
    );
    const historyId = historyRes.rows[0].id;

    // 5. Add to promo_prize_queue (marked 'claimed' if auto-processed, or 'pending' if requires staff)
    await client.query(
      `INSERT INTO promo_prize_queue (history_id, player_id, club_id, prize_id, status, withdraw_amount, extra_limit_used, claimed_at)
       VALUES ($1, $2, $3, NULL, $4, $5, $6, $7)`,
      [
        historyId,
        playerId,
        activeClubId,
        autoClaimed ? "claimed" : "pending",
        withdrawAmount,
        extraLimitUsed,
        autoClaimed ? new Date().toISOString() : null,
      ],
    );

    await client.query("COMMIT");

    // 6. Notify admin/staff
    try {
      const { notifyInventoryClub } = await import("@/lib/inventory-events");
      notifyInventoryClub(String(activeClubId), {
        type: "PROMO_QUEUE_UPDATED",
        timestamp: Date.now(),
      });
    } catch (e) {
      console.error("[SSE] Failed to send promo notification:", e);
    }

    await query(`SELECT pg_notify('promo_queue_updates', $1)`, [activeClubId]);

    return NextResponse.json({
      success: true,
      autoClaimed,
      message: autoClaimed
        ? `Успешно! ${Math.floor(withdrawAmount)} бонусов зачислены на ваш аккаунт в клубе.`
        : "Запрос отправлен администратору на стойку.",
    });
  } catch (error) {
    if (client) await client.query("ROLLBACK");
    console.error("Claim Bonus Error:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 },
    );
  } finally {
    if (client) client.release();
  }
}
