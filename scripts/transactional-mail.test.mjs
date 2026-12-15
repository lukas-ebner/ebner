// Run after npm run build. Exercise the compiled handlers with no network or CRM.
import assert from 'node:assert/strict'
import { test, mock, beforeEach } from 'node:test'
import { EventEmitter } from 'node:events'
import { AsyncLocalStorage } from 'node:async_hooks'
import { createRequire } from 'node:module'
import fs from 'node:fs/promises'
import cp from 'node:child_process'

globalThis.AsyncLocalStorage = AsyncLocalStorage
const load = createRequire(import.meta.url)
const { NextRequest } = load('next/server')

delete process.env.LEADTIME_API_TOKEN
delete process.env.LEADTIME_EBNER_PAT
process.env.LEADMAGNET_SECRET = 'test-fixture'
process.env.SCALEWAY_TEM_PROJECT_ID = 'test-project'
process.env.SCALEWAY_TEM_SECRET_KEY = 'test-key'
const writes = mock.method(fs, 'writeFile', async () => {})
mock.method(cp, 'spawn', () => Object.assign(new EventEmitter(), { unref() {} }))
const route = name => load('../.next/server/app/api/' + name + '/route.js').routeModule.userland
const contact = route('contact')
const ebook = route('ebook')
const signup = route('unverzichtbar/signup')
const confirm = route('unverzichtbar/confirm')
const email = 'reader@example.org'
let testClient = 0
const post = handler => handler.POST(new NextRequest('https://example.org/', {
  method: 'POST',
  headers: { 'x-forwarded-for': `192.0.2.${++testClient}` },
  body: JSON.stringify({ email, name: 'Test', company: 'Test', formStartedAt: Date.now() - 5000 }),
}))
let requests, reply
beforeEach(() => {
  writes.mock.resetCalls()
  requests = []
  reply = () => Response.json({ emails: [{ id: 'test-id' }] })
  global.fetch = async (url, init) => {
    assert.equal(url, 'https://api.scaleway.com/transactional-email/v1alpha1/regions/fr-par/emails')
    assert.equal(init.headers['X-Auth-Token'], 'test-key')
    const body = JSON.parse(init.body)
    assert.equal(body.project_id, 'test-project')
    assert.equal(body.from.email, 'lukas@lukasebner.de')
    requests.push(body)
    return reply()
  }
})
test('contact notification stays internal', async () => {
  assert.equal((await post(contact)).status, 200)
  assert.deepEqual(requests[0].to, [{ email: 'lukas@lukasebner.de' }])
  assert.ok(requests[0].text.includes(email))
  assert.equal(writes.mock.callCount(), 1)
})
test('requested report is available in both mail parts', async () => {
  assert.equal((await post(ebook)).status, 200)
  assert.deepEqual(requests[0].to, [{ email }])
  for (const part of [requests[0].text, requests[0].html]) {
    assert.match(part, /images\/ebook\/ebook\.pdf/)
    assert.doesNotMatch(part, /erstgespraech|Freiheitstest/)
  }
})
async function confirmation() {
  assert.equal((await post(signup)).status, 200)
  const url = requests[0].text.match(/https:\/\/[^\s]+\/confirm\?token=[^\s]+/)[0]
  assert.ok(requests[0].html.includes(url))
  return new NextRequest(url)
}
test('signed confirmation delivers all three formats to the same reader', async () => {
  const request = await confirmation()
  assert.match((await confirm.GET(request)).headers.get('location'), /unverzichtbar\/danke$/)
  assert.equal(requests.length, 2)
  for (const body of requests) assert.deepEqual(body.to, [{ email }])
  for (const part of [requests[1].html, requests[1].text]) {
    for (const ext of ['epub', 'pdf', 'm4b']) assert.ok(part.includes('unverzichtbar.' + ext + '?token='))
  }
})
test('failed download delivery does not show success', async () => {
  const request = await confirmation()
  reply = () => new Response(null, { status: 403 })
  assert.equal((await confirm.GET(request)).status, 502)
})
test('rejected contact mail does not start enrichment', async () => {
  reply = () => new Response(null, { status: 429 })
  assert.equal((await post(contact)).status, 502)
  assert.equal(writes.mock.callCount(), 0)
})
test('success without message id is rejected', async () => {
  reply = () => Response.json({ emails: [] })
  assert.equal((await post(ebook)).status, 502)
  assert.equal(writes.mock.callCount(), 0)
})
test('missing configuration sends nothing', async () => {
  delete process.env.SCALEWAY_TEM_SECRET_KEY
  try {
    assert.equal((await post(signup)).status, 500)
    assert.equal(requests.length, 0)
  } finally {
    process.env.SCALEWAY_TEM_SECRET_KEY = 'test-key'
  }
})
