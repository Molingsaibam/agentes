import test from 'node:test'
import assert from 'node:assert/strict'
import { runEmaBacktest } from './index.js'

const makeCandles = closes => closes.map((close, i) => ({ time: i + 1, close }))

test('rejects invalid EMA periods', () => {
  assert.throws(() => runEmaBacktest(makeCandles([1, 2, 3, 4]), { fastPeriod: 20, slowPeriod: 10 }), /Insufficient|Invalid/)
})

test('returns finite metrics for valid candles', () => {
  const closes = [10,9,8,9,10,12,14,13,11,9,8,10,13,15,14,12,10,8,9,12,15,17,16,14,12,10,8,9,12,15,18]
  const candles = makeCandles(closes)
  const result = runEmaBacktest(candles, { fastPeriod: 3, slowPeriod: 6, initialCapital: 1000, feeBps: 5 })
  assert.equal(result.equityCurve.length, candles.length)
  assert.ok(Number.isFinite(result.finalEquity))
  assert.ok(result.maxDrawdownPct >= 0 && result.maxDrawdownPct <= 100)
  assert.ok(result.trades.every(t => Number.isFinite(t.pnl)))
})

test('final equity curve point matches final equity after forced close', () => {
  const candles = makeCandles([10, 9, 8, 9, 10, 12, 14, 13, 12, 11])
  const result = runEmaBacktest(candles, { fastPeriod: 2, slowPeriod: 3, initialCapital: 1000, feeBps: 10 })
  assert.equal(result.equityCurve.at(-1).equity, Number(result.finalEquity.toFixed(8)))
})

test('rejects invalid prices and fees', () => {
  assert.throws(() => runEmaBacktest(makeCandles([1, 2, 3, 4, 5]), { fastPeriod: 2, slowPeriod: 3, feeBps: 200 }), /Invalid fee/)
  assert.throws(() => runEmaBacktest(makeCandles([1, 2, 0, 4, 5]), { fastPeriod: 2, slowPeriod: 3 }), /Invalid candle prices/)
})

test('does not create trades when no bullish EMA crossover occurs', () => {
  const result = runEmaBacktest(makeCandles([10, 9, 8, 7, 6, 5, 4, 3]), { fastPeriod: 2, slowPeriod: 4 })
  assert.equal(result.tradeCount, 0)
  assert.equal(result.finalEquity, result.initialCapital)
})
