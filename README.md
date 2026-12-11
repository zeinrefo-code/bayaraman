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

Validators target Cardano **preprod**. Both are spend validators with no
parameters, so their script addresses are fully determined by the compiled
code in `blueprint/plutus.json` (reproduce with `escrowScriptAddress(0)` /
`vestingScriptAddress(0)` from the off-chain package). There is no minting
policy in BayarAman itself, so there are no policy IDs to list.

| Contract | Script hash | Script address (preprod) | Policy ID |
|---|---|---|---|
| Escrow | `73f94f91b16dc25c4937b36612eeeaecdbb73e1307e12ae92035b6aa` | `addr_test1wpeljnu3k9kuyhzfx7ekvyhwatkdhde7zvr7z2hfyq6md2su794m2` | — (spend validator) |
| Linear vesting | `22de5b9b3db7c2e9f7cef943d5c8a6e667193114328c9676276a8bb1` | `addr_test1wq3dukum8kmu960hemu584wg5mnxwxf3zsege9nkya4ghvg0mmkaq` | — (spend validator) |

The linear-vesting script compiled from this repo is byte-identical to the
one pinned in `@contracts-library/meshjs` 0.2.0, so the library builders
target exactly the address above.

Status, honestly: the validators are compiled, unit-tested (Aiken), and the
off-chain builders are unit-tested against the bundled blueprint. A live
preprod lock/release transaction still needs a funded preprod wallet plus a
provider key (Demeter/Blockfrost); neither was available to the team during
the hacking phase, so no preprod transaction hash is claimed here. The
frontend below runs against preprod as soon as the person running it pastes
their own provider key.

## Frontend (preprod)

```bash
just frontend   # serves the BayarAman dApp on http://localhost:5173
```

Copy `.env.example` to `.env.local` if you want to prefill
`VITE_PROVIDER_KEY`, or paste a preprod provider key (Blockfrost or Demeter)
into the page — it is kept in the browser only. Connect a CIP-30 wallet set
to preprod, then lock an escrow, release/cancel it with both parties'
signatures, or refund it after the deadline.

## Architecture

```
bayaraman/
├── Justfile                    # Task orchestration
├── AGENTS.md                   # Guidance for AI coding agents (CLAUDE.md imports it)
├── on-chain/                   # Aiken
├── off-chain/                  # MeshJS (TypeScript)
├── devnet/                     # Yaci DevKit (TypeScript)
├── blueprint/                  # CIP-57 Plutus blueprint (drop or build plutus.json here)
├── off-chain/frontend/         # Preprod dApp (Vite + CIP-30), served by `just frontend`
├── spec/                       # Protocol specification (plain Markdown)
├── pitch.pdf                   # Business pitch (also in the final commit)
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

The active network is controlled by a single variable — `CARDANO_NETWORK` in [`.env`](.env) — which every component reads at runtime. This project targets **preprod**:

```bash
CARDANO_NETWORK=preprod
```
To target a different network, edit that one line to `preview`, `preprod`, or `mainnet` and re-run your component's `just` task. Public networks also require a [Demeter](https://demeter.run) API key for that network (`DEMETER_API_KEY`) — set it alongside `CARDANO_NETWORK` in `.env`.
