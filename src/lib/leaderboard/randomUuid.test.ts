import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { randomUuid } from "./client";

const original = Object.getOwnPropertyDescriptor(crypto, "randomUUID");

describe("randomUuid", () => {
  afterEach(() => {
    if (original) Object.defineProperty(crypto, "randomUUID", original);
    else delete (crypto as { randomUUID?: unknown }).randomUUID;
  });

  it("makes ids the server accepts even without crypto.randomUUID (a phone on http://<laptop>:3000)", () => {
    Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true });
    const ids = Array.from({ length: 50 }, randomUuid);
    for (const id of ids) expect(z.uuid().safeParse(id).success).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
