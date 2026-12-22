import test from 'node:test'
import assert from 'node:assert/strict'
import { runEmaBacktest } from './index.js'

test('rejects invalid EMA periods', () => {
  assert.throws(() => runEmaBacktest([{ close: 1 }], { fastPeriod: 20, slowPeriod: 10 }), /Insufficient|Invalid/)
})
test('returns a finite equity curve and metrics for valid candles', () => {
  const closes = [10,9,8,9,10,12,14,13,11,9,8,10,13,15,14,12,10,8,9,12,15,17,16,14,12,10,8,9,12,15,18]
  const candles = closes.map((close, i) => ({ time: i + 1, close }))
  const result = runEmaBacktest(candles, { fastPeriod: 3, slowPeriod: 6, initialCapital: 1000, feeBps: 5 })
  assert.equal(result.equityCurve.length, candles.length)
  assert.ok(Number.isFinite(result.finalEquity))
  assert.ok(result.maxDrawdownPct >= 0 && result.maxDrawdownPct <= 100)
  assert.ok(result.trades.every(t => Number.isFinite(t.pnl)))
})
