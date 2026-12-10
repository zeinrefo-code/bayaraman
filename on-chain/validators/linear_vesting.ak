//// BayarAman scheduled payments — linear vesting for supplier instalments.
////
//// Thin wrapper over the ContractsLibrary linear-vesting predicates
//// (`contracts_library/vesting/linear`), following the library's reference
//// validator. A business locks a payment bundle once; the supplier
//// (beneficiary) claims the vested portion over time; after the recovery
//// time the locker can recover whatever was left unclaimed. All validation
//// logic lives in ContractsLibrary — this file only dispatches on the
//// redeemer, so the deployed script is the library's audited-shape logic,
//// not a reimplementation.

use cardano/transaction.{OutputReference, Transaction, find_input}
use contracts_library/vesting/linear
use contracts_library/vesting/types.{
  Cancel, Claim, VestingDatum, VestingRedeemer,
}

validator linear_vesting {
  spend(
    datum: Option<VestingDatum>,
    redeemer: VestingRedeemer,
    own_ref: OutputReference,
    self: Transaction,
  ) {
    expect Some(vesting_datum) = datum
    when redeemer is {
      Claim -> {
        expect Some(own_input) = find_input(self.inputs, own_ref)
        linear.validate_claim(vesting_datum, own_input.output, self)
      }
      Cancel -> linear.validate_cancel(vesting_datum, self)
    }
  }

  else(_) {
    fail
  }
}
