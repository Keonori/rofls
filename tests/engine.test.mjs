import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  act,
  epoch,
  levels,
  lobby,
  modes,
  normalize,
  question,
  tick,
} from '../src/engine.ts'

const bank = ['a1', 'a2', 'b1'].map((level) =>
  JSON.parse(
    readFileSync(new URL(`../src/${level}.json`, import.meta.url), 'utf8'),
  ),
)
const roundLimits = [24, 12, 21, 20]
const revealDuration = 6500

function action(game, player, op, value, db = bank) {
  return act(game, player, { op, value, epoch: epoch(game) }, db)
}

function startMatch(mode = 0, level = 0, db = bank) {
  const game = lobby(0)
  assert.equal(action(game, 0, 'mode', mode, db), true)
  assert.equal(action(game, 0, 'level', level, db), true)
  assert.equal(action(game, 0, 'ready', undefined, db), true)
  assert.equal(game.phase, 'lobby')
  assert.equal(action(game, 1, 'ready', undefined, db), true)
  assert.equal(game.phase, 'play')
  return game
}

function rightAnswer(game, db = bank) {
  return question(game, db)[3].split('|')[0]
}

function advanceReveal(game, db = bank) {
  assert.equal(game.phase, 'reveal')
  assert.equal(game.left, revealDuration)
  assert.equal(tick(game, revealDuration, db), true)
}

function bankOfKind(kind) {
  const row = bank[0].find(([rowKind]) => rowKind === kind)
  assert.ok(row)
  return bank.map(() => Array.from({ length: 24 }, () => row))
}

for (const [mode, modeName] of modes.entries()) {
  for (const [level, levelName] of levels.entries()) {
    test(`${modeName} · ${levelName} заканчивает матч по итогам всей колоды`, () => {
      const game = startMatch(mode, level)
      assert.equal(game.deck.length, roundLimits[mode])
      assert.equal(
        new Set(game.deck.map((pair) => pair.join('/'))).size,
        game.deck.length,
      )
      let previousKind

      for (const [round, [questionLevel]] of game.deck.entries()) {
        assert.equal(game.phase, 'play')
        assert.equal(game.round, round)
        const [kind, , prompt, answer] = question(game, bank)
        if (mode === 2) {
          const firstLevel = level === 3 ? 0 : level
          assert.equal(
            questionLevel,
            Math.min(2, firstLevel + Math.floor(round / 7)),
          )
          if (round === 4 || round === 11) {
            for (const player of [0, 1]) {
              assert.equal(action(game, player, 'skill', 1), true)
            }
          }
        } else if (level !== 3) {
          assert.equal(questionLevel, level)
        }

        if (mode === 1) {
          assert.ok(kind === 'pick' || kind === 'bool')
          assert.ok(prompt.length < 65)
          assert.equal(game.duration, 8000)
        }
        if (mode === 3) {
          assert.notEqual(kind, previousKind)
          assert.ok(game.effect >= 1 && game.effect <= 4)
        }
        if (kind === 'order') {
          const words = answer.split(/\s+/)
          assert.notDeepEqual(game.options, words)
          assert.deepEqual([...game.options].sort(), words.sort())
        }
        if (kind === 'type') assert.deepEqual(game.options, [])
        previousKind = kind

        assert.equal(tick(game, game.duration, bank), true)
        assert.equal(game.players[0].ok, false)
        assert.equal(game.players[1].ok, false)
        assert.equal(game.over, round === game.deck.length - 1)
        advanceReveal(game)
      }

      assert.equal(game.phase, 'end')
      assert.equal(game.winner, -1)
      assert.equal(game.players[0].hp, game.players[1].hp)
      assert.ok(game.players[0].hp > 0)
    })
  }
}

