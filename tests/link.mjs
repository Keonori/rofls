import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: [
    '--allow-loopback-in-peer-connection',
    '--no-sandbox',
    '--disable-features=WebRtcHideLocalIpsWithMdns',
  ],
})
try {
  const [a, b] = await Promise.all(
    [1, 2].map(async () => {
      const p = await browser.newPage()
      p.on('pageerror', console.error)
      p.on('console', (m) => {
        if (m.type() === 'error') console.error(m.text())
      })
      await p.goto('http://localhost:5173/tests/harness.html')
      await p.waitForFunction(() => window.create)
      return p
    }),
  )
  for (const manual of [false, true]) {
    const code = await a.evaluate((m) => create(true, '', m), manual)
    await a.waitForFunction(
      (m) => (m ? room.localText : room.peer.open),
      manual,
    )
    await b.evaluate(([code, m]) => create(false, code, m), [code, manual])
    if (manual) {
      await b.evaluate(
        (k) => room.direct(k),
        await a.evaluate(() => room.localText),
      )
      await b.waitForFunction(() => room.localText)
      await a.evaluate(
        (k) => room.direct(k),
        await b.evaluate(() => room.localText),
      )
    }
    const ps = [a, b],
      both = (fn) => Promise.all(ps.map((p) => p.evaluate(fn))),
      wait = (fn) =>
        Promise.all(
          ps.map((p) => p.waitForFunction(fn, null, { timeout: 15000 })),
        )
    await wait(() => room.active)
    await both(() => room.action('ready'))
    await wait(() => room.game.phase === 'play')
    assert.deepEqual(...(await both(() => room.game.options)))
    await both(() => room.action('answer', 'test'))
    await wait(() => room.game.phase === 'reveal')
    assert.deepEqual(...(await both(() => room.game.players)))
    console.log(
      manual ? 'direct' : 'peer',
      code,
      await both(() => [room.detail, room.rtt, room.game.left]),
    )
    if (!manual) {
      await b.evaluate(() => room.wire.close())
      await a.waitForFunction(() => !room.active)
      await wait(() => room.active)
      assert.deepEqual(...(await both(() => room.game.players)))
      console.log('reconnected')
    }
    await both(() => room.destroy())
  }
} finally {
  await browser.close()
}
