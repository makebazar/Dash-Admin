-- Баланс счёта должен пересчитываться и при редактировании проведённой транзакции
-- (сумма / тип / счёт). Логика: откатить OLD (если completed), применить NEW (если completed).
CREATE OR REPLACE FUNCTION update_account_balance()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP IN ('UPDATE', 'DELETE') AND OLD.status = 'completed' AND OLD.account_id IS NOT NULL THEN
        UPDATE finance_accounts
        SET current_balance = current_balance - CASE
                WHEN OLD.type = 'income' THEN OLD.amount
                WHEN OLD.type = 'expense' THEN -OLD.amount
                ELSE 0 END,
            updated_at = NOW()
        WHERE id = OLD.account_id;
    END IF;

    IF TG_OP IN ('INSERT', 'UPDATE') AND NEW.status = 'completed' AND NEW.account_id IS NOT NULL THEN
        UPDATE finance_accounts
        SET current_balance = current_balance + CASE
                WHEN NEW.type = 'income' THEN NEW.amount
                WHEN NEW.type = 'expense' THEN -NEW.amount
                ELSE 0 END,
            updated_at = NOW()
        WHERE id = NEW.account_id;
    END IF;

    RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;
