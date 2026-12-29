import { describe, it, expect, vi, beforeEach } from "vitest";

const queryMock = vi.fn();
vi.mock("@/db", () => ({
  query: (...args: any[]) => queryMock(...args),
}));

import {
  extractRussianPhones10,
  getRecentlyContactedPhones,
  isPlaceholderContactName,
  normPhone10,
} from "@/lib/dashchat";

describe("dashchat anti-spam & telegram linking", () => {
  beforeEach(() => {
    queryMock.mockReset();
    vi.restoreAllMocks();
  });

  it("normalizes Russian phone formats to 10 digits", () => {
    expect(normPhone10("+7 (993) 142-63-95")).toBe("9931426395");
    expect(normPhone10("89170926053")).toBe("9170926053");
    expect(normPhone10("79371301900")).toBe("9371301900");
  });

  it("extracts Russian mobile phones from chat messages and aiMemory", () => {
    expect(extractRussianPhones10("Аккаунт 9019001155")).toEqual(["9019001155"]);
    expect(extractRussianPhones10("Телефон (указан в чате): +79053631311")).toEqual(["9053631311"]);
    expect(extractRussianPhones10("8 (996) 305-88-14 и 917-092-60-53")).toEqual([
      "9963058814",
      "9170926053",
    ]);
    expect(extractRussianPhones10("tgUserId 7546485828")).toEqual([]);
  });

  it("detects placeholder/nickname contact names vs real Russian names", () => {
    expect(isPlaceholderContactName("Grobovshik665")).toBe(true);
    expect(isPlaceholderContactName("p0cha")).toBe(true);
    expect(isPlaceholderContactName("Гость")).toBe(true);
    expect(isPlaceholderContactName(".")).toBe(true);
    expect(isPlaceholderContactName("")).toBe(true);
    expect(isPlaceholderContactName("Николай")).toBe(false);
    expect(isPlaceholderContactName("Иван")).toBe(false);
  });

  it("returns empty set when cooldownDays <= 0", async () => {
    const res = await getRecentlyContactedPhones(38, 0);
    expect(res.size).toBe(0);
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("combines shift invites, non-draft campaigns, and live DashChat lastOutgoingAt", async () => {
    const now = Date.now();
    const oneDayAgo = new Date(now - 86_400_000).toISOString();
    const tenDaysAgo = new Date(now - 10 * 86_400_000).toISOString();

    queryMock.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM marketing_shift_invites")) {
        return { rows: [{ phone: "9001112233" }] };
      }
      if (sql.includes("FROM marketing_campaigns")) {
        return { rows: [{ target_phones: ["9004445566"] }] };
      }
      if (sql.includes("FROM club_dashchat_integrations")) {
        return {
          rows: [
            {
              club_id: 38,
              workspace_id: "ws1",
              api_key: "key1",
              api_url: "http://dashchat.test",
            },
          ],
        };
      }
      return { rows: [] };
    });

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => [
          // Recent outgoing (e.g. from a deleted campaign) -> MUST be excluded
          { contact: { phone: "+79931426395" }, lastOutgoingAt: oneDayAgo },
          // Old outgoing (> 7 days) -> allowed again
          { contact: { phone: "+79170926053" }, lastOutgoingAt: tenDaysAgo },
          // Incoming-only / failed send (lastOutgoingAt = null) -> allowed
          { contact: { phone: "+79371301900" }, lastOutgoingAt: null },
        ],
      })
    );

    const set = await getRecentlyContactedPhones(38, 7);
    expect(set.has("9001112233")).toBe(true);
    expect(set.has("9004445566")).toBe(true);
    expect(set.has("9931426395")).toBe(true);
    expect(set.has("9170926053")).toBe(false);
    expect(set.has("9371301900")).toBe(false);
  });
});
