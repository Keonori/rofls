export const modes = ['Дуэль', 'Блиц', 'Выживание', 'Party Mode']
export const levels = ['A1', 'A2', 'B1', 'Микс']
export const names = ['Артур', 'Фил']
export const skills = ['Щит', 'Лечение', 'Крит']
export const effects = [
  '',
  'Двойной урон',
  'Без способностей',
  'Вампиризм',
  'Турбо',
]
export type Bank = string[][][]
export type Action = {
  op: 'mode' | 'level' | 'ready' | 'skill' | 'answer' | 'again'
  value?: number | string
  epoch: string
}
const player = () => ({
  hp: 100,
  points: 0,
  combo: 0,
  max: 0,
  hits: 0,
  missed: [] as number[],
  damage: 0,
  crits: 0,
  heal: 0,
  shield: 0,
  ready: false,
  skill: -1,
  uses: [2, 2, 2],
  answer: '',
  time: -1,
  ok: false,
  crit: false,
  hit: 0,
  gain: 0,
  blocked: 0,
})
export const lobby = (hero: number) => ({
  id: crypto.randomUUID(),
  hero,
  mode: 0,
  level: 0,
  phase: 'lobby' as 'lobby' | 'play' | 'reveal' | 'end',
  round: 0,
  players: [player(), player()],
  deck: [] as number[][],
  options: [] as string[],
  duration: 0,
  left: 0,
  effect: 0,
  winner: -1,
  over: false,
  revision: 0,
})
export type Game = ReturnType<typeof lobby>
export const epoch = (g: Game) =>
  [g.id, g.round, g.phase, g.mode, g.level].join('/')
