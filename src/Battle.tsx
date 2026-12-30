import { useState, useEffect } from 'react'
import {
  Check,
  X,
  Volume2,
  Shield,
  HeartPlus,
  Zap,
  Send,
  Undo2,
  Flame,
  Trophy,
  Timer,
} from 'lucide-react'
import { modes, levels, question, effects, skills } from './engine.ts'
import { type Room } from './network.ts'
import { db, Face, heroOf, who, Confetti, record } from './common.tsx'
import { polish, say, sfx, prefs } from './audio.ts'
type Props = { r: Room }
export function Fighters({ r }: Props) {
  const g = r.game
  return (
    <div className="fighters">
      {[0, 1].map((i) => {
        const p = g.players[i],
          q = g.players[1 - i],
          lobby = g.phase === 'lobby',
          reveal = g.phase === 'reveal'
        return (
          <div
            key={i}
            className={
              'fighter side' +
              i +
              (reveal && q.hit > p.blocked ? ' shaken' : '')
            }
          >
            {reveal && (
              <div className="burst" aria-hidden="true">
                {q.hit > 0 && <Zap className="bolt" fill="#ffdc27" />}
                {p.blocked > 0 && <Shield className="guard" fill="#38baff" />}
                {p.gain > 0 && <span className="healing">+{p.gain}</span>}
                {q.hit > p.blocked &&
                  Array.from({ length: 8 }, (_, k) => (
                    <i
                      key={k}
                      style={{
                        transform: 'rotate(' + k * 45 + 'deg) translateX(34px)',
                      }}
                    />
                  ))}
              </div>
            )}
            <Face h={heroOf(g, i)} mood={reveal ? (p.ok ? 1 : 2) : 0} />
            <div className="identity">
              <b>
                {who(r, i)}
                {i === r.me ? ' • ты' : ''}
              </b>
              {lobby ? (
                <small>
                  {p.ready
                    ? '✓ Готов'
                    : !r.active && i !== r.me
                      ? 'Ждём…'
                      : 'В лобби'}
                </small>
              ) : (
                <>
                  <div className="hp">
                    <div style={{ width: p.hp + '%' }} />
                    <span>{p.hp} HP</span>
                  </div>
                  <small>
                    {p.points} очк.{' '}
                    {p.combo > 1 && (
                      <em>
                        <Flame size={14} />
                        {p.combo}
                      </em>
                    )}{' '}
                    {p.time >= 0 && !reveal ? '✓' : ''}
                  </small>
                </>
              )}
            </div>
          </div>
        )
      })}
      <strong className="vs">VS</strong>
    </div>
  )
}
function Task({ r }: Props) {
  const g = r.game,
    p = g.players[r.me],
    q = question(g, db),
    [kind, cat, prompt] = q
  const [text, set] = useState(''),
    [words, put] = useState<number[]>([]),
    [read, show] = useState(false)
  const send = (a: string) => r.action('answer', a)
  const assembled = words.map((i) => g.options[i]).join(' ')
  const canHear = polish() && !prefs.mute && prefs.volume > 0 && !read
  const locked = p.time >= 0 || !!r.pending
  return (
    <>
      <div className="paper">
        <div className="category">
          {levels[g.deck[g.round][0]]} • {cat}
        </div>
        {kind === 'listen' ? (
          <>
            <h2>{canHear ? 'Что ты слышишь?' : prompt}</h2>
            {canHear && (
              <>
                <button
                  className="chip"
                  onClick={() => say(prompt, () => show(true))}
                >
                  <Volume2 /> Слушать
                </button>{' '}
                <button className="link" onClick={() => show(true)}>
                  Показать текст
                </button>
              </>
            )}
          </>
        ) : (
          <h2>{prompt}</h2>
        )}
        {g.effect !== 0 && (
          <strong className="effect">{effects[g.effect]}</strong>
        )}
      </div>
      {locked ? (
        <div className="chosen">
          <Check /> {p.answer || 'Отправляем…'}
          <small>Ждём ответ соперника</small>
        </div>
      ) : kind === 'type' ? (
        <form
          className="manual"
          onSubmit={(e) => {
            e.preventDefault()
            send(text)
          }}
        >
          <input
            placeholder="Ответ по-польски"
            value={text}
            onChange={(e) => set(e.target.value)}
            maxLength={100}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck="false"
          />
          <button
            className="square"
            disabled={!text.trim()}
            aria-label="Ответить"
          >
            <Send />
          </button>
          <small>Можно без польских диакритических знаков</small>
        </form>
      ) : kind === 'order' ? (
        <div className="order">
          <button className="assembled" onClick={() => put(words.slice(0, -1))}>
            {assembled || 'Нажимай на слова'} <Undo2 />
          </button>
          <div>
            {g.options.map((s, i) => (
              <button
                key={i}
                className="chip"
                disabled={words.includes(i)}
                onClick={() => put([...words, i])}
              >
                {s}
              </button>
            ))}
          </div>
          <button
            className="big yellow"
            disabled={words.length !== g.options.length}
            onClick={() => send(assembled)}
          >
            Ответить
          </button>
        </div>
      ) : (
        <div className="answers">
          {g.options.map((s, i) => (
            <button key={i} onClick={() => send(s)}>
              <span>{'ABCD'[i]}</span>
              {s}
            </button>
          ))}
        </div>
      )}
      <div className="skills">
        {[Shield, HeartPlus, Zap].map((Icon, i) => (
          <button
            key={i}
            className={p.skill === i ? 'used' : ''}
            disabled={locked || p.skill !== -1 || !p.uses[i] || g.effect === 2}
            onClick={() => r.action('skill', i)}
          >
            <Icon size={22} />
            <div>
              {skills[i]}
              <small>
                {['−12', '+10', '+4'][i]} • ×{p.uses[i]}
              </small>
            </div>
          </button>
        ))}
      </div>
    </>
  )
}
function Reveal({ r }: Props) {
  const g = r.game,
    q = question(g, db)
  return (
    <div className="reveal">
      {g.players.some((p) => p.crit) && (
        <div className="smash">
          <img src="./scene3.webp" alt="" />
          КРИТ!
        </div>
      )}
      <div className="paper">
        <div className="category">{q[2]}</div>
        <h2>{q[3].split('|')[0]}</h2>
        <p>{q[7]}</p>
      </div>
      {g.players.map((p, i) => (
        <div key={i} className={'result ' + (p.ok ? 'right' : 'wrong')}>
          {p.ok ? <Check /> : <X />}
          <div>
            <small>
              {who(r, i)} •{' '}
              {p.time < 0 ? 'Время вышло' : (p.time / 1000).toFixed(1) + ' с'}{' '}
              {p.crit ? ' • КРИТ' : ''}
            </small>
            {p.answer || '—'}
          </div>
          <b>
            {p.hit > 0 && <span>⚡ {p.hit}</span>}
            {p.gain > 0 && <span>+{p.gain} HP</span>}
            {p.blocked > 0 && <span>Щит {p.blocked}</span>}
          </b>
        </div>
      ))}
      <div className="next">
        {g.over ? 'Итоги' : 'Следующий раунд'} через {Math.ceil(g.left / 1000)}{' '}
        с
      </div>
    </div>
  )
}
export function Battle({ r }: Props) {
  const g = r.game,
    s = Math.ceil(g.left / 1000),
    p = g.players[r.me]
  useEffect(() => {
    if (g.phase === 'reveal') sfx(p.crit ? 'crit' : p.ok ? 'ok' : 'hit')
    if (g.phase === 'play') sfx('start')
    return () => window.speechSynthesis?.cancel()
  }, [g.phase, g.round])
  useEffect(() => {
    if (g.phase === 'play' && s <= 3 && s > 0 && p.time < 0 && r.active)
      sfx('tick')
  }, [s])
  return (
    <div className="battle">
      <Fighters r={r} />
      <div className={'clock ' + (s <= 3 ? 'urgent' : '')}>
        <div>
          <span>
            {modes[g.mode]} • {g.round + 1}/{g.deck.length}
          </span>
          <b>
            <Timer size={18} />
            {s}
          </b>
        </div>
        <div className="rail">
          <i
            style={{
              width:
                (g.left / (g.phase === 'play' ? g.duration : 6500)) * 100 + '%',
            }}
          />
        </div>
      </div>
      {g.phase === 'play' ? <Task key={g.round} r={r} /> : <Reveal r={r} />}
    </div>
  )
}
export function End({ r }: Props) {
  const g = r.game,
    win = g.winner === r.me,
    tie = g.winner < 0
  useEffect(() => {
    record(r)
    sfx(win ? 'win' : 'lose')
  }, [])
  return (
    <div className="end pane">
      {win && <Confetti />}
      <h1>{tie ? 'Ничья!' : win ? 'Победа!' : 'Поражение'}</h1>
      <p>
        {tie ? 'Бобр требует реванш' : who(r, g.winner) + ' забирает кубок!'}
      </p>
      <div className="podium">
        {g.players.map((p, i) => (
          <div key={i}>
            <Face h={heroOf(g, i)} mood={tie ? 0 : g.winner === i ? 1 : 2} />
            <b>
              {who(r, i)} {i === g.winner && <Trophy size={20} />}
            </b>
          </div>
        ))}
      </div>
      {(['hp', 'points', 'hits', 'max', 'damage', 'crits'] as const).map(
        (field, i) => (
          <div className="stat" key={field}>
            {g.players[0][field]}
            <small>
              {
                [
                  'Здоровье',
                  'Очки',
                  'Верно из ' + (g.round + 1),
                  'Лучшее комбо',
                  'Урон',
                  'Криты',
                ][i]
              }
            </small>
            {g.players[1][field]}
          </div>
        ),
      )}
      <button
        className="big yellow"
        disabled={!r.active || g.players[r.me].ready}
        onClick={() => r.action('again')}
      >
        {g.players[r.me].ready
          ? 'Ждём друга…'
          : g.players[1 - r.me].ready
            ? 'Принять реванш'
            : 'Реванш'}
      </button>
      {!!g.players[r.me].missed?.length && (
        <details className="review">
          <summary>Разобрать ошибки ({g.players[r.me].missed.length})</summary>
          {g.players[r.me].missed.map((n) => {
            const [l, i] = g.deck[n],
              row = db[l][i]
            return (
              <article key={n}>
                <p>
                  {n + 1}. {row[2]}
                </p>
                <b>{row[3].replaceAll('|', ' / ')}</b>
                <small>{row[7]}</small>
              </article>
            )
          })}
        </details>
      )}
    </div>
  )
}
