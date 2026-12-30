import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
const db = ['a1', 'a2', 'b1'].flatMap((k) =>
  JSON.parse(readFileSync('src/' + k + '.json')),
)
mkdirSync('qa-output', { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ['--disable-features=WebRtcHideLocalIpsWithMdns'],
})
const errors = []
const url = process.env.URL || 'http://localhost:5173/'
const pages = await Promise.all(
  [390, 375].map(async (width) => {
    const page = await browser.newPage({
      viewport: { width, height: width === 390 ? 844 : 667 },
      isMobile: true,
      hasTouch: true,
    })
    page.setDefaultTimeout(22000)
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('requestfailed', (q) =>
      console.log(
        'request failed:',
        q.url().split('?')[0],
        q.failure()?.errorText,
      ),
    )
    page.on('response', (res) => {
      if (res.status() >= 400 && !res.url().includes('favicon'))
        errors.push([res.status(), res.url().split('?')[0]])
    })
    await page.goto(url)
    return page
  }),
)
const [a, b] = pages
const both = (fn) => Promise.all(pages.map(fn))
const tap = (p, t) => p.getByRole('button', { name: t, exact: true }).tap()
const wait = async (selector) => both((p) => p.waitForSelector(selector))
const shot = async (label) => {
  await a.waitForTimeout(500)
  await both(async (p, i) => {
    const overflow = await p.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    )
    assert.equal(overflow, false)
    await p.screenshot({
      path: 'qa-output/' + label + i + '.jpg',
      fullPage: true,
    })
  })
}
const same = async (selector) => {
  const [x, y] = await both((p) => p.locator(selector).allTextContents())
  assert.deepEqual(x, y)
  return x
}
try {
  await wait('.logo')
  await tap(a, 'Создать комнату')
  const code = await a.locator('.code span').innerText()
  await tap(b, 'Войти по коду')
  await b.locator('.join').fill(code)
  await tap(b, 'Подключиться')
  await wait('.lobby .big')
  console.log('Room and handshake OK')
  await tap(a, 'Блиц')
  await b
    .locator('.modes [aria-pressed=true]')
    .filter({ hasText: 'Блиц' })
    .waitFor()
  await tap(b, 'A2')
  await a
    .locator('.levels [aria-pressed=true]')
    .filter({ hasText: 'A2' })
    .waitFor()
  await shot('lobby')
  await both((p) => tap(p, 'Я готов!'))
  await wait('.answers')
  if (process.env.RELOAD) {
    await b.reload()
    await b.waitForSelector('.battle')
    await b.locator('.shade').waitFor({ state: 'hidden' })
    await wait('.signal:has-text("мс")')
    console.log('recovered after reload')
  }
  for (let n = 0; n < 12; n++) {
    await a.waitForSelector('.answers,.end.pane')
    if (await a.locator('.end.pane').count()) break
    await wait('.answers')
    const [prompt] = await same('.paper h2')
    const row = db.find((q) => q[2] === prompt)
    assert.ok(row, prompt)
    const options = await same('.answers button')
    const k = options.findIndex((s) => s.slice(1) === row[3])
    assert.ok(k >= 0)
    await same('.hp span')
    const times = await both((p) => p.locator('.clock b').innerText())
    assert.ok(Math.abs(+times[0] - times[1]) <= 1)
    if (n === 0) {
      await both((p) => p.locator('.skills button').first().tap())
      await shot('battle')
    }
    await both((p, i) =>
      p
        .locator('.answers button')
        .nth((k + i) % options.length)
        .tap(),
    )
    await wait('div.reveal')
    await same('.result')
    const hp = await same('.hp span')
    console.log('round', n + 1, hp)
    if (n === 0) await shot('reveal')
    await a.locator('div.reveal').waitFor({ state: 'hidden' })
    if (await a.locator('.end.pane').count()) break
  }
  await wait('.end.pane')
  await same('.stat')
  await shot('end')
  await both((p) => p.locator('.end.pane .big').tap())
  await wait('.lobby .big')
  console.log('Rematch lobby OK')
  await tap(a, 'Party Mode')
  await b
    .locator('.modes [aria-pressed=true]')
    .filter({ hasText: 'Party' })
    .waitFor()
  await both((p) => tap(p, 'Я готов!'))
  await wait('.paper')
  await same('.paper h2')
  await shot('party')
  assert.deepEqual(errors, [])
  console.log('PASS', url)
} catch (err) {
  console.error(errors)
  await both(async (p) =>
    console.error((await p.locator('body').innerText()).slice(0, 480)),
  )
  await shot('failure')
  throw err
} finally {
  await browser.close()
}
