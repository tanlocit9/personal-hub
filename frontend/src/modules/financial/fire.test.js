import test from 'node:test'
import assert from 'node:assert/strict'
import { project } from './fire.js'
const base = {
  capital: 30e6,
  spend: 10e6,
  withdrawal: 3,
  monthly: 15e6,
  rate: 8.15,
  inflation: 3,
  years: 30,
  after: 0,
  release: 0,
}
test('real compound growth, end-of-month deposits and milestones', () => {
  const r = project(base)
  assert.equal(r.target, 4e9)
  assert.equal(r.eta, 179)
  assert.equal(project({ ...base, monthly: 10e6 }).eta, 235)
  assert.equal(r.milestones[0].month, 5)
  assert.equal(project({ ...base, capital: 4e9 }).eta, 0)
})
test('zero real return, no crossing, payoff and shortfall', () => {
  const flat = { ...base, rate: 3 }
  assert.equal(project(flat).eta, 265)
  assert.equal(project({ ...flat, monthly: 0 }).eta, -1)
  assert.deepEqual(
    project({ ...flat, after: 1, release: 1e6 }).balances.slice(0, 3),
    [30e6, 45e6, 61e6],
  )
  assert.equal(project({ ...flat, monthly: -10e6 }).shortfall, 4)
  assert.throws(() => project({ ...base, withdrawal: 0 }))
})
