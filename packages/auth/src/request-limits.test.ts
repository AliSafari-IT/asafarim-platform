import { describe, expect, it, vi } from "vitest";

vi.mock("@asafarim/db", () => ({ prisma: {} }));

import { visitorAddress } from "./request-limits";

describe("visitorAddress", () => {
  it.each([
    ["203.0.113.9", "203.0.113.9"],
    ["::ffff:203.0.113.9", "::ffff:203.0.113.9"],
    ["2001:db8:1:2:3:4:5:6", "2001:db8:1:2::/64"],
    ["2001:db8:1:2::9", "2001:db8:1:2::/64"],
    ["2001:DB8::1", "2001:db8:0:0::/64"],
    ["::1", "0:0:0:0::/64"],
    ["unknown", "unknown"],
  ])("%s counts as %s", (ip, expected) => expect(visitorAddress(ip)).toBe(expected));
});
