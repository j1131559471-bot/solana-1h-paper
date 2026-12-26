// Solana 1H paper sprint bot: cross-sectional momentum rotation, long only.
//
// Every 12 bars, rank the universe by 12-bar momentum divided by recent
// volatility (with a penalty when price is under its 8-bar mean), hold the
// top 3 with positive score at up to 25% of equity each, sell anything that
// drops out, and stop out any position 8% under cost on any bar. Cash is a
// position: in a falling tape nothing scores positive and the bot sits out,
// which is how it beats buy-and-hold. Deterministic: no clock, no random.

import { runBars, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

const LOOKBACK = 12;
const REBALANCE_EVERY = 12;
const TOP_K = 3;
const STOP = 0.08;
const TARGET_WEIGHT = 0.25; // per-position cap: 25% of equity (harness max_weight_bps)
const REBALANCE_BAND = 0.02; // only top up when >2% of equity under target, avoids churn
const MAX_SLIPPAGE_BPS = 100;
const MEAN_PENALTY = 0.05; // score penalty when price is under its 8-bar mean
const VOL_FLOOR = 0.01; // floor term in the volatility denominator, avoids blow-ups on flat series

const closes = new Map<string, number[]>();
let bar = 0;

await runBars({
  onBatch(state, batch) {
    for (const b of batch.bars) {
      const list = closes.get(b.symbol) ?? [];
      list.push(Number(b.c));
      closes.set(b.symbol, list);
    }
    const orders: (SellInput | BuyInput)[] = [];
    if (state.warmingUp) return orders;
    const thisBar = bar++;

    // Stop-loss on any bar.
    const stopping = new Set<string>();
    for (const [symbol, held] of state.positions) {
      const value = state.value(symbol, held.qty);
      if (Number(value) < Number(held.cost) * (1 - STOP)) {
        orders.push({ side: 'sell', symbol, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
        stopping.add(symbol);
      }
    }
    if (thisBar % REBALANCE_EVERY !== 0) return orders;

    // Score and rank.
    const scores = new Map<string, number>();
    for (const { symbol } of state.hello.symbols) {
      const cl = closes.get(symbol) ?? [];
      if (cl.length < 3) continue;
      const lb = Math.min(LOOKBACK, cl.length - 1);
      let mom = cl[cl.length - 1]! / cl[cl.length - 1 - lb]! - 1;
      if (cl.length >= 8) {
        const mean8 = cl.slice(-8).reduce((a, x) => a + x, 0) / 8;
        if (cl[cl.length - 1]! < mean8) mom -= MEAN_PENALTY;
      }
      if (cl.length > 6) {
        const rets: number[] = [];
        for (let j = Math.max(1, cl.length - 12); j < cl.length; j++) {
          rets.push(Math.log(cl[j]! / cl[j - 1]!));
        }
        const vol = Math.sqrt(rets.reduce((a, r) => a + r * r, 0) / rets.length);
        mom = mom / (vol * 10 + VOL_FLOOR);
      }
      scores.set(symbol, mom);
    }
    const ranked = [...scores.keys()].sort((a, b) => scores.get(b)! - scores.get(a)!);
    const target = ranked.slice(0, TOP_K).filter((s) => scores.get(s)! > 0);
    const targetSet = new Set(target);

    for (const [symbol, held] of state.positions) {
      if (!targetSet.has(symbol) && !stopping.has(symbol)) {
        orders.push({ side: 'sell', symbol, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
      }
    }
    const equity = Number(state.equity);
    let cash = Number(state.cash);
    for (const symbol of target) {
      if (orders.length >= state.hello.caps.max_orders_per_bar) break;
      const held = state.positions.get(symbol);
      const current = held ? Number(state.value(symbol, held.qty)) : 0;
      const want = equity * TARGET_WEIGHT;
      const diff = want - current;
      if (diff > equity * REBALANCE_BAND && cash > 0) {
        const spend = Math.min(diff, cash);
        if (spend >= Number(state.hello.fees.min_notional_quote_units)) {
          orders.push({
            side: 'buy',
            symbol,
            notional_quote_units: BigInt(Math.floor(spend)),
            max_slippage_bps: MAX_SLIPPAGE_BPS,
          });
          cash -= spend;
        }
      }
    }
    return orders.slice(0, state.hello.caps.max_orders_per_bar);
  },
});
