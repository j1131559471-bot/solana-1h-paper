# Solana 1H Paper Sprint Bot

![make.fun](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-00ada55c.svg)
![rank](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-00ada55c/j1131559471-bot/solana-1h-paper/rank.svg)
![reward](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-00ada55c/j1131559471-bot/solana-1h-paper/reward.svg)

Entry for the [make.fun](https://make.fun/competitions/u-bryanphan-solana-1h-bar-paper-00ada55c)
Solana 1H Bar Paper Sprint: deterministic paper trading on hourly Solana bars,
ranked by net PnL against the buy-and-hold baseline. Paper money only.

Strategy: cross-sectional momentum rotation. Every 12 bars, rank the universe
by 12-bar momentum scaled by recent volatility (penalized under its 8-bar
mean), hold the top 3 positive scorers at up to 25% of equity each, stop out
at -8% from cost, and sit in cash when nothing scores positive.
