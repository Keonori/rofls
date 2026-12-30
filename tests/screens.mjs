import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
mkdirSync('qa-output', { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROME })
try {
  const p = await browser.newPage({ isMobile: true, hasTouch: true })
  p.on('pageerror', console.error)
  p.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text())
  })
  await p.goto(process.env.URL || 'http://localhost:5173/')
  await p.waitForSelector('.logo')
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [375, 667],
    [320, 568],
    [768, 1024],
    [844, 390],
  ]) {
    await p.setViewportSize({ width, height })
    await p.evaluate(() => document.fonts.ready)
    await p.waitForTimeout(600)
    await p.screenshot({ path: 'qa-output/home' + width + '.jpg' })
  }
  await p.setViewportSize({ width: 390, height: 844 })
  for (const [i, name] of [
    'Артур',
    'Настройки',
    'Словарь',
    'Статистика',
    'Правила',
    'Войти по коду',
  ].entries()) {
    await p.getByRole('button', { name }).first().tap()
    await p.waitForTimeout(350)
    await p.screenshot({ path: 'qa-output/modal' + i + '.jpg' })
    await p.getByLabel('Закрыть').tap()
  }
} finally {
  await browser.close()
}