test('повторный ответ, устаревшие действия и повторная готовность отклоняются', () => {
  const game = lobby(0)
  assert.equal(action(game, 0, 'ready'), true)
  assert.equal(action(game, 0, 'ready'), false)
  assert.equal(action(game, 1, 'level', 1), true)
  assert.equal(game.players[0].ready, false)
  assert.equal(action(game, 0, 'ready'), true)
  assert.equal(action(game, 1, 'ready'), true)
  const oldEpoch = epoch(game)
  const answer = rightAnswer(game)

  assert.equal(action(game, 0, 'answer', answer), true)
  const revision = game.revision
  assert.equal(action(game, 0, 'answer', 'другой ответ'), false)
  assert.equal(action(game, 0, 'skill', 2), false)
  assert.equal(game.revision, revision)
  assert.equal(game.players[0].answer, answer)
  assert.equal(action(game, 1, 'answer', answer), true)
  advanceReveal(game)

  assert.equal(
    act(game, 1, { op: 'answer', value: answer, epoch: oldEpoch }, bank),
    false,
  )
  assert.equal(game.players[1].time, -1)
})

test('таймер фиксирует оставшееся время и раскрывает результат по истечении срока', () => {
  const game = startMatch()
  const expiredEpoch = epoch(game)
  assert.equal(tick(game, game.duration - 1, bank), false)
  assert.equal(game.left, 1)
  assert.equal(action(game, 0, 'answer', rightAnswer(game)), true)
  assert.equal(game.players[0].time, game.duration - 1)
  assert.equal(tick(game, 1, bank), true)
  assert.equal(game.phase, 'reveal')
  assert.equal(game.players[0].ok, true)
  assert.equal(game.players[1].time, -1)
  assert.equal(game.players[1].ok, false)
  assert.equal(
    act(
      game,
      1,
      { op: 'answer', value: rightAnswer(game), epoch: expiredEpoch },
      bank,
    ),
    false,
  )
  assert.equal(tick(game, revealDuration - 1, bank), false)
  assert.equal(game.left, 1)
  assert.equal(tick(game, 1, bank), true)
  assert.equal(game.phase, 'play')
  assert.equal(game.round, 1)
  assert.equal(game.left, game.duration)
})

test('два быстрых верных ответа одновременно начисляют очки и уменьшают HP', () => {
  const game = startMatch()
  const answer = rightAnswer(game)
  assert.equal(action(game, 0, 'answer', answer), true)
  assert.equal(game.players[0].points, 0)
  assert.equal(game.players[1].hp, 100)
  assert.equal(action(game, 1, 'answer', answer), true)

  for (const player of game.players) {
    assert.equal(player.hits, 1)
    assert.equal(player.combo, 1)
    assert.equal(player.max, 1)
    assert.equal(player.points, 150)
    assert.equal(player.damage, 6)
    assert.equal(player.hp, 94)
  }
  advanceReveal(game)
  assert.equal(action(game, 0, 'answer', rightAnswer(game)), true)
  assert.equal(tick(game, game.duration, bank), true)
  assert.equal(game.players[0].combo, 2)
  assert.equal(game.players[0].points, 310)
  assert.equal(game.players[1].combo, 0)
  assert.equal(game.players[1].max, 1)
  assert.equal(game.players[1].hp, 88)
})

test('двойной нокаут разрешается по очкам или заканчивается ничьей', () => {
  for (const secondDelay of [0, 0.9]) {
    const game = startMatch()
    const answer = rightAnswer(game)
    game.players.forEach((player) => {
      player.hp = 4
    })
    assert.equal(action(game, 0, 'answer', answer), true)
    tick(game, Math.floor(game.duration * secondDelay), bank)
    assert.equal(action(game, 1, 'answer', answer), true)
    assert.deepEqual(
      game.players.map((player) => player.hp),
      [0, 0],
    )
    assert.equal(game.over, true)
    assert.equal(game.winner, secondDelay === 0 ? -1 : 0)
    advanceReveal(game)
    assert.equal(game.phase, 'end')
  }
})

