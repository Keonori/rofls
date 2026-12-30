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
    if (!manual) {
      for (let mode = 1; mode <= 3; mode++) {
        await b.evaluate((i) => room.action('mode', i), mode)
        await a.waitForFunction((i) => room.game.mode === i, mode)
        await b.waitForFunction((i) => room.game.mode === i, mode)
      }
    }
    await both(() => room.action('ready'))
    await wait(() => room.game.phase === 'play')
    assert.deepEqual(...(await both(() => room.game.options)))
    // Simulate Safari hiding one tab without disconnecting the network.
    await b.evaluate(() => {
      Object.defineProperty(document, 'hidden', {
        value: true,
        configurable: true,
      })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await wait(() => !room.active)
    const remaining = await a.evaluate(() => room.game.left)
    await a.waitForTimeout(1400)
    assert.equal(await a.evaluate(() => room.game.left), remaining)
    await b.evaluate(() => {
      delete document.hidden
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await wait(() => room.active)
    await a.waitForFunction((ms) => room.game.left < ms, remaining)
    console.log('pause/resume OK')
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
      await a.reload()
      await a.waitForFunction(() => window.create)
      await a.evaluate(async () => {
        const { Room, saved } = await import('/src/network.ts')
        const rows = (await import('/src/a1.json')).default
        window.room = new Room(
          true,
          '',
          0,
          [rows, rows, rows],
          () => {},
          false,
          saved(),
        )
      })
      await wait(() => room.active)
      assert.deepEqual(...(await both(() => room.game.players)))
      console.log('host reload OK')
    }
    await both(() => room.destroy())
  }
} finally {
  await browser.close()
}
