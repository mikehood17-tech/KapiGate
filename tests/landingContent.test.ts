import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { API_SNIPPET, CONNECT_STEPS, LANDING_CATALOG, LANDING_FAQ } from '../src/pages/landingContent.ts'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

test('landing content: catalog has four categories', () => {
  assert.equal(LANDING_CATALOG.length, 4)
  for (const item of LANDING_CATALOG) {
    assert.ok(item.title.trim().length > 0)
    assert.ok(item.desc.trim().length > 0)
    assert.ok(item.symbol.trim().length > 0)
  }
  assert.equal(new Set(LANDING_CATALOG.map((item) => item.title)).size, LANDING_CATALOG.length)
})

test('landing content: FAQ has at least five complete questions', () => {
  assert.ok(LANDING_FAQ.length >= 5)
  for (const item of LANDING_FAQ) {
    assert.ok(item.q.trim().length > 8)
    assert.ok(item.a.trim().length > 20)
  }
  assert.equal(new Set(LANDING_FAQ.map((item) => item.q)).size, LANDING_FAQ.length)
})

test('landing content: connect steps and API snippet are present', () => {
  assert.equal(CONNECT_STEPS.length, 3)
  assert.ok(CONNECT_STEPS.some((line) => line.includes('npm')))
  assert.ok(API_SNIPPET.some((line) => line.includes('/v1/chat/completions')))
})

test('landing page has all mock sections and no legacy hero markup', () => {
  const src = fs.readFileSync(path.join(root, 'src/pages/Landing.tsx'), 'utf8')
  for (const id of ['connect', 'catalog', 'compare', 'tariffs', 'api', 'faq']) {
    assert.ok(src.includes(`id="${id}"`), `missing section #${id}`)
  }
  assert.ok(src.includes('LANDING_FAQ'), 'FAQ block should use landing content')
  assert.ok(!src.includes('lp-atmosphere'), 'old landing markup should be removed')
  assert.ok(src.includes('/brand/mark.png'), 'brand mark should be used')
})

test('app routes are preserved after visual update', () => {
  const app = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8')
  for (const route of [
    'path="/"',
    'path="/pricing"',
    'path="/login"',
    'path="/register"',
    'path="/developers"',
    'path="/docs"',
    'path="overview"',
    'path="keys"',
    'path="setup"',
    'path="usage"',
    'path="models"',
    'path="subscriptions"',
    'path="billing"',
    'path="rpm"',
    'path="playground"',
    'path="status"',
  ]) {
    assert.ok(app.includes(route), `route ${route} missing from App.tsx`)
  }
})

test('brand mark exists for KAPI key', () => {
  const mark = path.join(root, 'public/brand/mark.png')
  assert.ok(fs.existsSync(mark), 'public/brand/mark.png is missing')
  assert.ok(fs.statSync(mark).size > 1000, 'brand mark looks empty')
})
