//// BayarAman escrow — payment escrow for small businesses (UMKM).
////
//// A buyer locks ada for an order; the seller delivers; then either:
////   - Release:       both parties authorize, funds pay out to the seller.
////   - MutualCancel:  both parties authorize, funds return to the buyer.
////   - TimeoutRefund: after the deadline, the buyer alone can reclaim, so
////                    funds can never stay locked forever if the seller
////                    disappears.
////
//// Buyer and seller are pluggable `Credential`s authorized through
//// ContractsLibrary (`contracts_library/authorization`): a verification key
//// authorizes by signing, a script by being invoked (withdraw-0). The same
//// escrow therefore composes with a single key today and a multisig or
//// smart wallet later, without changing the validator.
////
//// Security notes:
////   - Payouts are checked on-chain: the recipient credential must receive
////     at least the total lovelace locked in every escrow input spent by
////     the transaction (summing over all inputs at this script address
////     prevents double-satisfaction when several escrows settle together).
////   - Only lovelace is escrowed in this version; any tokens sent to the
////     escrow address alongside are not protected by the payout check.

use aiken/collection/list
use aiken/interval
use cardano/address.{Credential, VerificationKey}
use cardano/assets
use cardano/transaction.{
  InlineDatum, Input, NoDatum, Output, OutputReference, Transaction, find_input,
  placeholder,
}
use contracts_library/authorization
use helpers.{mock_output_reference}

/// Immutable escrow state, written once at lock time as an inline datum.
/// `deadline` is POSIX milliseconds. `order_ref` is an opaque reference to
/// the off-chain order (e.g. a hash of the invoice), carried for indexers
/// and receipts; the validator does not interpret it.
pub type EscrowDatum {
  buyer: Credential,
  seller: Credential,
  deadline: Int,
  order_ref: ByteArray,
}

pub type EscrowRedeemer {
  Release
  MutualCancel
  TimeoutRefund
}

validator escrow {
  spend(
    datum: Option<EscrowDatum>,
    redeemer: EscrowRedeemer,
    own_ref: OutputReference,
    tx: Transaction,
  ) {
    expect Some(escrow_datum) = datum
    expect Some(own_input) = find_input(tx.inputs, own_ref)
    // Only inline datums: a datum-hash lock could never be spent here.
    expect InlineDatum(_) = own_input.output.datum
    expect escrow_datum.deadline > 0
    expect escrow_datum.buyer != escrow_datum.seller

    let locked = total_locked(tx.inputs, own_input.output.address)

    when redeemer is {
      Release ->
        authorized(escrow_datum.buyer, tx) && authorized(
          escrow_datum.seller,
          tx,
        ) && paid_at_least(tx.outputs, escrow_datum.seller, locked)
      MutualCancel ->
        authorized(escrow_datum.buyer, tx) && authorized(
          escrow_datum.seller,
          tx,
        ) && paid_at_least(tx.outputs, escrow_datum.buyer, locked)
      TimeoutRefund ->
        authorized(escrow_datum.buyer, tx) && interval.is_entirely_after(
          tx.validity_range,
          escrow_datum.deadline,
        ) && paid_at_least(tx.outputs, escrow_datum.buyer, locked)
    }
  }

  else(_) {
    fail
  }
}

fn authorized(credential: Credential, tx: Transaction) -> Bool {
  authorization.is_authorized(credential, tx.extra_signatories, tx.withdrawals)
}

/// Total lovelace in every input sitting at the escrow script address.
fn total_locked(inputs: List<Input>, script_address) -> Int {
  list.foldl(
    inputs,
    0,
    fn(input, total) {
      if input.output.address == script_address {
        total + assets.lovelace_of(input.output.value)
      } else {
        total
      }
    },
  )
}

/// Does `recipient` receive at least `amount` lovelace across all outputs?
fn paid_at_least(
  outputs: List<Output>,
  recipient: Credential,
  amount: Int,
) -> Bool {
  let paid = list.foldl(
    outputs,
    0,
    fn(output, total) {
      if output.address.payment_credential == recipient {
        total + assets.lovelace_of(output.value)
      } else {
        total
      }
    },
  )
  paid >= amount
}

