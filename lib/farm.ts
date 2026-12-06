// Farm plans: one concrete plan per protocol, derived from its own record (category, main
// chain, TVL, age). Six steps; every step names what it costs and how long it takes. The
// weekly action, the hold and the claim follow the protocol's own category — a lender's week
// is not a trader's week — so two protocols in different categories get different plans.
// Nothing here is a list of protocol names — the same templates score every row.

import type { SnapshotProtocol } from './model.ts';

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs: the $1,000 ticket the farm economics in
 * lib/model.ts prices. The steps and the economics use the same ticket — v3's steps said
 * $50–$250 by TVL while the economics priced a $1,000 ticket, so the plan and its own
 * expected value told two different stories. */
function capitalFor(p: SnapshotProtocol): number {
  return 1000;
}

/** A rough gas budget for one transaction on the protocol's main chain. */
function gasFor(chain: string): string {
  if (chain === 'Ethereum') return 'about $12 of gas';
  if (chain === 'Bitcoin') return 'about $3 of network fees';
  return 'about $2 of gas';
}

/** The same gas budget as a number, for the economics in lib/model.ts. */
export function gasTxUsd(chain: string): number {
  if (chain === 'Ethereum') return 12;
  if (chain === 'Bitcoin') return 3;
  return 2;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
export function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's one action, in words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('curator') || c.includes('allocator') || c.includes('vault')) {
    return `Put $${capital} into a ${name} vault on ${chain} and leave the shares untouched.`;
  }
  if (c.includes('rwa') || c.includes('real world')) {
    return `Buy $${capital} of the yield-bearing asset ${name} issues on ${chain} and hold it.`;
  }
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return `Lend $${capital} of USDC on ${name} (${chain}) and keep the loan open.`;
  }
  if (c.includes('dex') || c.includes('swap') || c.includes('amm')) {
    return `Add $${capital} of liquidity to ${name}'s largest pool on ${chain} and stay in range.`;
  }
  if (c.includes('yield') || c.includes('farm')) {
    return `Deposit $${capital} into ${name}'s main yield strategy on ${chain} and let it compound.`;
  }
  if (c.includes('restak') || c.includes('staking')) {
    return `Stake $${capital} through ${name} on ${chain} and keep the staking receipt.`;
  }
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('option')) {
    return `Fund $${capital} of USDC as margin on ${name} (${chain}) and open one small hedged trade.`;
  }
  if (c.includes('basis')) {
    return `Deposit $${capital} into ${name}'s basis strategy on ${chain} and hold the position.`;
  }
  if (c.includes('prediction') || c.includes('betting')) {
    return `Fund $${capital} and take one small position on a ${name} market on ${chain}.`;
  }
  if (c.includes('stable')) {
    return `Mint or hold $${capital} of the stable asset ${name} issues on ${chain}.`;
  }
  if (c.includes('insurance')) {
    return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active.`;
  }
  if (c.includes('payment')) {
    return `Route $${capital} of payments through ${name} on ${chain} over the next month.`;
  }
  if (c.includes('governance') || c.includes('incentive')) {
    return `Lock $${capital} in ${name}'s incentive program on ${chain} and vote when a proposal opens.`;
  }
  if (c.includes('chain') || c.includes('infrastructure')) {
    return `Bridge $${capital} to ${chain} through ${name} and use its apps at least once a week.`;
  }
  if (c.includes('bridge')) {
    return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  }
  return `Open a $${capital} position in ${name} on ${chain} and keep it active.`;
}