test('крит, щит и лечение учитываются при расчёте исхода раунда', () => {
  const game = startMatch()
  assert.equal(action(game, 0, 'skill', 2), true)
  assert.equal(action(game, 0, 'skill', 0), false)
  assert.equal(action(game, 1, 'skill', 0), true)
  assert.equal(action(game, 0, 'answer', rightAnswer(game)), true)
  assert.equal(action(game, 1, 'answer', rightAnswer(game)), true)

  const [first, second] = game.players
  assert.equal(first.crits, 1)
  assert.equal(first.hit, 10)
  assert.equal(first.points, 190)
  assert.equal(first.hp, 94)
  assert.equal(first.damage, 0)
  assert.equal(second.hp, 100)
  assert.equal(second.blocked, 10)
  assert.equal(second.shield, 10)
  assert.deepEqual(first.uses, [2, 2, 1])
  assert.deepEqual(second.uses, [1, 2, 2])

  advanceReveal(game)
  assert.equal(action(game, 0, 'skill', 1), true)
  assert.equal(action(game, 1, 'answer', rightAnswer(game)), true)
  assert.equal(tick(game, game.duration, bank), true)
  assert.equal(first.gain, 10)
  assert.equal(first.heal, 10)
  assert.equal(first.hp, 98)

  advanceReveal(game)
  assert.equal(action(game, 0, 'skill', 1), true)
  assert.equal(tick(game, game.duration, bank), true)
  assert.equal(first.hp, 100)
  assert.equal(first.gain, 2)
  advanceReveal(game)
  assert.equal(action(game, 0, 'skill', 1), false)
})

test('Party Mode применяет заявленный эффект к каждому раунду', (context) => {
  for (const effect of [1, 2, 3, 4]) {
    const random = context.mock.method(Math, 'random', () => (effect - 0.5) / 4)
    try {
      const db = bankOfKind('pick')
      const game = startMatch(3, 0, db)
      assert.equal(game.effect, effect)
      assert.equal(game.duration, effect === 4 ? 10000 : 18000)
      game.players[0].hp = 90

      if (effect === 2) assert.equal(action(game, 0, 'skill', 2, db), false)
      assert.equal(action(game, 0, 'answer', rightAnswer(game, db), db), true)
      assert.equal(tick(game, game.duration, db), true)
      assert.equal(game.players[1].hp, effect === 1 ? 88 : 94)
      assert.equal(game.players[0].hp, effect === 3 ? 94 : 90)
    } finally {
      random.mock.restore()
    }
  }
})

test('реванш требует готовности обоих и переносит настройки в новый матч', () => {
  const game = startMatch(1, 2)
  const oldId = game.id
  game.players[1].hp = 1
  assert.equal(action(game, 0, 'answer', rightAnswer(game)), true)
  assert.equal(tick(game, game.duration, bank), true)
  assert.equal(game.winner, 0)
  advanceReveal(game)
  const oldEpoch = epoch(game)

  assert.equal(action(game, 0, 'again'), true)
  assert.equal(game.phase, 'end')
  assert.equal(action(game, 0, 'again'), false)
  assert.equal(action(game, 1, 'again'), true)
  assert.equal(game.phase, 'lobby')
  assert.notEqual(game.id, oldId)
  assert.equal(game.mode, 1)
  assert.equal(game.level, 2)
  assert.equal(game.round, 0)
  assert.deepEqual(game.deck, [])
  assert.equal(game.winner, -1)
  for (const player of game.players) {
    assert.equal(player.hp, 100)
    assert.equal(player.points, 0)
    assert.equal(player.ready, false)
    assert.deepEqual(player.uses, [2, 2, 2])
  }
  assert.equal(act(game, 0, { op: 'again', epoch: oldEpoch }, bank), false)
  assert.equal(action(game, 0, 'ready'), true)
  assert.equal(action(game, 1, 'ready'), true)
  assert.equal(game.phase, 'play')
})

for (const kind of ['pick', 'listen', 'bool']) {
  test(`${kind} засчитывает только точный вариант ответа`, () => {
    const db = bankOfKind(kind)
    const game = startMatch(0, 0, db)
    const answer = rightAnswer(game, db)
    assert.equal(action(game, 0, 'answer', answer, db), true)
    assert.equal(action(game, 1, 'answer', answer.toUpperCase(), db), true)
    assert.equal(game.players[0].ok, true)
    assert.equal(game.players[1].ok, false)
  })
}

