/**
 * BayarAman escrow — MeshJS transaction builders.
 *
 * Mirrors the ContractsLibrary builder style: each action returns the parts
 * of a transaction; a Mesh `TxBuilder` builds them, selecting the payer's
 * inputs, collateral and change:
 *
 *   const { tx } = await txBuilder.build(
 *     releaseParts({ escrowUtxo, datum, payoutAddress }),
 *     { payer: wallet },
 *   );
 *
 * Buyer/seller authorization reuses ContractsLibrary's pluggable
 * credentials (`authorizationParts` from `@contracts-library/meshjs`), the
 * off-chain side of the same `contracts_library/authorization` predicate
 * the validator checks: a key credential becomes a required signer, a
 * script credential a withdraw-0 invocation.
 *
 * Scheduled supplier payments use the library's linear-vesting builders
 * directly (`lockParts` / `claimParts` / `cancelParts` from
 * `@contracts-library/meshjs`, re-exported from this package).
 */

import {
  applyCborEncoding,
  type Data,
  mConStr0,
  mConStr1,
  mConStr2,
  output,
  type PartEntry,
  type PlutusScript,
  serializePlutusScript,
  spend,
  stringToHex,
  type UTxO,
  validity,
} from "@meshsdk/core";
import {
  authorizationParts,
  type Credential,
  credentialToData,
  type ScriptAuthorizer,
} from "@contracts-library/meshjs";

import { findValidator, LANGUAGE_VERSION } from "./contract.js";
import { bundledBlueprint } from "./blueprint.generated.js";

export type { Credential, ScriptAuthorizer };

/** Immutable escrow terms, fixed at lock time. `deadline` is POSIX ms. */
export interface EscrowDatum {
  buyer: Credential;
  seller: Credential;
  deadline: number;
  /** Opaque off-chain order reference (invoice id / hash), UTF-8. */
  orderRef: string;
}

/**
 * Encode the datum exactly as the Aiken blueprint lays it out:
 * `EscrowDatum = Constr 0 [buyer, seller, deadline, order_ref]`, with
 * credentials as `Constr 0 [vkh]` (key) / `Constr 1 [scripthash]` (script).
 */
export function escrowDatumToData(datum: EscrowDatum): Data {
  assertValidEscrowDatum(datum);
  return mConStr0([
    credentialToData(datum.buyer),
    credentialToData(datum.seller),
    datum.deadline,
    stringToHex(datum.orderRef),
  ]);
}

/**
 * Reject terms the validator could never spend: nothing on-chain runs at
 * lock time, so a malformed lock would strand funds. Mirrors the
 * validator's own checks (positive deadline, distinct parties).
 */
export function assertValidEscrowDatum(datum: EscrowDatum): void {
  for (const [role, credential] of [
    ["buyer", datum.buyer],
    ["seller", datum.seller],
  ] as const) {
    if (!/^[0-9a-fA-F]{56}$/.test(credential.hash)) {
      throw new Error(
        `Invalid escrow ${role} credential hash: expected 56 hex chars`,
      );
    }
  }
  if (
    datum.buyer.kind === datum.seller.kind &&
    datum.buyer.hash.toLowerCase() === datum.seller.hash.toLowerCase()
  ) {
    throw new Error("Invalid escrow datum: buyer and seller must differ");
  }
  if (!Number.isSafeInteger(datum.deadline) || datum.deadline <= 0) {
    throw new Error(
      "Invalid escrow deadline: expected a positive POSIX-ms integer",
    );
  }
}

/** The compiled escrow validator from the bundled blueprint. */
export function escrowScript(): PlutusScript {
  if (bundledBlueprint === null) {
    throw new Error(
      "No blueprint was bundled into this build. Build the on-chain " +
        "component (its `just build` writes ../blueprint/plutus.json), " +
        "then run the off-chain `just build`.",
    );
  }
  const compiledCode = findValidator(bundledBlueprint, "escrow.spend");
  return { code: applyCborEncoding(compiledCode), version: LANGUAGE_VERSION };
}

