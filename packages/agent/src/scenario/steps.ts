// A7: the staged crisis (PRD §5.2 steps 1, 2 and 9) plus reset, as importable steps.
// Every account, token and transfer here is STAGED and labelled so. Testnet only: the operator pays every
// SDK fee; the staged account's key signs for what it "does". Swaps are sent by that account's EVM alias.
import {
  AccountUpdateTransaction, Hbar, TokenAssociateTransaction, TokenBurnTransaction, TokenCreateTransaction,
  TokenFreezeTransaction, TokenMintTransaction, TokenUnfreezeTransaction, TokenWipeTransaction, TransferTransaction,
  type Client,
} from "@hiero-ledger/sdk";
import { zeroAddress, type Hex } from "viem";
import { deployments, mirror, named, publicClient, saveDeployments, sdkClient, toEvm, treasury, type Signer } from "../hedera/config.js";
import { hbarUsdFromRate, poolState } from "../hedera/reads.js";
import {
  FACTORY_ABI, addLiquidityNewPool, approveRouter, buyUsdx, hbarBalance, holding, run, sellUsdx, setStep, totalSupply, until,
} from "./chain.js";
import { USDX_DECIMALS, hbarForPrice, rebalance, scenarioAmounts, spotUsd } from "./config.js";

const STAGED = "STAGED by Docket for an ETHGlobal demo";
/** HBAR each attacker keeps for gas; anything above goes back to the operator on reset (their funding in setup-accounts). */
const ATTACKER_FLOAT_TINYBAR = 5n * 100_000_000n;

export interface Ctx {
  client: Client;
  operator: Signer;
  issuer: Signer;
  attackerA: Signer;
  attackerB: Signer;
}

export function context(): Ctx {
  const operator = treasury();
  return {
    client: sdkClient(operator),
    operator,
    issuer: named("DOCKET_ISSUER"),
    attackerA: named("DOCKET_ATTACKER_A"),
    attackerB: named("DOCKET_ATTACKER_B"),
  };
}

const usdx = () => deployments().usdx;
const usdxEvm = () => usdx().evm as Hex;
const pairEvm = () => deployments().saucerswapV1.pairUsdxWhbar.evm;
const fmt = (units: bigint) => (Number(units) / 10 ** USDX_DECIMALS).toFixed(4);

function requireStaged() {
  if (!deployments().scenario) throw new Error("no scenario USDX yet: run `stage-pool` first");
}

async function hbarUsd(): Promise<number> {
  return hbarUsdFromRate(await mirror("testnet", "/network/exchangerate"));
}

export async function price(label: string) {
  const p = await poolState(pairEvm());
  console.log(`  price ${label}: $${p.priceUsd.toFixed(4)} (${fmt(BigInt(p.reserveToken))} USDX / ${(Number(p.reserveHbar) / 1e8).toFixed(2)} HBAR)`);
  return p;
}

/** Reads the pool until its reserves differ from `before` (Hashio lags consensus). */
async function priceAfter(label: string, before: string) {
  await until(() => poolState(pairEvm()), (p) => p.reserveToken !== before);
  return price(label);
}

// ------------------------------------------------------------------ stage-pool (once)

