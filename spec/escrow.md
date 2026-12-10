# BayarAman — escrow pembayaran UMKM + pembayaran terjadwal

BayarAman lets a small business (UMKM) and its counterparty settle an order
without trusting each other, and pay suppliers in scheduled instalments
without a custodian. Two on-chain building blocks:

1. **Escrow** (`on-chain/validators/escrow.ak`) — order payment held until
   delivery is confirmed.
2. **Linear vesting** (`on-chain/validators/linear_vesting.ak`) — the
   ContractsLibrary linear-vesting contract, used as-is for instalment /
   termin payments to a supplier.

## Actors

- **Buyer** — locks ada for an order; confirms delivery; can reclaim after
  the deadline if the seller never delivers.
- **Seller / supplier** — delivers the order; receives the escrow on
  release, or claims vested instalments over time.

Both roles are pluggable `Credential`s authorized through ContractsLibrary
(`contracts_library/authorization`): a verification key signs, a script is
invoked via withdraw-0. A single key works today; a multisig or smart
wallet can take either role later without changing the validators.

## Escrow

Datum (inline, immutable): `buyer`, `seller`, `deadline` (POSIX ms),
`order_ref` (opaque off-chain order reference for indexers/receipts).

| Redeemer | Who must authorize | Time rule | Payout rule |
|---|---|---|---|
| `Release` | buyer + seller | none | seller receives ≥ total locked |
| `MutualCancel` | buyer + seller | none | buyer receives ≥ total locked |
| `TimeoutRefund` | buyer | validity entirely after `deadline` | buyer receives ≥ total locked |

Invariants:

- Funds can never lock forever: after the deadline the buyer can always
  refund alone.
- The seller cannot take funds without the buyer's authorization, and the
  buyer cannot claw funds back before the deadline without the seller's.
- Payouts are enforced on-chain against the **sum of all escrow inputs**
  spent in the transaction, so settling several escrows in one transaction
  cannot double-satisfy a single payout.
- Only lovelace is escrowed; tokens sent to the escrow address are not
  protected by the payout check (documented limitation of this version).
- Datum-hash locks are rejected; locks must use an inline datum, a
  positive deadline, and distinct buyer/seller credentials. The off-chain
  builder enforces these at lock time (nothing on-chain runs at lock time).

## Scheduled payments (linear vesting)

ContractsLibrary's linear vesting, unmodified: the business (locker) locks
a bundle with `start_time < end_time < recovery_time`; the supplier
(beneficiary) claims the linearly vested portion, keeping the remainder in
a continuing output with the same datum; after `recovery_time` the locker
recovers whatever is unclaimed. Off-chain builders come from
`@contracts-library/meshjs`. See the library's vesting spec for the full
invariants; BayarAman adds no logic on top.

## Transactions

- **Lock escrow**: buyer pays ada to the escrow script address with the
  inline datum. No script runs.
- **Release / MutualCancel / TimeoutRefund**: spend the escrow UTxO with
  the matching redeemer, the required signatories, and a payout output to
  the recipient credential covering the locked amount. Fees and collateral
  come from the transaction payer, never from the escrowed amount.
- **Lock / Claim / Cancel vesting**: per ContractsLibrary builders.
