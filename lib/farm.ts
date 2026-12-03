// Farm plans: one concrete plan per protocol, derived from its own record (category, main
// chain, TVL, age). Six steps; every step names what it costs and how long it takes. Nothing
// here is a list of protocol names — the same templates score every row.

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

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 200;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** A rough gas budget for one transaction on the protocol's main chain. */
function gasFor(chain: string): string {
  if (chain === 'Ethereum') return 'about $12 of gas';
  if (chain === 'Bitcoin') return 'about $3 of network fees';
  return 'about $2 of gas';
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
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
  return [
    {
      text: `Open a fresh wallet that holds only the funds you plan to farm, and write its seed phrase on paper, never in a screenshot or a chat.`,
      cost: 'nothing to set up, plus gas for the first deposit',
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and ${gas}`,
      time: '15 minutes to set up',
    },
    {
      text: `Do one real action on the protocol each week — a deposit, a swap, a vote or a claim — so the wallet reads as active, not parked.`,
      cost: `${gas} a week`,
      time: '10 minutes a week',
    },
    {
      text: `Keep the position open for at least ${hold} days, so it is counted in more than one snapshot of activity.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `When the protocol announces a points page or a rewards page, open it only from the link on its own site or official account, and claim there.`,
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