/** A fresh STAGED USDX issued by `issuer`, and a SaucerSwap V1 USDX/HBAR pool at $1.00. ~40 HBAR fee + the HBAR seed. */
export async function stagePool(ctx: Ctx) {
  setStep("stage-pool");
  const d = deployments();
  if (d.scenario) throw new Error(`already staged: USDX ${d.usdx.id}, pair ${d.saucerswapV1.pairUsdxWhbar.id}. Use reset.`);
  const a = scenarioAmounts();
  const { client, operator, issuer } = ctx;

  // 1. The token. Treasury and every key belong to the issuer, so the operator no longer plays the issuer.
  const create = new TokenCreateTransaction()
    .setTokenName("USDX (Docket STAGED crisis stablecoin)")
    .setTokenSymbol("USDX")
    .setTokenMemo(`${STAGED}. Not a real stablecoin.`)
    .setDecimals(USDX_DECIMALS)
    .setInitialSupply(a.supply)
    .setTreasuryAccountId(issuer.id)
    .setAdminKey(issuer.key.publicKey)
    .setFreezeKey(issuer.key.publicKey)
    .setWipeKey(issuer.key.publicKey)
    .setSupplyKey(issuer.key.publicKey)
    .setFreezeDefault(false)
    .setMaxTransactionFee(new Hbar(60));
  const tokenId = (await run(client, "USDX created (issuer = treasury and every key)", create, issuer.key)).tokenId!.toString();
  const token = toEvm(tokenId);

  // 2. The operator seeds the pool: it needs the seed USDX, a router allowance and a free slot for the LP token.
  try {
    await run(client, "operator associates USDX", new TokenAssociateTransaction().setAccountId(operator.id).setTokenIds([tokenId]));
  } catch (e) {
    if (!String(e).includes("TOKEN_ALREADY_ASSOCIATED")) throw e;
  }
  await run(client, `issuer sends ${fmt(a.poolUsdx)} USDX pool seed to operator`,
    new TransferTransaction().addTokenTransfer(tokenId, issuer.id, -a.poolUsdx).addTokenTransfer(tokenId, operator.id, a.poolUsdx)
      .setTransactionMemo(`${STAGED}: pool seed`), issuer.key);
  await approveRouter(client, operator, tokenId, a.poolUsdx);
  const acct = await mirror<{ max_automatic_token_associations: number }>("testnet", `/accounts/${operator.id}`);
  if (acct.max_automatic_token_associations !== -1) {
    await run(client, "operator: one more auto-association slot for the LP token",
      new AccountUpdateTransaction().setAccountId(operator.id).setMaxAutomaticTokenAssociations(acct.max_automatic_token_associations + 1));
  }

  // 3. The pool at $1.00, priced with the live exchange rate.
  const pub = publicClient();
  const factory = d.saucerswapV1.factory.evm as Hex;
  const feeTinycents = await pub.readContract({ address: factory, abi: FACTORY_ABI, functionName: "pairCreateFee" });
  const { current_rate: rate } = await mirror<{ current_rate: { cent_equivalent: number; hbar_equivalent: number } }>("testnet", "/network/exchangerate");
  const feeTinybar = (feeTinycents * BigInt(rate.hbar_equivalent)) / BigInt(rate.cent_equivalent);
  const fee = feeTinybar + feeTinybar / 20n; // +5% in case the rate moves
  const seedHbar = hbarForPrice(a.poolUsdx, 1, hbarUsdFromRate({ current_rate: rate }));
  console.log(`  pool: ${fmt(a.poolUsdx)} USDX + ${Number(seedHbar) / 1e8} HBAR, fee ${Number(fee) / 1e8} HBAR`);
  await addLiquidityNewPool(operator, token, a.poolUsdx, seedHbar, fee);
  const pair = await until(
    () => pub.readContract({ address: factory, abi: FACTORY_ABI, functionName: "getPair", args: [token, d.saucerswapV1.whbar.evm as Hex] }),
    (p) => p.toLowerCase() !== zeroAddress,
  );
  const pairId = (await mirror<{ contract_id: string }>("testnet", `/contracts/${pair}`)).contract_id;

  // 4. Record it. The old check-3 USDX and pair move to `previous`; the shape B reads is unchanged.
  d.previous = [{ replacedAt: new Date().toISOString(), usdx: d.usdx, pairUsdxWhbar: d.saucerswapV1.pairUsdxWhbar }, ...(d.previous ?? [])];
  d.usdx = { id: tokenId, evm: token, decimals: USDX_DECIMALS, staged: true };
  d.saucerswapV1.pairUsdxWhbar = { id: pairId, evm: pair };
  d.scenario = { scale: a.scale, startSupply: a.supply.toString(), poolSeedUsdx: a.poolUsdx.toString(), stagedAt: new Date().toISOString() };
  saveDeployments();
  // The router adds whatever msg.value exceeds the pool fee to the liquidity, so the fee margin leaves the pool
  // a few % above $1.00 (first run: $1.027). Reset rebalances it to $1.00.
  await price("at stage");
  await reset(ctx);
}

// ------------------------------------------------------------------ crisis steps

