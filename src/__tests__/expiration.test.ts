import { describe, it, expect, vi, beforeEach } from "vitest";

const mockClient = {
  query: vi.fn(),
  release: vi.fn(),
};

vi.mock("@/db", () => ({
  query: vi.fn(),
  getClient: vi.fn(async () => mockClient),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/app/clubs/[clubId]/inventory/actions/auth", () => ({
  assertUserCanAccessClub: vi.fn(async () => undefined),
}));

vi.mock("@/app/clubs/[clubId]/inventory/actions/replenishment", () => ({
  checkReplenishmentNeeds: vi.fn(async () => undefined),
}));

vi.mock("@/app/clubs/[clubId]/inventory/actions/stock", () => ({
  applyWarehouseStockDelta: vi.fn(async () => ({ previousStock: 2, newStock: 0 })),
  getLockedWarehouseStock: vi.fn(async () => 2),
  logStockMovement: vi.fn(async () => undefined),
}));

import {
  getExpiringProducts,
  deductProductBatches,
  transferProductBatches,
  writeOffExpiredBatches,
} from "@/app/clubs/[clubId]/inventory/actions/expiration";
import { applyWarehouseStockDelta } from "@/app/clubs/[clubId]/inventory/actions/stock";

describe("expiration control", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("classifies days < 0 as EXPIRED, days === 0 as EXPIRING_SOON, caps qty at warehouse stock, and passes club timezone", async () => {
    mockClient.query
      .mockResolvedValueOnce({
        rows: [{ inventory_settings: {}, timezone: "Asia/Yekaterinburg" }],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            batch_id: 1,
            product_id: 10,
            product_name: "Expired Milk",
            product_barcode: null,
            cost_price: 100,
            selling_price: 150,
            warehouse_id: 1,
            warehouse_name: "Витрина",
            quantity: 5,
            current_warehouse_stock: 2,
            expiration_date: "2026-12-28",
            days_until_expiration: -1,
          },
          {
            batch_id: 2,
            product_id: 11,
            product_name: "Today Yogurt",
            product_barcode: null,
            cost_price: 50,
            selling_price: 90,
            warehouse_id: 1,
            warehouse_name: "Витрина",
            quantity: 3,
            current_warehouse_stock: 3,
            expiration_date: "2026-12-29",
            days_until_expiration: 0,
          },
          {
            batch_id: 3,
            product_id: 12,
            product_name: "Fresh Cola",
            product_barcode: null,
            cost_price: 40,
            selling_price: 100,
            warehouse_id: 1,
            warehouse_name: "Витрина",
            quantity: 10,
            current_warehouse_stock: 10,
            expiration_date: "2027-01-10",
            days_until_expiration: 12,
          },
        ],
      });

    const summary = await getExpiringProducts("club-1", 3);

    expect(mockClient.query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("p.track_expiration = true"),
      ["club-1", "Asia/Yekaterinburg"],
    );
    expect(summary.expired_count).toBe(1);
    expect(summary.expired_items_qty).toBe(2); // capped at current_warehouse_stock
    expect(summary.expired_total_cost).toBe(200);
    expect(summary.expiring_soon_count).toBe(1);
    expect(summary.expiring_soon_items_qty).toBe(3);
    expect(summary.items[0].status).toBe("EXPIRED");
    expect(summary.items[1].status).toBe("EXPIRING_SOON");
    expect(summary.items[2].status).toBe("FRESH");
  });

  it("deductProductBatches deducts oldest batches FIFO even without clubId", async () => {
    const client = {
      query: vi
        .fn()
        .mockResolvedValueOnce({
          rows: [
            { id: 101, quantity: 2 },
            { id: 102, quantity: 5 },
          ],
        })
        .mockResolvedValue({ rows: [] }),
    };

    await deductProductBatches(client, null, 10, 1, 4);

    expect(client.query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("UPDATE warehouse_product_batches SET quantity = quantity - $1"),
      [2, 101],
    );
    expect(client.query).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining("UPDATE warehouse_product_batches SET quantity = quantity - $1"),
      [2, 102],
    );
  });

  it("transferProductBatches moves batches FIFO and merges matching expiration_date on target", async () => {
    const client = {
      query: vi
        .fn()
        .mockResolvedValueOnce({
          rows: [
            { id: 201, quantity: 2, supply_id: 7, expiration_date: "2026-12-30" },
            { id: 202, quantity: 5, supply_id: 8, expiration_date: "2027-01-05" },
          ],
        })
        // decrement batch 201
        .mockResolvedValueOnce({ rows: [] })
        // existing target batch for 2026-12-30 -> found (id 301)
        .mockResolvedValueOnce({ rows: [{ id: 301 }] })
        // merge into 301
        .mockResolvedValueOnce({ rows: [] })
        // decrement batch 202
        .mockResolvedValueOnce({ rows: [] })
        // existing target batch for 2027-01-05 -> not found
        .mockResolvedValueOnce({ rows: [] })
        // insert new target batch
        .mockResolvedValueOnce({ rows: [] }),
    };

    await transferProductBatches(client, "club-1", 10, 1, 2, 4);

    expect(client.query).toHaveBeenNthCalledWith(
      4,
      expect.stringContaining("SET quantity = quantity + $1"),
      [2, 301],
    );
    expect(client.query).toHaveBeenNthCalledWith(
      7,
      expect.stringContaining("INSERT INTO warehouse_product_batches"),
      ["club-1", 10, 2, 8, 2, "2027-01-05"],
    );
  });

  it("writeOffExpiredBatches caps stock deduction at current warehouse stock and skips recursive batch deduction", async () => {
    mockClient.query
      .mockResolvedValueOnce({ rows: [] }) // BEGIN
      .mockResolvedValueOnce({
        rows: [
          {
            id: 501,
            product_id: 10,
            warehouse_id: 1,
            quantity: 5, // batch says 5, locked stock mock returns 2
            name: "Milk",
            barcode: null,
            cost_price: 80,
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [{ inventory_settings: {} }] })
      .mockResolvedValue({ rows: [] });

    await writeOffExpiredBatches("club-1", "user-1", [501]);

    expect(applyWarehouseStockDelta).toHaveBeenCalledWith(
      mockClient,
      1,
      10,
      -2,
      { skipBatchDeduction: true },
    );
  });

  it("reconciles stale oldest expired batches via FIFO when newer fresh stock equals actual warehouse stock", async () => {
    mockClient.query
      .mockResolvedValueOnce({
        rows: [{ inventory_settings: {}, timezone: "Europe/Moscow" }],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            batch_id: 101,
            product_id: 20,
            product_name: "Energy Drink",
            product_barcode: null,
            cost_price: 90,
            selling_price: 180,
            warehouse_id: 1,
            warehouse_name: "Витрина",
            quantity: 5, // stale old expired batch not deducted earlier
            current_warehouse_stock: 3, // actual stock is only the 3 fresh cans below
            expiration_date: "2026-12-20",
            days_until_expiration: -10,
          },
          {
            batch_id: 102,
            product_id: 20,
            product_name: "Energy Drink",
            product_barcode: null,
            cost_price: 90,
            selling_price: 180,
            warehouse_id: 1,
            warehouse_name: "Витрина",
            quantity: 3, // fresh delivery
            current_warehouse_stock: 3,
            expiration_date: "2027-02-01",
            days_until_expiration: 33,
          },
        ],
      });

    const summary = await getExpiringProducts("club-1", 3);

    expect(summary.expired_count).toBe(0);
    expect(summary.expired_items_qty).toBe(0);
    expect(summary.expiring_soon_count).toBe(0);
    expect(summary.items).toHaveLength(1);
    expect(summary.items[0]).toMatchObject({
      batch_id: 102,
      quantity: 3,
      status: "FRESH",
    });
  });
});