/** Bech32 escrow script address for a network id (0 = testnet/preprod). */
export function escrowScriptAddress(networkId = 0): string {
  return serializePlutusScript(escrowScript(), undefined, networkId).address;
}

export interface LockEscrowParams {
  datum: EscrowDatum;
  /** Lovelace to lock for the order. Fees are paid by the payer, not this. */
  lovelace: bigint;
  networkId?: number;
}

/** Lock ada for an order. Pure output construction; no script runs. */
export function lockEscrowParts(params: LockEscrowParams): PartEntry[] {
  if (params.lovelace <= 0n) {
    throw new Error("Invalid escrow amount: lovelace must be positive");
  }
  return [
    output({
      address: escrowScriptAddress(params.networkId ?? 0),
      value: { lovelace: params.lovelace },
      datum: { type: "inline", data: escrowDatumToData(params.datum) },
      label: "escrow",
    }),
  ];
}

interface SettleParams {
  escrowUtxo: UTxO;
  datum: EscrowDatum;
  /**
   * Bech32 address that receives the locked lovelace. Its payment
   * credential must be the recipient credential in the datum (seller for
   * release, buyer for cancel/refund) — the validator checks exactly that.
   */
  payoutAddress: string;
  /** How to satisfy a script buyer credential, if any. */
  buyerAuthorizer?: ScriptAuthorizer;
  /** How to satisfy a script seller credential, if any. */
  sellerAuthorizer?: ScriptAuthorizer;
}

function lockedLovelace(utxo: UTxO): bigint {
  const entry = utxo.output.amount.find((a) => a.unit === "lovelace");
  if (!entry) throw new Error("Escrow UTxO carries no lovelace");
  return BigInt(entry.quantity);
}

function settleParts(
  params: SettleParams,
  redeemer: Data,
  authorizers: PartEntry[],
  extra: PartEntry[] = [],
): PartEntry[] {
  assertValidEscrowDatum(params.datum);
  return [
    spend.plutus({
      utxo: params.escrowUtxo,
      script: escrowScript(),
      redeemer: { data: redeemer },
      label: "escrow",
    }),
    output({
      address: params.payoutAddress,
      value: { lovelace: lockedLovelace(params.escrowUtxo) },
      label: "escrowPayout",
    }),
    ...authorizers,
    ...extra,
  ];
}

/** Delivery confirmed: both parties authorize, seller is paid in full. */
export function releaseParts(params: SettleParams): PartEntry[] {
  return settleParts(params, mConStr0([]), [
    ...authorizationParts(params.datum.buyer, params.buyerAuthorizer),
    ...authorizationParts(params.datum.seller, params.sellerAuthorizer),
  ]);
}

/** Both parties agree to call the order off: buyer is refunded in full. */
export function mutualCancelParts(params: SettleParams): PartEntry[] {
  return settleParts(params, mConStr1([]), [
    ...authorizationParts(params.datum.buyer, params.buyerAuthorizer),
    ...authorizationParts(params.datum.seller, params.sellerAuthorizer),
  ]);
}

export interface TimeoutRefundParams extends SettleParams {
  /**
   * Validity lower bound (POSIX ms), strictly after the deadline. Use
   * `slotStart(txBuilder, Date.now())` from `@contracts-library/meshjs` so
   * the bound survives slot conversion exactly.
   */
  validFrom: number;
}

/** Deadline passed without delivery: buyer reclaims alone. */
export function timeoutRefundParts(params: TimeoutRefundParams): PartEntry[] {
  if (params.validFrom <= params.datum.deadline) {
    throw new Error(
      "Timeout refund requires a validity lower bound after the deadline",
    );
  }
  return settleParts(
    params,
    mConStr2([]),
    authorizationParts(params.datum.buyer, params.buyerAuthorizer),
    [validity({ from: params.validFrom })],
  );
}