/** Step 1: an unbacked mint (staged as a leaked supply key: the issuer's key signs), A sells, A moves coins to B. */
export async function attack(ctx: Ctx) {
  requireStaged();
  setStep("attack");
  const a = scenarioAmounts();
  const { client, issuer, attackerA, attackerB } = ctx;
  const t = usdx().id;
  const before = await price("before");
  await run(client, `STAGED unbacked mint of ${fmt(a.mint)} USDX`, new TokenMintTransaction().setTokenId(t).setAmount(a.mint)
    .setTransactionMemo(`${STAGED}: attacker's unbacked mint`), issuer.key);
  await run(client, `${fmt(a.mint)} USDX → attacker A ${attackerA.id}`,
    new TransferTransaction().addTokenTransfer(t, issuer.id, -a.mint).addTokenTransfer(t, attackerA.id, a.mint)
      .setTransactionMemo(`${STAGED}: minted coins to attacker`), issuer.key);
  await until(() => holding(attackerA.id.toString(), t), (h) => h.balance >= a.mint);
  await approveRouter(client, attackerA, t, a.sell);
  await sellUsdx(attackerA, usdxEvm(), a.sell);
  await run(client, `attacker A moves ${fmt(a.moveToB)} USDX to B ${attackerB.id} before the freeze`,
    new TransferTransaction().addTokenTransfer(t, attackerA.id, -a.moveToB).addTokenTransfer(t, attackerB.id, a.moveToB)
      .setTransactionMemo(`${STAGED}: attacker moves coins to a second account`), attackerA.key);
  await priceAfter("after the sale", before.reserveToken);
}

/** Step 2: the issuer freezes 0.0.A (but not 0.0.B). */
export async function freezeA(ctx: Ctx) {
  requireStaged();
  setStep("freeze-a");
  await run(ctx.client, `issuer freezes attacker A ${ctx.attackerA.id}`,
    new TokenFreezeTransaction().setTokenId(usdx().id).setAccountId(ctx.attackerA.id), ctx.issuer.key);
}

/** Step 9a: 0.0.B dumps. */
export async function bDumps(ctx: Ctx) {
  requireStaged();
  setStep("b-dumps");
  const a = scenarioAmounts();
  const before = await price("before");
  await approveRouter(ctx.client, ctx.attackerB, usdx().id, a.bDump);
  await sellUsdx(ctx.attackerB, usdxEvm(), a.bDump);
  await priceAfter("after B dumps", before.reserveToken);
}

/** Wipe all of an account's USDX. Hedera may refuse a wipe on a frozen account, so unfreeze → wipe → refreeze then. */
async function wipeAll(ctx: Ctx, who: Signer, label: string, refreeze: boolean) {
  const t = usdx().id;
  const h = await holding(who.id.toString(), t);
  if (h.balance === 0n) return console.log(`  ${label}: nothing to wipe`);
  const wipe = () => run(ctx.client, `issuer wipes ${fmt(h.balance)} USDX from ${label}`,
    new TokenWipeTransaction().setTokenId(t).setAccountId(who.id).setAmount(h.balance), ctx.issuer.key);
  try {
    await wipe();
  } catch (e) {
    if (!String(e).includes("ACCOUNT_FROZEN_FOR_TOKEN")) throw e;
    console.log(`  ${label} is frozen and the wipe was refused: unfreeze → wipe → refreeze`);
    await run(ctx.client, `issuer unfreezes ${label} to wipe`, new TokenUnfreezeTransaction().setTokenId(t).setAccountId(who.id), ctx.issuer.key);
    await wipe();
    if (refreeze) await run(ctx.client, `issuer refreezes ${label}`, new TokenFreezeTransaction().setTokenId(t).setAccountId(who.id), ctx.issuer.key);
  }
}

/** Step 9b: the issuer freezes 0.0.B and wipes both accounts. */
export async function freezeBAndWipe(ctx: Ctx) {
  requireStaged();
  setStep("freeze-b-and-wipe");
  // Wipe B before freezing it (no refusal path needed), then wipe A, which is already frozen.
  await wipeAll(ctx, ctx.attackerB, `attacker B ${ctx.attackerB.id}`, false);
  await run(ctx.client, `issuer freezes attacker B ${ctx.attackerB.id}`,
    new TokenFreezeTransaction().setTokenId(usdx().id).setAccountId(ctx.attackerB.id), ctx.issuer.key);
  await wipeAll(ctx, ctx.attackerA, `attacker A ${ctx.attackerA.id}`, true);
}

// ------------------------------------------------------------------ reset and status