// --------------------------------- TESTS --------------------------------------

const buyer_hash = #"11111111111111111111111111111111111111111111111111111111"

const seller_hash = #"22222222222222222222222222222222222222222222222222222222"

const script_hash = #"33333333333333333333333333333333333333333333333333333333"

const deadline = 1_800_000_000_000

const locked_lovelace = 50_000_000

fn test_datum() -> EscrowDatum {
  EscrowDatum {
    buyer: VerificationKey(buyer_hash),
    seller: VerificationKey(seller_hash),
    deadline,
    order_ref: "order-001",
  }
}

fn escrow_input() -> Input {
  Input {
    output_reference: mock_output_reference(0),
    output: Output {
      address: address.from_script(script_hash),
      value: assets.from_lovelace(locked_lovelace),
      datum: InlineDatum(test_datum()),
      reference_script: None,
    },
  }
}

fn payout_output(credential_hash, lovelace: Int) -> Output {
  Output {
    address: address.from_verification_key(credential_hash),
    value: assets.from_lovelace(lovelace),
    datum: NoDatum,
    reference_script: None,
  }
}

fn base_tx() -> Transaction {
  Transaction {
    ..placeholder,
    inputs: [escrow_input()],
    extra_signatories: [buyer_hash, seller_hash],
  }
}

test success_release() {
  let tx = Transaction {
    ..base_tx(),
    outputs: [payout_output(seller_hash, locked_lovelace)],
  }
  escrow.spend(Some(test_datum()), Release, mock_output_reference(0), tx)
}

test fail_release_without_seller_signature() fail {
  let tx = Transaction {
    ..base_tx(),
    extra_signatories: [buyer_hash],
    outputs: [payout_output(seller_hash, locked_lovelace)],
  }
  escrow.spend(Some(test_datum()), Release, mock_output_reference(0), tx)
}

test fail_release_payout_too_small() fail {
  let tx = Transaction {
    ..base_tx(),
    outputs: [payout_output(seller_hash, locked_lovelace - 1)],
  }
  escrow.spend(Some(test_datum()), Release, mock_output_reference(0), tx)
}

test fail_release_payout_to_buyer() fail {
  let tx = Transaction {
    ..base_tx(),
    outputs: [payout_output(buyer_hash, locked_lovelace)],
  }
  escrow.spend(Some(test_datum()), Release, mock_output_reference(0), tx)
}

test success_mutual_cancel() {
  let tx = Transaction {
    ..base_tx(),
    outputs: [payout_output(buyer_hash, locked_lovelace)],
  }
  escrow.spend(Some(test_datum()), MutualCancel, mock_output_reference(0), tx)
}

test fail_mutual_cancel_without_buyer_signature() fail {
  let tx = Transaction {
    ..base_tx(),
    extra_signatories: [seller_hash],
    outputs: [payout_output(buyer_hash, locked_lovelace)],
  }
  escrow.spend(Some(test_datum()), MutualCancel, mock_output_reference(0), tx)
}

test success_timeout_refund() {
  let tx = Transaction {
    ..base_tx(),
    extra_signatories: [buyer_hash],
    validity_range: interval.after(deadline + 1),
    outputs: [payout_output(buyer_hash, locked_lovelace)],
  }
  escrow.spend(Some(test_datum()), TimeoutRefund, mock_output_reference(0), tx)
}

test fail_timeout_refund_before_deadline() fail {
  let tx = Transaction {
    ..base_tx(),
    extra_signatories: [buyer_hash],
    validity_range: interval.between(deadline - 1000, deadline - 1),
    outputs: [payout_output(buyer_hash, locked_lovelace)],
  }
  escrow.spend(Some(test_datum()), TimeoutRefund, mock_output_reference(0), tx)
}

test fail_timeout_refund_without_buyer_signature() fail {
  let tx = Transaction {
    ..base_tx(),
    extra_signatories: [seller_hash],
    validity_range: interval.after(deadline + 1),
    outputs: [payout_output(buyer_hash, locked_lovelace)],
  }
  escrow.spend(Some(test_datum()), TimeoutRefund, mock_output_reference(0), tx)
}
