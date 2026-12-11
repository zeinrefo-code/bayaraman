// Library entry point. Re-exports the framework-agnostic core so the package
// can be imported from a backend or a frontend:
//
//   import { lockEscrowParts, releaseParts } from "bayaraman-off-chain";
//
// Node-only helpers (reading the blueprint from disk, building a wallet from
// environment variables) live behind the "bayaraman-off-chain/node"
// subpath so they never reach a browser bundle.
export * from "./contract.js";
export * from "./escrow.js";
// Scheduled supplier payments: ContractsLibrary's linear-vesting builders,
// re-exported under explicit names so callers do not need a second import.
// The compiled vesting script in our blueprint is byte-identical to the
// library's, so these builders target the deployed script address.
export {
  cancelParts as cancelVestingParts,
  claimParts as claimVestingParts,
  lockParts as lockVestingParts,
  vestingScript,
  vestingScriptAddress,
  type CancelParams as CancelVestingParams,
  type ClaimParams as ClaimVestingParams,
  type LockParams as LockVestingParams,
} from "@contracts-library/meshjs";