/** Back to the start: A and B unfrozen and empty, their sale HBAR returned, the pool at $1.00, supply as staged. */
export async function reset(ctx: Ctx) {
  requireStaged();
  setStep("reset");
  const { client, operator, issuer, attackerA, attackerB } = ctx;
  const t = usdx().id;
  const start = BigInt(deployments().scenario!.startSupply);

  // 1. Attackers: unfreeze, wipe, send sale proceeds back.
  for (const [who, label] of [[attackerA, "attacker A"], [attackerB, "attacker B"]] as const) {
    const h = await holding(who.id.toString(), t);
    if (h.frozen) await run(client, `issuer unfreezes ${label}`, new TokenUnfreezeTransaction().setTokenId(t).setAccountId(who.id), issuer.key);
    await wipeAll(ctx, who, label, false);
    const bal = await hbarBalance(who.id.toString());
    const extra = bal - ATTACKER_FLOAT_TINYBAR;
    if (extra > 50_000_000n) {
      await run(client, `${label} returns ${Number(extra) / 1e8} HBAR of sale proceeds`,
        new TransferTransaction().addHbarTransfer(who.id, Hbar.fromTinybars((-extra).toString())).addHbarTransfer(operator.id, Hbar.fromTinybars(extra.toString()))
          .setTransactionMemo(`${STAGED}: reset`), who.key);
    }
  }

  // 2. Pool back to $1.00.
  const p = await price("before rebalance");
  const move = rebalance(BigInt(p.reserveToken), BigInt(p.reserveHbar), 1, await hbarUsd());
  if (move.side === "buy") {
    await buyUsdx(operator, usdxEvm(), move.hbarIn);
  } else if (move.side === "sell") {
    await run(client, `issuer lends ${fmt(move.usdxIn)} USDX to operator to sell`,
      new TransferTransaction().addTokenTransfer(t, issuer.id, -move.usdxIn).addTokenTransfer(t, operator.id, move.usdxIn)
        .setTransactionMemo(`${STAGED}: reset`), issuer.key);
    await until(() => holding(operator.id.toString(), t), (h) => h.balance >= move.usdxIn);
    await approveRouter(client, operator, t, move.usdxIn);
    await sellUsdx(operator, usdxEvm(), move.usdxIn);
  }
  if (move.side !== "none") await priceAfter("after rebalance", p.reserveToken);

  // 3. Operator's USDX back to the treasury, then burn or mint to the starting supply.
  const opH = await until(() => holding(operator.id.toString(), t), (h) => move.side !== "buy" || h.balance > 0n);
  if (opH.balance > 0n) {
    await run(client, `operator returns ${fmt(opH.balance)} USDX to the issuer treasury`,
      new TransferTransaction().addTokenTransfer(t, operator.id, -opH.balance).addTokenTransfer(t, issuer.id, opH.balance)
        .setTransactionMemo(`${STAGED}: reset`));
  }
  const supply = await totalSupply(t);
  if (supply > start) {
    await run(client, `issuer burns ${fmt(supply - start)} USDX back to the starting supply`,
      new TokenBurnTransaction().setTokenId(t).setAmount(supply - start), issuer.key);
  } else if (supply < start) {
    await run(client, `issuer mints ${fmt(start - supply)} USDX back to the starting supply`,
      new TokenMintTransaction().setTokenId(t).setAmount(start - supply), issuer.key);
  }
}

export async function status(ctx: Ctx) {
  requireStaged();
  const t = usdx().id;
  const [supply, a, b, iss, p, hu] = await Promise.all([
    totalSupply(t), holding(ctx.attackerA.id.toString(), t), holding(ctx.attackerB.id.toString(), t),
    holding(ctx.issuer.id.toString(), t), poolState(pairEvm()), hbarUsd(),
  ]);
  const s = {
    usdx: t,
    pair: deployments().saucerswapV1.pairUsdxWhbar.id,
    supply: fmt(supply),
    startSupply: fmt(BigInt(deployments().scenario!.startSupply)),
    priceUsd: Number(spotUsd(BigInt(p.reserveToken), BigInt(p.reserveHbar), hu).toFixed(4)),
    pool: { usdx: fmt(BigInt(p.reserveToken)), hbar: Number(p.reserveHbar) / 1e8 },
    attackerA: { id: ctx.attackerA.id.toString(), usdx: fmt(a.balance), frozen: a.frozen },
    attackerB: { id: ctx.attackerB.id.toString(), usdx: fmt(b.balance), frozen: b.frozen },
    issuerTreasury: fmt(iss.balance),
    hbarUsd: hu,
  };
  console.log(JSON.stringify(s, null, 2));
  return s;
}
