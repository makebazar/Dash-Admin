import { describe, expect, it } from "vitest";
import {
  canMemberAccessTopic,
  isManagementRole,
  publishChatEvent,
  subscribeChatEvents,
} from "../chat-server";
import type { ChatRealtimeEvent } from "../chat-types";

describe("chat-server access control and realtime bus", () => {
  it("recognizes management roles accurately", () => {
    expect(isManagementRole("Владелец")).toBe(true);
    expect(isManagementRole("Управляющий")).toBe(true);
    expect(isManagementRole("Manager")).toBe(true);
    expect(isManagementRole("Администратор")).toBe(false);
    expect(isManagementRole(null)).toBe(false);
  });

  it("enforces DM participant isolation", () => {
    const dm = { kind: "dm", dm_user_a: "u1", dm_user_b: "u2", allowed_roles: null };
    expect(canMemberAccessTopic(dm, { userId: "u1", isOwner: false, isManager: false })).toBe(true);
    expect(canMemberAccessTopic(dm, { userId: "u2", isOwner: false, isManager: false })).toBe(true);
    // Even club owner cannot peek into another pair's DM
    expect(canMemberAccessTopic(dm, { userId: "u3", isOwner: true, isManager: true })).toBe(false);
  });

  it("enforces role-restricted topics", () => {
    const managementOnly = { kind: "topic", allowed_roles: ["owner", "manager"] };
    const openTopic = { kind: "topic", allowed_roles: null };

    expect(
      canMemberAccessTopic(managementOnly, { userId: "u1", isOwner: true, isManager: true })
    ).toBe(true);
    expect(
      canMemberAccessTopic(managementOnly, { userId: "u2", isOwner: false, isManager: true })
    ).toBe(true);
    expect(
      canMemberAccessTopic(managementOnly, { userId: "u3", isOwner: false, isManager: false })
    ).toBe(false);

    expect(
      canMemberAccessTopic(openTopic, { userId: "u3", isOwner: false, isManager: false })
    ).toBe(true);
  });

  it("delivers realtime events only to the matching club channel and unsubscribes cleanly", () => {
    const received: ChatRealtimeEvent[] = [];
    const unsubscribe = subscribeChatEvents(42, (ev) => received.push(ev));

    publishChatEvent(99, { type: "topic:updated", topicId: 1 });
    publishChatEvent(42, { type: "topic:updated", topicId: 7 });
    unsubscribe();
    publishChatEvent(42, { type: "topic:updated", topicId: 8 });

    expect(received).toEqual([{ type: "topic:updated", topicId: 7 }]);
  });
});
