import { useEffect, useReducer, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BookOpen,
  ChevronDown,
  ChevronLeft,
  CircleHelp,
  Copy,
  LogIn,
  Settings,
  Swords,
  Trophy,
  Volume2,
  VolumeX,
  X,
  Wifi,
  Check,
  Camera,
  House,
  HeartPulse,
  PartyPopper,
  Zap,
} from 'lucide-react'
import '@fontsource/anton/latin.css'
import '@fontsource/russo-one'
import '@fontsource/montserrat/600.css'
import './style.css'
import Logo from './Logo.tsx'
import { Room, saved } from './network.ts'
import { levels, modes, names, normalize } from './engine.ts'
import { db, Face, stats, heroOf, descriptions } from './common.tsx'
import { prefs, apply, polish, say } from './audio.ts'
import { Battle, End, Fighters } from './Battle.tsx'

function Modal({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [close])
  return (
    <div
      className="shade"
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section
        className="pane modal"
        role="dialog"
        aria-label={title}
        aria-modal="true"
      >
        <div className="modalHead">
          <h2>{title}</h2>
          <button className="square" onClick={close} aria-label="Закрыть">
            <X />
          </button>
        </div>
        {children}
      </section>
    </div>
  )
}
function CopyText({ value }: { value: string }) {
  const [done, set] = useState(false)
  return (
    <button
      className="copy"
      aria-label="Копировать"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value)
          set(true)
          setTimeout(() => set(false), 2000)
        } catch {
          prompt('Скопируй текст', value)
        }
      }}
    >
      {done ? <Check /> : <Copy />}
    </button>
  )
}
function Direct({ r }: { r: Room }) {
  const [value, set] = useState('')
  return (
    <>
      <h3>Прямая связь</h3>
      <p>
        Одна сеть Wi-Fi. Обменяйтесь ключами в личном чате. Ключ содержит
        сетевые данные, отправляй его только другу.
      </p>
      {r.localText && (
        <div className="code">
          Твой ключ <CopyText value={r.localText} />
        </div>
      )}
      {(r.host || !r.localText) && (
        <>
          <textarea
            value={value}
            placeholder="Вставь ключ друга"
            onChange={(e) => set(e.target.value)}
          />
          <button
            className="big yellow"
            disabled={!value}
            onClick={() => r.direct(value.trim())}
          >
            Подключить
          </button>
        </>
      )}
      <p>
        {r.host
          ? 'Отправь свой ключ первым, затем вставь ответ.'
          : r.localText
            ? 'Отправь свой ключ в ответ и дождись подключения.'
            : 'Попроси создателя прислать ключ.'}
      </p>
      <button
        className="link"
        onClick={() => {
          set('')
          r.direct()
        }}
      >
        Начать обмен заново
      </button>
    </>
  )
}
function Connect({
  r,
  restart,
}: {
  r: Room
  restart: (host: boolean, manual: boolean) => void
}) {
  return (
    <>
      <p className="notice">
        {r.fatal || !r.connected
          ? r.status
          : 'Вернитесь в игру на обоих телефонах'}
      </p>
      {r.state.manual && !r.connected && !r.status.includes('вышел') ? (
        <Direct r={r} />
      ) : (
        <details>
          <summary>Диагностика связи</summary>
          <p>
            {r.detail || 'Нет ответа от PeerJS'} •{' '}
            {navigator.onLine ? 'Сеть доступна' : 'Нет интернета'}
          </p>
          <p>
            Откройте обе вкладки, проверьте код. Отключите VPN и гостевую
            изоляцию Wi-Fi. Если PeerJS недоступен, оба выберите прямую связь.
          </p>
          {r.game.phase === 'lobby' && (
            <button className="chip" onClick={() => restart(r.host, true)}>
              Прямая связь
            </button>
          )}
        </details>
      )}
    </>
  )
}
function Lobby({
  r,
  restart,
}: {
  r: Room
  restart: (host: boolean, manual: boolean) => void
}) {
  const g = r.game
  if (!r.active && (!r.host || r.state.manual))
    return (
      <div className="pane">
        <h2>{r.state.manual ? 'Wi-Fi' : 'Подключение'}</h2>
        <Connect r={r} restart={restart} />
      </div>
    )
  return (
    <div className="pane lobby">
      <div className="code">
        {r.state.manual ? (
          'Прямая связь'
        ) : (
          <>
            <small>Код комнаты</small>
            <span>{r.state.code}</span>
            <CopyText value={r.state.code} />
          </>
        )}
      </div>
      <Fighters r={r} />
      <h3>Режим</h3>
      <div className="modes">
        {[Swords, Zap, HeartPulse, PartyPopper].map((Icon, i) => (
          <button
            key={i}
            aria-pressed={i === g.mode}
            onClick={() => r.action('mode', i)}
          >
            <Icon size={20} />
            {modes[i]}
          </button>
        ))}
      </div>
      <p>{descriptions[g.mode]}</p>
      <h3>{g.mode === 2 ? 'Стартовый уровень' : 'Сложность'}</h3>
      <div className="levels">
        {levels.map((l, i) => (
          <button
            key={l}
            aria-pressed={i === g.level}
            onClick={() => r.action('level', i)}
          >
            {l}
          </button>
        ))}
      </div>
      {r.active ? (
        <button
          className="big yellow"
          disabled={g.players[r.me].ready}
          onClick={() => r.action('ready')}
        >
          {g.players[r.me].ready ? 'Ждём друга…' : 'Я готов!'}
        </button>
      ) : (
        <Connect r={r} restart={restart} />
      )}
    </div>
  )
}
const collection = db.flatMap((rows, l) => rows.map((row) => ({ row, l })))
function Book() {
  const [query, search] = useState(''),
    [level, select] = useState(3)
  const [limit, more] = useState(40)
  const found = collection.filter(
    ({ row, l }) =>
      (l === level || level === 3) &&
      normalize([row[2], row[3], row[7]].join(' ')).includes(normalize(query)),
  )
  return (
    <>
      <input
        type="search"
        value={query}
        placeholder="Найти слово или фразу"
        onChange={(e) => search(e.target.value)}
      />
      <div className="levels">
        {levels.map((s, i) => (
          <button key={s} onClick={() => select(i)} aria-pressed={level === i}>
            {s}
          </button>
        ))}
      </div>
      <p>
        {found.length} из {collection.length} заданий
      </p>
      <div className="book">
        {found.slice(0, limit).map(({ row, l }) => (
          <details key={row[2]}>
            <summary>
              {levels[l]} • {row[2]}
            </summary>
            <b>{row[3].replaceAll('|', ' / ')}</b>
            <p>{row[7]}</p>
            {polish() && row[0] === 'listen' && (
              <button className="chip" onClick={() => say(row[2], () => {})}>
                <Volume2 /> Слушать
              </button>
            )}
          </details>
        ))}
      </div>
      {found.length > limit && (
        <button className="link" onClick={() => more(limit + 40)}>
          Показать ещё
        </button>
      )}
    </>
  )
}
function App() {
  const [, draw] = useReducer((x) => x + 1, 0)
  const [hero, choose] = useState(Number(localStorage.getItem('pr-hero') || 0))
  const [room, enter] = useState<Room | null>(null)
  const [dialog, open] = useState(''),
    [code, type] = useState('')
  const close = () => open('')
  const change = (i: number) => {
    choose(i)
    localStorage.setItem('pr-hero', String(i))
  }
  function start(host: boolean, manual = false) {
    room?.destroy()
    enter(new Room(host, host ? '' : code, hero, db, draw, manual))
    close()
  }
  function leave() {
    room?.destroy()
    enter(null)
    type('')
    close()
    window.speechSynthesis?.cancel()
  }
  useEffect(() => {
    const v = saved()
    if (v) enter(new Room(v.host, v.code, hero, db, draw, v.manual, v))
  }, [])
  const g = room?.game
  const cur = room && room.connected ? heroOf(room.game, room.me) : hero
  useEffect(() => {
    if (room?.connected && cur !== hero) change(cur)
  }, [cur, room?.connected])
  const toggle = (k: string) => {
    prefs[k] = !prefs[k]
    apply()
    draw()
  }
  const s = stats(cur)
  async function upload(f?: File) {
    if (!f) return
    try {
      const im = new Image()
      im.src = URL.createObjectURL(f)
      await im.decode()
      const c = document.createElement('canvas'),
        len = Math.min(im.width, im.height)
      c.width = c.height = 256
      c.getContext('2d')!.drawImage(
        im,
        (im.width - len) / 2,
        (im.height - len) / 2,
        len,
        len,
        0,
        0,
        256,
        256,
      )
      localStorage.setItem('pr-photo' + cur, c.toDataURL('image/jpeg', 0.84))
      URL.revokeObjectURL(im.src)
      draw()
    } catch {
      alert('Не получилось открыть фото. Попробуй JPEG или PNG.')
    }
  }
  return (
    <main className={g?.phase || 'home'}>
      <header>
        {room ? (
          <>
            <button
              aria-label="Выйти"
              className="square"
              onClick={() =>
                g?.phase === 'end' ? leave() : open('Выйти из комнаты?')
              }
            >
              {g?.phase === 'end' ? <House /> : <ChevronLeft />}
            </button>
            <div className="signal">
              <Wifi size={16} /> {room.active ? room.rtt + ' мс' : 'Связь…'}
            </div>
          </>
        ) : (
          <button className="user" onClick={() => open('Твой герой')}>
            <Face h={cur} />
            <div>
              {names[cur]}
              <small>
                <Trophy size={14} />
                Победы • {s.wins}
              </small>
            </div>
            <ChevronDown size={18} />
          </button>
        )}
        <div className="tools">
          <button
            className="square"
            aria-label="Звук"
            onClick={() => toggle('mute')}
          >
            {prefs.mute ? <VolumeX /> : <Volume2 />}
          </button>
          <button
            className="square"
            aria-label="Настройки"
            onClick={() => open('Настройки')}
          >
            <Settings />
          </button>
        </div>
      </header>
      {!room ? (
        <>
          <Logo />
          <div className="actions">
            <button className="big yellow" onClick={() => start(true)}>
              <Swords />
              Создать комнату
            </button>
            <button className="big red" onClick={() => open('Войти по коду')}>
              <LogIn />
              Войти по коду
            </button>
          </div>
          <nav>
            {[BookOpen, Trophy, CircleHelp].map((Icon, i) => {
              const label = ['Словарь', 'Статистика', 'Правила'][i]
              return (
                <button key={label} onClick={() => open(label)}>
                  <Icon />
                  {label}
                </button>
              )
            })}
          </nav>
        </>
      ) : (
        <div className="stage">
          {g?.phase === 'lobby' ? (
            <Lobby r={room} restart={start} />
          ) : g?.phase === 'end' ? (
            <End r={room} />
          ) : (
            <Battle r={room} />
          )}
          {!room.active && g?.phase !== 'lobby' && !dialog && (
            <div className="shade">
              <div className="pane">
                <h2>
                  {g?.phase === 'end' ? 'Связь прервана' : 'Матч на паузе'}
                </h2>
                <Connect r={room} restart={start} />
                <button className="big red" onClick={leave}>
                  В меню
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      {dialog && (
        <Modal title={dialog} close={close}>
          {dialog === 'Войти по коду' && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (code.length === 5) start(false)
              }}
            >
              <p>Введи 5 символов с экрана друга. Ты получишь второго героя.</p>
              <input
                className="join"
                aria-label="Код комнаты"
                placeholder="XXXXX"
                autoFocus
                autoComplete="off"
                autoCorrect="off"
                maxLength={5}
                value={code}
                onChange={(e) =>
                  type(e.target.value.toUpperCase().replace(/[^A-Z2-9]/g, ''))
                }
              />
              <button className="big yellow" disabled={code.length !== 5}>
                Подключиться
              </button>
              <button
                type="button"
                className="link"
                onClick={() => start(false, true)}
              >
                Прямая связь по Wi-Fi
              </button>
            </form>
          )}
          {dialog === 'Выйти из комнаты?' && (
            <>
              <p>Матч закончится для обоих игроков.</p>
              <button className="big red" onClick={leave}>
                Выйти
              </button>
              <button className="link" onClick={close}>
                Остаться
              </button>
            </>
          )}
          {dialog === 'Правила' && (
            <>
              <img className="ref" src="./scene3.webp" alt="Бобр-судья" />
              <p>
                Выбери героя, создай комнату и дай другу код. Второй герой
                достанется ему. Оба нажмите «Я готов!».
              </p>
              <h3>Бой за 100 HP</h3>
              <p>
                Оба бьют одновременно. Верный ответ наносит 4 урона (8 в блице),
                скорость добавляет до 2. Серия из 3 и 6 ответов даёт +1 и +2.
                Каждый пятый подряд — крит (+4).
              </p>
              <p>
                До ответа выбери одну способность. Щит блокирует до 12 урона,
                лечение даёт 10 HP, крит добавляет 4 к верному удару. У каждой
                два заряда за бой.
              </p>
              <p>
                В выживании ошибка отнимает ещё 3–8 HP. В Party вампиризм лечит
                на 4 за верный ответ, турбо сокращает таймер. На финише решают
                HP, затем очки.
              </p>
            </>
          )}
          {dialog === 'Словарь' && <Book />}
          {dialog === 'Статистика' && (
            <>
              <Face h={cur} />
              <h3>{names[cur]}</h3>
              {[
                s.matches,
                s.wins,
                s.points,
                s.best,
                s.rounds ? Math.round((s.hits / s.rounds) * 100) + '%' : '—',
              ].map((v, i) => (
                <div className="stat" key={i}>
                  {['Матчи', 'Победы', 'Очки', 'Лучшее комбо', 'Точность'][i]}
                  <b>{v}</b>
                </div>
              ))}
              <p>На этом устройстве</p>
            </>
          )}
          {dialog === 'Твой герой' && (
            <>
              <div className="heroes">
                {names.map((n, i) => (
                  <button
                    key={i}
                    aria-pressed={i === hero}
                    onClick={() => change(i)}
                  >
                    <Face h={i} />
                    {n}
                  </button>
                ))}
              </div>
              <p>Создатель выбирает героя, друг играет за второго.</p>
              <label className="chip">
                <Camera /> Выбрать фото
                <input
                  hidden
                  type="file"
                  accept="image/*"
                  onChange={(e) => upload(e.target.files?.[0])}
                />
              </label>
              <p>Фото остаётся только на этом устройстве.</p>
              {localStorage.getItem('pr-photo' + cur) && (
                <button
                  className="link"
                  onClick={() => {
                    localStorage.removeItem('pr-photo' + cur)
                    draw()
                  }}
                >
                  Вернуть портрет
                </button>
              )}
            </>
          )}
          {dialog === 'Настройки' && (
            <>
              <label>
                Громкость{' '}
                <input
                  type="range"
                  min="0"
                  max="1"
                  step=".05"
                  value={prefs.volume}
                  onChange={(e) => {
                    prefs.volume = Number(e.target.value)
                    prefs.mute = false
                    apply()
                    draw()
                  }}
                />
              </label>
              {['music', 'haptics', 'reduced'].map((key, i) => (
                <label className="stat" key={key}>
                  {['Музыка', 'Вибрация', 'Меньше движения'][i]}
                  <input
                    type="checkbox"
                    checked={prefs[key]}
                    onChange={() => toggle(key)}
                  />
                </label>
              ))}
              <p>
                {polish()
                  ? 'Польский голос доступен'
                  : 'Без польского голоса аудирование заменяется текстом.'}
              </p>
              {!room && (
                <button className="chip" onClick={() => start(true, true)}>
                  Создать прямую связь
                </button>
              )}
            </>
          )}
        </Modal>
      )}
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
