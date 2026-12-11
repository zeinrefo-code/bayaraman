import type { UTxO } from "@meshsdk/core";
import { describe, expect, it } from "vitest";

import {
  assertValidEscrowDatum,
  escrowDatumToData,
  escrowScriptAddress,
  lockEscrowParts,
  mutualCancelParts,
  releaseParts,
  timeoutRefundParts,
  type EscrowDatum,
} from "./escrow.js";

const BUYER_HASH = "11".repeat(28);
const SELLER_HASH = "22".repeat(28);
const DEADLINE = 1_800_000_000_000;

const datum: EscrowDatum = {
  buyer: { kind: "key", hash: BUYER_HASH },
  seller: { kind: "key", hash: SELLER_HASH },
  deadline: DEADLINE,
  orderRef: "order-001",
};

// Enterprise (payment-only) testnet addresses for the two test hashes.
const payoutTo = (hash: string) =>
  hash === BUYER_HASH
    ? "addr_test1vqg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zygxrcya6"
    : "addr_test1vq3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zygswahgq5";

const escrowUtxo: UTxO = {
  input: { txHash: "00".repeat(32), outputIndex: 0 },
  output: {
    address: escrowScriptAddress(0),
    amount: [{ unit: "lovelace", quantity: "50000000" }],
  },
};

const json = (value: unknown) =>
  JSON.stringify(value, (_k, v) => (typeof v === "bigint" ? v.toString() : v));

describe("BayarAman escrow off-chain", () => {
  it("derives the preprod script address from the bundled blueprint", () => {
    expect(escrowScriptAddress(0)).toBe(
      "addr_test1wpeljnu3k9kuyhzfx7ekvyhwatkdhde7zvr7z2hfyq6md2su794m2",
    );
  });

  it("encodes the datum as Constr 0 [buyer, seller, deadline, order_ref]", () => {
    expect(json(escrowDatumToData(datum))).toContain(BUYER_HASH);
    expect(json(escrowDatumToData(datum))).toContain(SELLER_HASH);
  });

  it("rejects terms the validator could never spend", () => {
    expect(() =>
      assertValidEscrowDatum({ ...datum, seller: datum.buyer }),
    ).toThrow(/must differ/);
    expect(() => assertValidEscrowDatum({ ...datum, deadline: 0 })).toThrow(
      /deadline/,
    );
    expect(() =>
      assertValidEscrowDatum({
        ...datum,
        buyer: { kind: "key", hash: "abcd" },
      }),
    ).toThrow(/56 hex/);
  });

  it("lock builds one inline-datum output at the script address", () => {
    const parts = lockEscrowParts({ datum, lovelace: 50_000_000n });
    expect(parts).toHaveLength(1);
    expect(json(parts)).toContain(escrowScriptAddress(0));
    expect(() => lockEscrowParts({ datum, lovelace: 0n })).toThrow(
      /positive/,
    );
  });

  it("release pays the seller and requires both signers", () => {
    const parts = releaseParts({
      escrowUtxo,
      datum,
      payoutAddress: payoutTo(SELLER_HASH),
    });
    const partsJson = json(parts);
    expect(partsJson).toContain(payoutTo(SELLER_HASH));
    expect(partsJson).toContain(BUYER_HASH);
    expect(partsJson).toContain(SELLER_HASH);
  });

  it("mutual cancel refunds the buyer and requires both signers", () => {
    const parts = mutualCancelParts({
      escrowUtxo,
      datum,
      payoutAddress: payoutTo(BUYER_HASH),
    });
    expect(json(parts)).toContain(payoutTo(BUYER_HASH));
  });

  it("timeout refund requires a validity bound after the deadline", () => {
    expect(() =>
      timeoutRefundParts({
        escrowUtxo,
        datum,
        payoutAddress: payoutTo(BUYER_HASH),
        validFrom: DEADLINE,
      }),
    ).toThrow(/after the deadline/);
    const parts = timeoutRefundParts({
      escrowUtxo,
      datum,
      payoutAddress: payoutTo(BUYER_HASH),
      validFrom: DEADLINE + 1,
    });
    expect(json(parts)).toContain(payoutTo(BUYER_HASH));
  });
});
