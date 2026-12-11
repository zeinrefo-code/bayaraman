/**
 * BayarAman frontend — Cardano preprod.
 *
 * Runs the escrow builders from ../src/escrow.ts against preprod with a
 * CIP-30 browser wallet. The provider key is supplied by whoever runs the
 * page (pasted in, or VITE_PROVIDER_KEY from .env.local) and never leaves
 * the browser except as the provider's own API credential.
 */
import {
  BlockfrostProvider,
  BrowserWallet,
  resolvePaymentKeyHash,
  TxBuilder,
} from "@meshsdk/core";
import { slotStart } from "@contracts-library/meshjs";

import {
  escrowScriptAddress,
  lockEscrowParts,
  mutualCancelParts,
  releaseParts,
  timeoutRefundParts,
  type EscrowDatum,
} from "../src/escrow.js";

const $ = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const value = (id: string) => $<HTMLInputElement>(id).value.trim();

function log(message: string) {
  $("log").textContent += `${message}\n`;
}

$("escrow-address").textContent = escrowScriptAddress(0);
const envKey = (import.meta as { env?: Record<string, string> }).env
  ?.VITE_PROVIDER_KEY;
if (envKey) $<HTMLInputElement>("provider-key").value = envKey;

let wallet: BrowserWallet | undefined;
let provider: BlockfrostProvider | undefined;

async function refreshWallets() {
  const wallets = await BrowserWallet.getAvailableWallets();
  const select = $<HTMLSelectElement>("wallet-name");
  select.innerHTML = "";
  for (const w of wallets) {
    const option = document.createElement("option");
    option.value = w.name;
    option.textContent = w.name;
    select.append(option);
  }
  if (wallets.length === 0) log("No CIP-30 wallet found in this browser.");
}

function requireConnected() {
  const key = value("provider-key");
  if (!key) throw new Error("Paste a preprod provider key first.");
  if (!wallet) throw new Error("Connect a wallet first.");
  provider ??= new BlockfrostProvider(key);
  return { wallet, provider };
}

function datumFrom(buyerAddress: string, sellerAddress: string, deadlineId: string, refId: string): EscrowDatum {
  const deadline = new Date(value(deadlineId)).getTime();
  if (!Number.isFinite(deadline)) throw new Error("Pick a deadline.");
  return {
    buyer: { kind: "key", hash: resolvePaymentKeyHash(buyerAddress) },
    seller: { kind: "key", hash: resolvePaymentKeyHash(sellerAddress) },
    deadline,
    orderRef: value(refId) || "order",
  };
}

$("connect").addEventListener("click", async () => {
  try {
    const name = $<HTMLSelectElement>("wallet-name").value;
    wallet = await BrowserWallet.enable(name);
    const address = await wallet.getChangeAddress();
    $("wallet-address").textContent = address;
    log(`Connected ${name}: ${address}`);
  } catch (err) {
    log(`Connect failed: ${err instanceof Error ? err.message : err}`);
  }
});

$("lock").addEventListener("click", async () => {
  try {
    const { wallet, provider } = requireConnected();
    const buyerAddress = await wallet.getChangeAddress();
    const datum = datumFrom(buyerAddress, value("lock-seller"), "lock-deadline", "lock-ref");
    const lovelace = BigInt(Math.round(Number(value("lock-amount")) * 1_000_000));
    const txBuilder = new TxBuilder({ network: "preprod", provider });
    const { tx } = await txBuilder.build(lockEscrowParts({ datum, lovelace }), {
      payer: wallet,
    });
    const txHash = await wallet.submitTx(await wallet.signTx(tx));
    log(`Escrow locked. Tx: ${txHash}`);
    log("Share the tx hash, output index, addresses, deadline and order ref with the seller.");
  } catch (err) {
    log(`Lock failed: ${err instanceof Error ? err.message : err}`);
  }
});

$("settle-build").addEventListener("click", async () => {
  try {
    const { wallet, provider } = requireConnected();
    const buyerAddress = value("settle-buyer");
    const sellerAddress = value("settle-seller");
    const datum = datumFrom(buyerAddress, sellerAddress, "settle-deadline", "settle-ref");
    const index = Number(value("settle-index"));
    const utxos = await provider.fetchUTxOs(value("settle-tx"), index);
    const escrowUtxo = utxos.find((u) => u.input.outputIndex === index);
    if (!escrowUtxo) throw new Error("Escrow UTxO not found (already spent?)");
    const action = $<HTMLSelectElement>("settle-action").value;
    const txBuilder = new TxBuilder({ network: "preprod", provider });
    const parts =
      action === "release"
        ? releaseParts({ escrowUtxo, datum, payoutAddress: sellerAddress })
        : action === "cancel"
          ? mutualCancelParts({ escrowUtxo, datum, payoutAddress: buyerAddress })
          : timeoutRefundParts({
              escrowUtxo,
              datum,
              payoutAddress: buyerAddress,
              validFrom: slotStart(txBuilder, Date.now()),
            });
    const { tx } = await txBuilder.build(parts, { payer: wallet });
    // Partial sign: release/cancel still need the other party's signature.
    $<HTMLTextAreaElement>("signed-tx").value = await wallet.signTx(tx, true);
    log(
      action === "refund"
        ? "Signed. Submit with the co-sign button (buyer signature is enough)."
        : "Partially signed. Send the hex to the other party to co-sign + submit.",
    );
  } catch (err) {
    log(`Settle build failed: ${err instanceof Error ? err.message : err}`);
  }
});

$("settle-cosign").addEventListener("click", async () => {
  try {
    const { wallet } = requireConnected();
    const signed = await wallet.signTx(value("signed-tx"), true);
    const txHash = await wallet.submitTx(signed);
    log(`Submitted. Tx: ${txHash}`);
  } catch (err) {
    log(`Co-sign/submit failed: ${err instanceof Error ? err.message : err}`);
  }
});

void refreshWallets();