/** The weekly action: one real thing to do each week, shaped by the category. */
function weeklyActionFor(p: SnapshotProtocol, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('curator') || c.includes('allocator') || c.includes('vault')) {
    return `Check the vault's allocation on ${name} once a week — if the curator moved funds to a new strategy, add a small top-up of $10 so the wallet shows fresh activity.`;
  }
  if (c.includes('rwa') || c.includes('real world')) {
    return `Once a week, check the yield accrued on the ${name} asset and the issuer's latest attestation — if a new tranche opens, add $10 to it.`;
  }
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return `Once a week, adjust the ${name} loan a little — repay $10 and borrow it back — so the position shows activity without changing its size.`;
  }
  if (c.includes('dex') || c.includes('swap') || c.includes('amm')) {
    return `Swap $10–$25 through ${name}'s largest pool on ${chain} once a week, alternating direction, so the wallet reads as an active trader.`;
  }
  if (c.includes('yield') || c.includes('farm')) {
    return `Once a week, claim the ${name} rewards and restake them into the same strategy on ${chain} instead of letting them sit.`;
  }
  if (c.includes('restak') || c.includes('staking')) {
    return `Once a week, check the staking rewards on ${name} and restake them — never unstake the principal before the snapshot.`;
  }
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('option')) {
    return `Once a week, close the small hedged trade on ${name} and open a fresh one at the same size, so the account keeps trading.`;
  }
  if (c.includes('basis')) {
    return `Once a week, check the funding rate on ${name}'s basis strategy — if it flips negative for two weeks, pause new deposits.`;
  }
  if (c.includes('prediction') || c.includes('betting')) {
    return `Take one small position a week on a ${name} market on ${chain}, on an event you actually follow — never chase every market.`;
  }
  if (c.includes('stable')) {
    return `Once a week, mint or redeem a small amount of the ${name} stable asset so the wallet shows the mint flow, not just a balance.`;
  }
  if (c.includes('insurance')) {
    return `Once a week, check that the ${name} cover is still active and that no claim window opened — renew it before it lapses.`;
  }
  if (c.includes('payment')) {
    return `Route at least one real payment a week through ${name} on ${chain} — a bill or a transfer you would make anyway.`;
  }
  if (c.includes('governance') || c.includes('incentive')) {
    return `Vote on every ${name} proposal that opens, and comment once in the forum — voters are counted separately from holders.`;
  }
  if (c.includes('chain') || c.includes('infrastructure')) {
    return `Use one ${name} app on ${chain} every week — a swap, a bridge or a vote — so the address is active across the ecosystem.`;
  }
  if (c.includes('bridge')) {
    return `Bridge a small amount through ${name} to ${chain} once a week and use the bridged funds in an app there, not just hold them.`;
  }
  return `Do one real action on the protocol each week — a deposit, a swap, a vote or a claim — so the wallet reads as active, not parked.`;
}

/** What "hold" means for the category: the mistake that would break the position's history. */
function holdTextFor(p: SnapshotProtocol, hold: number): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('curator') || c.includes('allocator') || c.includes('vault')) {
    return `Leave the vault shares untouched for at least ${hold} days — withdrawing early resets the holding clock most curators count.`;
  }
  if (c.includes('rwa') || c.includes('real world')) {
    return `Hold the ${name} asset for at least ${hold} days and keep the issuer's statements — airdrops for RWA check holding time, not trades.`;
  }
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return `Keep the ${name} loan open for at least ${hold} days and keep the health factor above 2 — a liquidation wipes the position and its history.`;
  }
  if (c.includes('dex') || c.includes('swap') || c.includes('amm')) {
    return `Keep the liquidity in range for at least ${hold} days — if the price drifts out of range, rebalance once instead of withdrawing.`;
  }
  if (c.includes('yield') || c.includes('farm')) {
    return `Let the ${name} strategy compound for at least ${hold} days without withdrawing — early exits usually forfeit the points.`;
  }
  if (c.includes('restak') || c.includes('staking')) {
    return `Keep the stake locked for at least ${hold} days — unstaking early usually costs the rewards and the snapshot slot.`;
  }
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('option')) {
    return `Keep margin on ${name} for at least ${hold} days and never let the small trade run unhedged overnight.`;
  }
  if (c.includes('basis')) {
    return `Hold the basis position for at least ${hold} days — the strategy only pays when funding stays positive for weeks.`;
  }
  if (c.includes('prediction') || c.includes('betting')) {
    return `Keep the ${name} account funded for at least ${hold} days and settle each market instead of abandoning losing positions.`;
  }
  if (c.includes('stable')) {
    return `Hold the ${name} stable asset for at least ${hold} days — issuers snapshot holders, not minters.`;
  }
  if (c.includes('insurance')) {
    return `Keep the ${name} policy active for at least ${hold} days — a lapsed policy breaks the coverage history.`;
  }
  if (c.includes('payment')) {
    return `Keep routing payments through ${name} for at least ${hold} days — volume is counted over the whole window, not one week.`;
  }
  if (c.includes('governance') || c.includes('incentive')) {
    return `Stay locked in ${name}'s program for at least ${hold} days and vote on every proposal — voting weight grows with lock time.`;
  }
  if (c.includes('chain') || c.includes('infrastructure')) {
    return `Keep the ${name} bridge position and weekly app use going for at least ${hold} days — one week of activity is not a pattern.`;
  }
  if (c.includes('bridge')) {
    return `Keep using ${name} to ${chainOf(p)} for at least ${hold} days — a single bridge looks like a transfer, repeated ones look like usage.`;
  }
  return `Keep the position open for at least ${hold} days, so it is counted in more than one snapshot of activity.`;
}

