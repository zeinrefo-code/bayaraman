# BayarAman — escrow pembayaran UMKM di Cardano

**Team:** scf7 — Muhammad Refo Zein (solo), zeinrefo@gmail.com
**Hackathon:** Cardano DevX Hackathon (alwaystrue × Input Output), 10–13 Dec 2026

BayarAman lets a small business (UMKM) and its counterparty settle an order
without trusting each other, and pay suppliers in scheduled instalments
without a custodian:

- **Order escrow** (`escrow` validator, Aiken): the buyer locks ada for an
  order; on delivery both parties authorize release to the seller; both can
  cancel for a refund; after the deadline the buyer can always refund
  alone, so funds can never lock forever. Payouts are enforced on-chain.
- **Scheduled supplier payments** (`linear_vesting` validator): the
  ContractsLibrary linear-vesting contract used as-is — lock once, the
  supplier claims the vested portion over time, the business recovers any
  remainder after the recovery time.

Built with [cardano-init](https://github.com/input-output-hk/cardano-init)
(Aiken + MeshJS + Yaci DevKit) and
[ContractsLibrary](https://github.com/input-output-hk/contracts-library):
the escrow composes the library's pluggable-credential authorization
(`contracts_library/authorization`), and scheduled payments run the
library's vesting predicates with its MeshJS builders
(`@contracts-library/meshjs`). See [`spec/escrow.md`](spec/escrow.md) for
the protocol specification and invariants.

## Deployment (preprod)

Validators target Cardano **preprod**. Script addresses and policy IDs are
listed here once deployed:

| Contract | Script address (preprod) | Policy ID |
|---|---|---|
| Escrow | _deploying_ | — (spend validator) |
| Linear vesting | _deploying_ | — (spend validator) |

## Architecture

## Architecture

```
bayaraman/
├── Justfile                    # Task orchestration
├── AGENTS.md                   # Guidance for AI coding agents (CLAUDE.md imports it)
├── on-chain/                   # Aiken
├── off-chain/                  # MeshJS (TypeScript)
├── devnet/                     # Yaci DevKit (TypeScript)
├── blueprint/                  # CIP-57 Plutus blueprint (drop or build plutus.json here)
├── spec/                       # Protocol specification (plain Markdown)
└── README.md
```

## Quick Start

```bash
just build    # Build all components (on-chain first, so the blueprint exists)
just test     # Build the blueprint, then run every component's tests in order
just clean    # Remove build artifacts
```

## Development

`build`, `test`, and `clean` run from the top level. Some components also expose a long-running `dev` — a watch mode, a local devnet, or a REPL. Not every component has one (it's optional), so check with `just -f <dir>/Justfile --list` and run it directly, e.g. `just -f <dir>/Justfile dev`.

When a component provisions a local devnet, its `dev` writes the connection details into `.env` and the off-chain component connects to it automatically; with no local devnet it falls back to Demeter's Blockfrost-compatible API (needs `DEMETER_API_KEY`). You never wire this by hand — it follows the presence of `INDEXER_URL` in `.env`.

## On-chain: Aiken

The `on-chain/` directory contains the smart contract logic written in Aiken.

```bash
just build-on-chain
just test-on-chain
```

## Off-chain: MeshJS

The `off-chain/` directory contains the transaction building and submission logic written in TypeScript.

```bash
just build-off-chain
just test-off-chain
```

## Devnet: Yaci DevKit

The `devnet/` directory runs a local throwaway chain via Yaci DevKit. `just test-integration` spins it up, runs an integration smoke test, and tears it down; `just -f devnet/Justfile dev` starts a persistent devnet that off-chain components connect to automatically (via `.env`).

```bash
just test-integration
```

## Network

The active network is controlled by a single variable — `CARDANO_NETWORK` in [`.env`](.env) — which every component reads at runtime. This project is generated for **preview**:

```bash
CARDANO_NETWORK=preview
```
To target a different network, edit that one line to `preview`, `preprod`, or `mainnet` and re-run your component's `just` task. Public networks also require a [Demeter](https://demeter.run) API key for that network (`DEMETER_API_KEY`) — set it alongside `CARDANO_NETWORK` in `.env`.