test('выбор ответа различает польские окончания с одинаковой записью без диакритики', () => {
  const row = [
    'pick',
    'Грамматика',
    'Вставьте форму: Interesuję się ___.',
    'muzyką',
    'muzyka',
    'muzykę',
    'muzyce',
    'После interesować się нужен творительный падеж.',
  ]
  const db = bank.map(() => Array.from({ length: 24 }, () => row))
  const game = startMatch(0, 0, db)
  const answer = rightAnswer(game, db)
  const wrongAnswer = game.options.find(
    (option) => option !== answer && normalize(option) === normalize(answer),
  )
  assert.ok(wrongAnswer)
  assert.equal(action(game, 0, 'answer', answer, db), true)
  assert.equal(action(game, 1, 'answer', wrongAnswer, db), true)
  assert.deepEqual(
    game.players.map((player) => player.ok),
    [true, false],
  )
})

test('ручной ввод принимает допустимые варианты с диакритикой и без неё', () => {
  const row = [
    'type',
    'Транспорт',
    'Напишите «такси». Первая буква t.',
    'taksówka|taxi',
    '',
    '',
    '',
    'Taksówka и taxi обозначают такси.',
  ]
  const db = bank.map(() => Array.from({ length: 24 }, () => row))
  const game = startMatch(0, 0, db)
  const [first, second] = row[3].split('|')
  assert.equal(
    action(game, 0, 'answer', normalize(first).toUpperCase(), db),
    true,
  )
  assert.equal(action(game, 1, 'answer', second, db), true)
  assert.deepEqual(
    game.players.map((player) => player.ok),
    [true, true],
  )
})

test('сборка фразы проверяет порядок слов', () => {
  const db = bankOfKind('order')
  const game = startMatch(0, 0, db)
  assert.equal(action(game, 0, 'answer', rightAnswer(game, db), db), true)
  assert.equal(action(game, 1, 'answer', game.options.join(' '), db), true)
  assert.deepEqual(
    game.players.map((player) => player.ok),
    [true, false],
  )
})

test('банк содержит уникальные и пригодные для игры задания всех типов', () => {
  const allPrompts = new Set()
  for (const [level, rows] of bank.entries()) {
    assert.ok(rows.length >= 110, levels[level])
    const counts = { pick: 0, listen: 0, bool: 0, type: 0, order: 0 }
    for (const row of rows) {
      assert.equal(row.length, 8)
      assert.ok(
        row.every(
          (value) => typeof value === 'string' && value === value.trim(),
        ),
      )
      const [
        kind,
        category,
        prompt,
        answer,
        first,
        second,
        third,
        explanation,
      ] = row
      assert.ok(Object.hasOwn(counts, kind), prompt)
      counts[kind]++
      assert.ok(category && prompt && answer && explanation, prompt)
      assert.ok(explanation.length <= 100, prompt)
      const promptKey = normalize(prompt)
      assert.equal(allPrompts.has(promptKey), false, prompt)
      allPrompts.add(promptKey)

      if (kind === 'pick' || kind === 'listen') {
        assert.ok(first && second && third, prompt)
        assert.equal(new Set([answer, first, second, third]).size, 4, prompt)
        if (kind === 'listen') {
          assert.doesNotMatch(prompt, /\p{Script=Cyrillic}/u)
        }
      } else if (kind === 'bool') {
        assert.deepEqual(
          new Set([answer, first]),
          new Set(['Верно', 'Неверно']),
          prompt,
        )
        assert.equal(second + third, '', prompt)
      } else {
        assert.equal(first + second + third, '', prompt)
        if (kind === 'type') {
          const variants = answer.split('|').map(normalize)
          assert.ok(variants.every(Boolean), prompt)
          assert.equal(new Set(variants).size, variants.length, prompt)
        } else {
          const words = answer.split(/\s+/)
          assert.ok(words.length >= 3 && words.length <= 6, prompt)
          assert.ok(new Set(words).size > 1, prompt)
        }
      }
    }
    assert.ok(
      Object.values(counts).every((count) => count >= 10),
      levels[level],
    )
    assert.ok(
      rows.filter(
        ([kind, , prompt]) =>
          (kind === 'pick' || kind === 'bool') && prompt.length < 65,
      ).length >= roundLimits[1],
      levels[level],
    )
  }
})