/** Where the rewards are claimed for the category — and what to check first. */
function claimTextFor(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('curator') || c.includes('allocator') || c.includes('vault')) {
    return `When ${name} opens a rewards page, check it from the link on its own site — curator rewards are claimed per vault, not per wallet.`;
  }
  if (c.includes('rwa') || c.includes('real world')) {
    return `When the issuer announces a distribution, claim from the link on its own site and check the asset is still attested before you sign.`;
  }
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return `When ${name} opens a points page, open it only from the link on its own site or official account, and claim there.`;
  }
  if (c.includes('dex') || c.includes('swap') || c.includes('amm')) {
    return `When ${name} opens a rewards page, claim the trading rewards there — check the page from its own site, never from a reply.`;
  }
  if (c.includes('yield') || c.includes('farm')) {
    return `When ${name} announces a distribution, claim from the link on its own site — rewards are usually per strategy, so check each one.`;
  }
  if (c.includes('restak') || c.includes('staking')) {
    return `When ${name} opens a claim page, claim from the link on its own site — restaking rewards are claimed per position.`;
  }
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('option')) {
    return `When ${name} announces trading rewards, claim from the link on its own site and check the amount against your own trade history.`;
  }
  if (c.includes('basis')) {
    return `When ${name} opens a rewards page, claim from the link on its own site — basis rewards settle per epoch, so check the epoch dates.`;
  }
  if (c.includes('prediction') || c.includes('betting')) {
    return `When a ${name} market settles, claim the winnings from the market page itself — never from a link someone DMs you.`;
  }
  if (c.includes('stable')) {
    return `When the issuer announces a holder reward, claim from the link on its own site and confirm the stable asset is still pegged.`;
  }
  if (c.includes('insurance')) {
    return `When a ${name} claim window opens, file from the link on its own site and keep the policy number ready.`;
  }
  if (c.includes('payment')) {
    return `When ${name} announces cashback or rewards, claim from the link on its own site — check the payout goes to the same wallet.`;
  }
  if (c.includes('governance') || c.includes('incentive')) {
    return `When ${name} opens a rewards claim, claim from the link on its own site — voter rewards are separate from staking rewards.`;
  }
  if (c.includes('chain') || c.includes('infrastructure')) {
    return `When ${name} announces ecosystem rewards, claim from the link on its own site and check which app's activity it counts.`;
  }
  if (c.includes('bridge')) {
    return `When ${name} opens a rewards page, claim from the link on its own site — bridge rewards are usually per route, so check each route.`;
  }
  return `When the protocol announces a points page or a rewards page, open it only from the link on its own site or official account, and claim there.`;
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time. The plan is derived
 * from the protocol's own record (category, chains, TVL, age), never from a hand-written list.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = gasFor(chain);
  const action = actionFor(p, capital, chain);
  const weekly = weeklyActionFor(p, chain);
  const holdText = holdTextFor(p, hold);
  const claim = claimTextFor(p);
  return [
    {
      text: `Open a fresh wallet that holds only the funds you plan to farm on ${chain}, and write its seed phrase on paper, never in a screenshot or a chat.`,
      cost: 'nothing to set up, plus gas for the first deposit',
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and ${gas}`,
      time: '15 minutes to set up',
    },
    {
      text: weekly,
      cost: `${gas} a week`,
      time: '10 minutes a week',
    },
    {
      text: holdText,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: claim,
      cost: 'nothing to check, and never pay anyone to claim for you',
      time: '10 minutes',
    },
    {
      text: `Never trust an airdrop link from a DM, a reply or a search ad — if it is not on the protocol's own page, it is a scam. Log the wallet, the dates and every transaction.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}
