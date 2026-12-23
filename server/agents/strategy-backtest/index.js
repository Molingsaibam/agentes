export function runEmaBacktest(candles, options = {}) {
  const fastPeriod = Number(options.fastPeriod ?? 9)
  const slowPeriod = Number(options.slowPeriod ?? 21)
  const initialCapital = Number(options.initialCapital ?? 10000)
  const feeRate = Number(options.feeBps ?? 10) / 10000
  const stopLossPct = Number(options.stopLossPct ?? 0)
  const takeProfitPct = Number(options.takeProfitPct ?? 0)

  if (!Array.isArray(candles) || candles.length < slowPeriod + 2) throw new Error('Insufficient candle history')
  if (!Number.isInteger(fastPeriod) || !Number.isInteger(slowPeriod) || fastPeriod < 2 || slowPeriod <= fastPeriod) throw new Error('Invalid EMA periods')
  if (!Number.isFinite(initialCapital) || initialCapital <= 0) throw new Error('Invalid initial capital')
  if (!Number.isFinite(feeRate) || feeRate < 0 || feeRate > 0.01) throw new Error('Invalid fee')
  if (![stopLossPct, takeProfitPct].every(v => Number.isFinite(v) && v >= 0 && v < 1)) throw new Error('Invalid stop/target percentage')

  const closes = candles.map(c => Number(c.close))
  if (closes.some(v => !Number.isFinite(v) || v <= 0)) throw new Error('Invalid candle prices')
  const ema = period => {
    const alpha = 2 / (period + 1)
    const out = []
    let value = closes[0]
    closes.forEach((close, i) => {
      value = i === 0 ? close : close * alpha + value * (1 - alpha)
      out.push(value)
    })
    return out
  }
  const fast = ema(fastPeriod), slow = ema(slowPeriod)
  let cash = initialCapital, quantity = 0, entryPrice = 0, entryTime = null
  let trades = [], equityCurve = [], peak = initialCapital, maxDrawdown = 0

  const closePosition = (price, time, reason) => {
    const gross = quantity * price
    const exitFee = gross * feeRate
    const proceeds = gross - exitFee
    const entryCost = quantity * entryPrice
    const pnl = proceeds - entryCost - entryCost * feeRate
    cash += proceeds
    trades.push({ entryTime, exitTime: time, entryPrice, exitPrice: price, quantity, pnl, pnlPct: entryCost ? pnl / (entryCost * (1 + feeRate)) * 100 : 0, reason })
    quantity = 0; entryPrice = 0; entryTime = null
  }

  candles.forEach((c, i) => {
    const price = closes[i], time = c.time ?? i
    if (quantity) {
      const stop = stopLossPct > 0 && price <= entryPrice * (1 - stopLossPct)
      const target = takeProfitPct > 0 && price >= entryPrice * (1 + takeProfitPct)
      const crossDown = i > 0 && fast[i - 1] >= slow[i - 1] && fast[i] < slow[i]
      if (stop || target || crossDown) closePosition(price, time, stop ? 'stop-loss' : target ? 'take-profit' : 'ema-cross-down')
    }
    if (!quantity && i > 0 && fast[i - 1] <= slow[i - 1] && fast[i] > slow[i]) {
      const budget = cash / (1 + feeRate)
      quantity = budget / price
      entryPrice = price
      entryTime = time
      cash -= budget * (1 + feeRate)
    }
    const equity = cash + quantity * price
    peak = Math.max(peak, equity)
    const drawdown = peak ? (peak - equity) / peak : 0
    maxDrawdown = Math.max(maxDrawdown, drawdown)
    equityCurve.push({ time, equity: Number(equity.toFixed(8)) })
  })
  if (quantity) {
    closePosition(closes.at(-1), candles.at(-1).time ?? candles.length - 1, 'end-of-data')
    // Reflect the forced end-of-data exit (including its fee) in the final chart point.
    const lastPoint = equityCurve.at(-1)
    lastPoint.equity = Number(cash.toFixed(8))
    peak = Math.max(peak, cash)
    maxDrawdown = Math.max(maxDrawdown, peak ? (peak - cash) / peak : 0)
  }
  const finalEquity = cash
  const wins = trades.filter(t => t.pnl > 0)
  const losses = trades.filter(t => t.pnl < 0)
  const grossProfit = wins.reduce((s, t) => s + t.pnl, 0)
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnl, 0))
  return {
    initialCapital, finalEquity, netPnl: finalEquity - initialCapital,
    returnPct: (finalEquity / initialCapital - 1) * 100,
    trades, tradeCount: trades.length, winRate: trades.length ? wins.length / trades.length * 100 : 0,
    profitFactor: grossLoss ? grossProfit / grossLoss : grossProfit ? null : 0,
    maxDrawdownPct: maxDrawdown * 100, equityCurve,
    parameters: { fastPeriod, slowPeriod, feeBps: feeRate * 10000, stopLossPct, takeProfitPct }
  }
}
