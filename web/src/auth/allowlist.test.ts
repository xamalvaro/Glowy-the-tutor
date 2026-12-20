import { describe, expect, it } from "vitest";
import { isAllowedEmail, parseAllowedEmails } from "./allowlist";

describe("allowlist", () => {
  const allowed = parseAllowedEmails(" A@x.com, b@y.com ,,");

  it("lets allowed accounts in, ignoring case and spaces", () => {
    expect(isAllowedEmail("a@x.com", allowed)).toBe(true);
    expect(isAllowedEmail(" B@Y.com ", allowed)).toBe(true);
  });

  it("refuses everyone else, including missing emails", () => {
    expect(isAllowedEmail("eve@z.com", allowed)).toBe(false);
    expect(isAllowedEmail(undefined, allowed)).toBe(false);
    expect(isAllowedEmail("", allowed)).toBe(false);
  });

  it("allows nobody when the setting is empty", () => {
    expect(isAllowedEmail("a@x.com", parseAllowedEmails(undefined))).toBe(false);
    expect(isAllowedEmail("", parseAllowedEmails(""))).toBe(false);
  });
});
