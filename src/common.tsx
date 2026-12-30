import a1 from './a1.json'
import a2 from './a2.json'
import b1 from './b1.json'
import { names, type Game } from './engine.ts'
import type { Room } from './network.ts'
export const db = [a1, a2, b1]
export const descriptions = [
  '100 HP • До нокаута или 24 раунда',
  '12 коротких вопросов • По 8 секунд',
  'Ошибки ранят, темп растёт каждые два раунда',
  '20 раундов • Формат и правило меняются',
]
export const heroOf = (g: Game, i: number) => (i === 0 ? g.hero : 1 - g.hero)
export const who = (r: Room, i: number) => names[heroOf(r.game, i)]
export const stats = (hero: number) =>
  JSON.parse(
    localStorage.getItem('pr-stats' + hero) ||
      '{"matches":0,"wins":0,"hits":0,"rounds":0,"best":0,"points":0}',
  )
export function record(r: Room) {
  const g = r.game,
    h = heroOf(g, r.me),
    s = stats(h),
    p = g.players[r.me]
  if (s.last === g.id) return
  s.last = g.id
  s.matches++
  s.wins += Number(g.winner === r.me)
  s.rounds += g.round + 1
  s.hits += p.hits
  s.best = Math.max(s.best, p.max)
  s.points += p.points
  localStorage.setItem('pr-stats' + h, JSON.stringify(s))
}
export function Face({ h, mood = 0 }: { h: number; mood?: number }) {
  return (
    <img
      alt={names[h]}
      className={'face f' + h}
      src={
        (!mood && localStorage.getItem('pr-photo' + h)) ||
        './face' + (h * 3 + mood) + '.webp'
      }
    />
  )
}
export function Confetti() {
  return (
    <div className="confetti">
      {Array.from({ length: 44 }, (_, i) => (
        <i
          key={i}
          style={{
            left: ((i * 37) % 100) + '%',
            animationDelay: -(i % 10) * 0.39 + 's',
            animationDuration: 2 + (i % 4) * 0.6 + 's',
            background: ['#ffce17', '#58fcff', '#ff365a', '#fff'][i % 4],
          }}
        />
      ))}
    </div>
  )
}
