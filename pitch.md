# BayarAman — escrow pembayaran UMKM di Cardano

**Team scf7 — Muhammad Refo Zein (solo), zeinrefo@gmail.com**
Cardano DevX Hackathon (alwaystrue × Input Output), 10–13 Dec 2026
Repo: https://github.com/zeinrefo-code/bayaraman

## Problem

Small businesses (UMKM) in Indonesia routinely trade with people they have
never met: a buyer pays first and hopes the goods arrive, or a seller ships
first and hopes to be paid. Bank escrow / rekening bersama exists but is
manual, slow, and priced for larger deals. Supplier payments in instalments
(termin) have the same trust problem stretched over months.

## Product

BayarAman is a non-custodial payment escrow plus scheduled supplier
payments on Cardano, built with cardano-init and ContractsLibrary:

- **Order escrow** (own Aiken validator composing ContractsLibrary's
  pluggable-credential authorization): the buyer locks ada for an order.
  On delivery both parties authorize release to the seller; both can cancel
  for a refund; after the deadline the buyer can always refund alone, so
  funds can never lock forever. Payouts are enforced on-chain against the
  total locked, so settling several escrows in one transaction cannot
  double-satisfy a payout.
- **Scheduled supplier payments**: the ContractsLibrary linear-vesting
  contract used as-is — lock once, the supplier claims the vested portion
  over time, the business recovers any remainder after the recovery time.
- **Frontend**: `just frontend` serves a preprod dApp (CIP-30 wallet,
  provider key supplied by whoever runs it) for lock / release / cancel /
  timeout refund, including partial co-signing for the two-party actions.

Because buyer and seller are pluggable credentials, a single key works
today and a multisig or smart wallet can take either role later without
changing the validators.

## Status (honest)

- Validators compiled and unit-tested in Aiken (escrow success/failure
  paths for release, mutual cancel, timeout refund).
- MeshJS off-chain builders (lock / release / cancel / refund) unit-tested
  against the bundled blueprint; ContractsLibrary vesting builders
  re-exported. The vesting script compiled from this repo is byte-identical
  to the library's pinned script.
- Preprod script addresses are listed in the README. A live preprod
  transaction still needs a funded preprod wallet plus a provider key,
  which the team did not have during the hacking phase; no preprod
  transaction hash is claimed.
- No users, revenue, or partnerships yet. This is a hackathon build.

## Why Cardano / why now

Low, predictable fees make small-ticket escrow viable; eUTxO makes the
payout invariants above straightforward to enforce and audit; and
ContractsLibrary's authorization pattern means BayarAman inherits a
standard, composable way to plug in multisig/smart-wallet approval as
UMKM wallets mature. cardano-init gave a tested monorepo (Aiken + MeshJS +
Yaci DevKit) from the first commit.

## Business model (plan, not yet operating)

- A small percentage fee on released escrows, charged transparently in the
  transaction (target: well under the cost of manual rekening bersama for
  small orders), with the on-chain payout rule extended to split fee and
  seller payout atomically.
- Paid add-ons for businesses: scheduled-payment dashboards, invoice /
  order-reference indexing and receipts, and multi-branch approval via
  script credentials.
- Distribution through the team's existing UMKM web-services channel
  (website packages for small shops), offering BayarAman checkout as an
  add-on rather than a standalone sale.

## Roadmap

1. Live preprod end-to-end (lock → release, lock → timeout refund) and a
   hosted frontend.
2. Fee split in the validator + token (stablecoin) escrow support — the
   current version escrows lovelace only, documented as a limitation.
3. Pilot with a handful of UMKM sellers on mainnet with small order sizes,
   measuring completion rate and dispute rate before scaling.
4. Multisig / smart-wallet authorization for businesses that need
   two-person approval.

## Ask

Judging on technical execution and completion; beyond the prize, Demeter /
mainnet support would go directly to step 1–2 above.