export const question = (g: Game, db: Bank) => {
  const [l, i] = g.deck[g.round]
  return db[l][i]
}
export function normalize(s: string) {
  return s
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[.,!?:;„”«»"…]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
}
function shuffle<T>(a: T[]) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
function deal(g: Game, db: Bank) {
  let pool = shuffle(
    db.flatMap((rows, l) =>
      rows
        .map((row, i) => [l, i])
        .filter(
          ([, i]) =>
            g.mode !== 1 ||
            (['bool', 'pick'].includes(rows[i][0]) && rows[i][2].length < 65),
        ),
    ),
  )
  let last = ''
  for (let r = 0; r < [24, 12, 21, 20][g.mode]; r++) {
    let level =
      g.mode === 2
        ? Math.min(2, (g.level === 3 ? 0 : g.level) + Math.floor(r / 7))
        : g.level
    const allowed = ([l]: number[]) => level === 3 || l === level
    let k =
      g.mode === 3
        ? pool.findIndex(([l, i]) => allowed([l]) && db[l][i][0] !== last)
        : -1
    if (k < 0) k = pool.findIndex(allowed)
    if (k < 0) throw Error('Insufficient questions')
    const [pair] = pool.splice(k, 1)
    last = db[pair[0]][pair[1]][0]
    g.deck.push(pair)
  }
}
function begin(g: Game, db: Bank) {
  const [kind, , , right, ...rest] = question(g, db)
  g.phase = 'play'
  g.effect = g.mode === 3 ? 1 + Math.floor(Math.random() * 4) : 0
  g.options = shuffle(
    kind === 'order'
      ? right.split(/\s+/)
      : kind === 'type'
        ? []
        : [right, ...rest.slice(0, 3)].filter(Boolean),
  )
  if (kind === 'order' && g.options.join(' ') === right)
    g.options.push(g.options.shift()!)
  g.duration = g.left =
    1000 *
    ((g.mode === 1
      ? 8
      : g.effect === 4
        ? 10
        : g.mode === 2
          ? 20 - Math.floor(g.round / 2)
          : 18) +
      (['order', 'type'].includes(kind) ? 10 : 0))
  for (const p of g.players)
    Object.assign(p, {
      ready: false,
      skill: -1,
      answer: '',
      time: -1,
      ok: false,
      crit: false,
      hit: 0,
      gain: 0,
      blocked: 0,
    })
}
function resolve(g: Game, db: Bank) {
  const [kind, , , right] = question(g, db)
  const accepted = right.split('|').map(normalize)
  for (const p of g.players) {
    p.ok =
      p.time >= 0 &&
      (kind === 'type' || kind === 'order'
        ? accepted.includes(normalize(p.answer))
        : p.answer === right)
    if (!p.ok) (p.missed ??= []).push(g.round)
    p.combo = p.ok ? p.combo + 1 : 0
    p.max = Math.max(p.combo, p.max)
    if (p.ok) {
      p.hits++
      const fast = Math.round(2 * (1 - p.time / g.duration))
      p.crit = p.skill === 2 || p.combo % 5 === 0
      if (p.crit) p.crits++
      p.hit =
        ((g.mode === 1 ? 8 : 4) +
          fast +
          Math.min(2, Math.floor(p.combo / 3)) +
          (p.crit ? 4 : 0)) *
        (g.effect === 1 ? 2 : 1)
      p.points +=
        100 + fast * 20 + Math.min(p.combo, 5) * 10 + (p.crit ? 40 : 0)
    }
  }
  g.players.forEach((p, i) => {
    const rival = g.players[1 - i]
    p.blocked = p.skill === 0 ? Math.min(12, rival.hit) : 0
    rival.damage += rival.hit - p.blocked
    p.shield += p.blocked
    const loss =
      rival.hit -
      p.blocked +
      (g.mode === 2 && !p.ok ? 3 + Math.floor(g.round / 4) : 0)
    p.gain = Math.min(
      100 - p.hp + loss,
      (p.skill === 1 ? 10 : 0) + (g.effect === 3 && p.ok ? 4 : 0),
    )
    p.heal += p.gain
    p.hp = Math.max(0, p.hp - loss + p.gain)
  })
  const [a, b] = g.players
  g.over = !a.hp || !b.hp || g.round + 1 >= g.deck.length
  if (g.over) {
    const diff = a.hp - b.hp || a.points - b.points
    g.winner = diff > 0 ? 0 : diff < 0 ? 1 : -1
  }
  g.phase = 'reveal'
  g.left = 6500
}
export function act(g: Game, who: number, a: Action, db: Bank, delay = 0) {
  if (!a || epoch(g) !== a.epoch) return false
  const p = g.players[who],
    v = a.value
  if (
    g.phase === 'lobby' &&
    (a.op === 'mode' || a.op === 'level') &&
    typeof v === 'number' &&
    Number.isInteger(v) &&
    v >= 0 &&
    v < 4
  ) {
    g[a.op] = v
    g.players.forEach((p) => (p.ready = false))
  } else if (g.phase === 'lobby' && a.op === 'ready' && !p.ready) {
    p.ready = true
    if (g.players.every((x) => x.ready)) {
      deal(g, db)
      begin(g, db)
    }
  } else if (g.phase === 'end' && a.op === 'again' && !p.ready) {
    p.ready = true
    if (g.players.every((x) => x.ready))
      Object.assign(g, lobby(g.hero), { mode: g.mode, level: g.level })
  } else if (g.phase === 'play' && p.time < 0 && g.left > 0) {
    if (
      a.op === 'skill' &&
      g.effect !== 2 &&
      p.skill < 0 &&
      typeof v === 'number' &&
      Number.isInteger(v) &&
      p.uses[v] > 0
    ) {
      p.skill = v
      p.uses[v]--
    } else if (
      a.op === 'answer' &&
      typeof v === 'string' &&
      v.trim() &&
      v.length <= 200
    ) {
      p.time = Math.max(0, g.duration - g.left - Math.min(250, delay))
      p.answer = v
      if (g.players.every((x) => x.time >= 0)) resolve(g, db)
    } else return false
  } else return false
  g.revision++
  return true
}
export function tick(g: Game, dt: number, db: Bank) {
  if (g.phase !== 'play' && g.phase !== 'reveal') return false
  g.left = Math.max(0, g.left - dt)
  if (g.left > 0) return false
  if (g.phase === 'play') resolve(g, db)
  else if (g.over) g.phase = 'end'
  else {
    g.round++
    begin(g, db)
  }
  g.revision++
  return true
}
