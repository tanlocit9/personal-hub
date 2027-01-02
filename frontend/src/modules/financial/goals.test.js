import test from 'node:test'
import assert from 'node:assert/strict'
import { defaults, goalState, percentage } from './goals.js'
test('home and projections use the same actual capital and target', () => {
  const g = goalState(defaults(), true, 30e6)
  assert.equal(g.target, 4e9)
  assert.equal(g.result.target, g.target)
  assert.equal(g.result.balances[0], g.amount)
  assert.equal(g.progress, 0.0075)
  assert.equal(g.remaining, 3970e6)
})
test('no fabricated balance when NAV is unavailable, option for separate capital', () => {
  assert.equal(goalState(defaults(), true, null).progress, null)
  assert.equal(goalState(defaults(), false, 30e6).amount, null)
  const g = goalState(
    { ...defaults(), capital: '2500000000', spend: '5000000' },
    false,
    30e6,
  )
  assert.equal(g.progress, 1.25)
  assert.equal(g.remaining, 0)
  assert.equal(g.result.eta, 0)
  assert.equal(
    goalState({ ...defaults(), withdrawal: '0' }, true, 30).target,
    null,
  )
})

test('the percentage label and the progress bar use the same fraction', () => {
  assert.equal(
    percentage(goalState(defaults(), true, 44700000).progress),
    '1,12%',
  )
  assert.equal(percentage(0.0075), '0,75%')
  assert.equal(percentage(1.25), '125%')
  assert.equal(percentage(null), '—')
})
