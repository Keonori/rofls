import Peer, { type DataConnection, type PeerOptions } from 'peerjs'
import {
  lobby,
  tick,
  act,
  epoch,
  type Game,
  type Bank,
  type Action,
} from './engine.ts'
const storage = 'pr-session-v1'
const random = () =>
  Array.from(
    crypto.getRandomValues(new Uint8Array(5)),
    (x) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[x % 32],
  ).join('')
const now = () => performance.now()
const peerOptions: PeerOptions =
  import.meta.env.VITE_TEST_SIGNAL === 'local'
    ? {
        host: '127.0.0.1',
        port: 9000,
        secure: false,
        path: '/',
        config: { iceServers: [] },
      }
    : { host: '0.peerjs.com', port: 443, secure: true, path: '/' }
type Saved = {
  host: boolean
  code: string
  token: string
  game: Game
  manual: boolean
}
type Wire = { send: (v: string) => void; close: () => void }
type Msg = {
  type: string
  token?: string
  game?: Game
  action?: Action
  t?: number
  visible?: boolean
  left?: number
  revision?: number
}
export function saved(): Saved | null {
  try {
    return JSON.parse(sessionStorage.getItem(storage) || 'null')
  } catch {
    return null
  }
}
export class Room {
  state: Saved
  db: Bank
  refresh: () => void
  peer?: Peer
  wire?: Wire
  rtc?: RTCPeerConnection
  localText = ''
  status = 'Связываемся с PeerJS…'
  detail = ''
  connected = false
  visible = false
  confirmed = false
  last = 0
  rtt = 0
  since = now()
  beat = 0
  paint = 0
  prev = now()
  timer = 0
  stopped = false
  fatal = false
  pending?: Action
  sentAt = 0
  lastAck = 0
  lastSave = 0
  retryAt = 0
  constructor(
    host: boolean,
    code: string,
    hero: number,
    db: Bank,
    refresh: () => void,
    manual = false,
    previous?: Saved,
  ) {
    this.state = previous ?? {
      host,
      code: code || random(),
      token: host ? '' : crypto.randomUUID(),
      game: lobby(hero),
      manual,
    }
    this.db = db
    this.refresh = refresh
    this.persist()
    this.timer = window.setInterval(this.loop, 70)
    document.addEventListener('visibilitychange', this.focus)
    window.addEventListener('pagehide', this.hide)
    window.addEventListener('pageshow', this.focus)
    if (this.state.manual) this.direct()
    else this.open()
  }
  get game() {
    return this.state.game
  }
  get host() {
    return this.state.host
  }
  get me() {
    return this.host ? 0 : 1
  }
  get active() {
    return this.connected && this.visible && !document.hidden && this.confirmed
  }
  persist() {
    try {
      sessionStorage.setItem(storage, JSON.stringify(this.state))
    } catch {}
  }
  destroy(erase = true) {
    this.stopped = true
    clearInterval(this.timer)
    document.removeEventListener('visibilitychange', this.focus)
    window.removeEventListener('pagehide', this.hide)
    window.removeEventListener('pageshow', this.focus)
    if (erase) {
      this.send({ type: 'exit' })
      sessionStorage.removeItem(storage)
    }
    this.wire?.close()
    this.rtc?.close()
    this.peer?.destroy()
  }
  hide = () => {
    this.send({ type: 'ping', visible: false, t: now() })
    this.persist()
  }
  focus = () => {
    this.prev = now()
    if (document.hidden) this.hide()
    else {
      this.confirmed = false
      this.ping()
      this.retryAt = 0
    }
    this.refresh()
  }
  send(m: Msg) {
    try {
      this.wire?.send(JSON.stringify(m))
    } catch {
      this.drop()
    }
  }
  drop() {
    const old = this.wire
    this.wire = undefined
    this.connected = this.visible = this.confirmed = false
    if (this.fatal) return
    this.status = 'Связь потеряна. Восстанавливаем…'
    this.retryAt = now() + 700
    old?.close()
    if (this.state.manual) {
      this.status = 'Связь потеряна. Обменяйтесь новыми ключами.'
      this.localText = ''
      this.fatal = true
    }
    this.refresh()
  }
  fail(msg: string) {
    this.status = msg
    this.fatal = true
    this.refresh()
  }
  open() {
    if (this.stopped) return
    this.since = now()
    this.status = 'Связываемся с PeerJS…'
    const id = 'polska-royale-v1-' + this.state.code
    const p = (this.peer = this.host
      ? new Peer(id, peerOptions)
      : new Peer('pr-' + crypto.randomUUID(), peerOptions))
    p.on('open', () => {
      if (this.stopped || this.peer !== p) return
      this.detail = 'PeerJS • онлайн'
      if (this.host) {
        this.status = 'Ждём второго игрока'
        this.refresh()
      } else if (!this.wire) this.dial()
    })
    p.on('connection', (c) => {
      if (this.host) this.attach(c)
      else c.close()
    })
    p.on('disconnected', () => {
      if (this.peer === p && !this.stopped)
        this.detail = 'Сигнализация отключена'
    })
    p.on('error', (e) => {
      if (this.peer !== p || this.stopped) return
      this.detail = 'PeerJS • ' + e.type
      if (this.connected) return
      if (e.type === 'peer-unavailable')
        this.status = 'Комната не найдена. Проверь код и связь у друга.'
      else if (e.type === 'unavailable-id')
        this.status = 'Код занят. Ждём освобождения или создай новую комнату.'
      else
        this.status =
          'Нет связи с PeerJS. Проверь интернет или выбери прямую связь.'
      this.retryAt = now() + 3000
      this.refresh()
    })
  }
  dial() {
    if (!this.peer?.open || this.stopped || this.wire) return
    this.since = now()
    this.retryAt = now() + 9500
    if (!this.state.token || !this.detail.includes('unavailable'))
      this.status = 'Открываем канал WebRTC…'
    const c = this.peer.connect('polska-royale-v1-' + this.state.code, {
      reliable: true,
      serialization: 'json',
      metadata: { token: this.state.token },
    })
    if (c) this.attach(c)
  }
  attach(c: DataConnection) {
    const timeout = window.setTimeout(() => {
      if (!c.open && !this.stopped) {
        c.close()
        if (
          !this.connected &&
          !this.fatal &&
          !this.detail.includes('peer-unavailable')
        ) {
          this.detail = 'WebRTC • нет ответа ICE'
          this.status = 'Канал не открылся. Проверь Wi-Fi и VPN. Повторяем…'
          this.refresh()
        }
      }
    }, 9000)
    c.on('open', () => {
      clearTimeout(timeout)
      if (this.stopped) {
        c.close()
        return
      }
      if (
        this.host &&
        this.state.token &&
        c.metadata?.token !== this.state.token
      ) {
        c.send(JSON.stringify({ type: 'full' }))
        setTimeout(() => c.close(), 500)
        return
      }
      const w = { send: (v: string) => c.send(v), close: () => c.close() }
      this.bind(w)
      c.on('data', (data) => {
        if (this.wire === w && typeof data === 'string') this.receive(data)
      })
      c.on('close', () => {
        if (this.wire === w) this.drop()
      })
      c.on('error', () => {
        if (this.wire === w) this.drop()
      })
      c.on('iceStateChanged', (s) => {
        if (this.wire === w) {
          this.detail = 'WebRTC • ' + s
          if (s === 'failed') this.drop()
        }
      })
    })
    c.on('error', () => {
      if (!this.connected) this.detail = 'Сбой канала WebRTC'
    })
  }
  bind(w: Wire) {
    const old = this.wire
    this.wire = w
    old?.close()
    this.connected = this.confirmed = this.visible = false
    this.last = this.lastAck = now()
    this.detail = 'WebRTC • открыт'
    this.status = 'Подтверждаем соединение…'
    if (!this.host)
      this.send({
        type: 'hello',
        token: this.state.token,
        visible: !document.hidden,
      })
    this.ping()
  }
  ping() {
    this.beat = now()
    this.send({ type: 'ping', t: this.beat, visible: !document.hidden })
  }
  sync() {
    const game = structuredClone(this.game)
    if (game.phase === 'play') game.players[0].answer = ''
    this.send({ type: 'state', game, visible: !document.hidden })
  }
  receive(raw: string) {
    if (raw.length > 64000) return
    let m: Msg
    try {
      m = JSON.parse(raw)
    } catch {
      return
    }
    if (!m || typeof m.type !== 'string') return
    this.last = now()
    if (m.type === 'full') {
      this.fail('В комнате уже двое. Проверь код.')
      return
    }
    if (m.type === 'exit') {
      this.connected = false
      this.fail('Друг вышел из комнаты. Создай новую.')
      return
    }
    if (
      m.type === 'hello' &&
      this.host &&
      typeof m.token === 'string' &&
      m.token.length === 36
    ) {
      if (this.state.token && this.state.token !== m.token) return
      this.state.token = m.token
      this.connected = true
      this.visible = !!m.visible
      this.persist()
      this.sync()
      this.ping()
    } else if (m.type === 'ping') {
      this.visible = !!m.visible
      this.send({
        type: 'pong',
        t: m.t,
        visible: !document.hidden,
        left: this.game.left,
        revision: this.game.revision,
      })
    } else if (m.type === 'pong' && typeof m.t === 'number') {
      this.lastAck = now()
      this.rtt = Math.max(0, Math.round(now() - m.t))
      this.confirmed = this.rtt < 4000
      this.visible = !!m.visible
      if (
        !this.host &&
        this.active &&
        m.revision === this.game.revision &&
        typeof m.left === 'number'
      )
        this.game.left = Math.max(0, m.left - this.rtt / 2)
    } else if (m.type === 'state' && !this.host && m.game) {
      this.connected = true
      this.visible = !!m.visible
      this.state.game = m.game
      if (
        this.game.players[1].time >= 0 ||
        this.pending?.epoch !== epoch(this.game)
      )
        this.pending = undefined
      this.persist()
    } else if (m.type === 'action' && this.host && this.connected && m.action) {
      if (this.active && act(this.game, 1, m.action, this.db, this.rtt / 2))
        this.persist()
      this.sync()
    }
    this.refresh()
  }
  action(op: Action['op'], value?: Action['value']) {
    const a = { op, value, epoch: epoch(this.game) }
    if (this.host) {
      if (
        (this.active || (this.game.phase === 'lobby' && op !== 'ready')) &&
        act(this.game, 0, a, this.db)
      ) {
        this.persist()
        if (this.connected) this.sync()
      }
    } else if (this.active) {
      if (op === 'answer') {
        if (this.pending) return
        this.pending = a
        this.sentAt = now()
      }
      this.send({ type: 'action', action: a })
    }
    this.refresh()
  }
  loop = () => {
    const t = now(),
      dt = t - this.prev
    this.prev = t
    if (this.stopped || this.fatal) return
    if (this.wire && t - Math.min(this.last, this.lastAck) > 4800) {
      this.drop()
      return
    }
    if (this.wire && t - this.lastAck > 2300) this.confirmed = false
    if (this.wire && t - this.beat > 700) this.ping()
    // Retry an unacknowledged answer only in the same round. The host accepts it once.
    if (this.active && this.pending && t - this.sentAt > 900) {
      this.sentAt = t
      this.send({ type: 'action', action: this.pending })
    }
    if (!this.state.manual && !document.hidden && t > this.retryAt) {
      if (!this.peer || this.peer.destroyed) {
        this.retryAt = t + 5000
        this.open()
      } else if (this.peer.disconnected) {
        this.retryAt = t + 4000
        try {
          this.peer.reconnect()
        } catch {}
      } else if (!this.wire && !this.host && this.peer.open) this.dial()
      else if (!this.peer.open && t - this.since > 10000) {
        this.status = 'PeerJS не отвечает. Попробуй прямую связь.'
        this.peer.destroy()
        this.retryAt = t + 3000
      }
    }
    if (this.active && dt < 1200 && t - this.last < 2400) {
      if (this.host) {
        if (
          t - this.lastSave > 1000 &&
          ['play', 'reveal'].includes(this.game.phase)
        ) {
          this.lastSave = t
          this.persist()
        }
        if (tick(this.game, dt, this.db)) {
          this.persist()
          this.sync()
        }
      } else this.game.left = Math.max(0, this.game.left - dt)
    }
    if (t - this.paint > 180) {
      this.paint = t
      this.refresh()
    }
  }
  async direct(input?: string) {
    try {
      if (input && this.host && this.rtc) {
        await this.rtc.setRemoteDescription(JSON.parse(input))
        return
      }
      this.wire = undefined
      this.rtc?.close()
      this.connected = this.confirmed = false
      this.fatal = false
      this.localText = ''
      this.status = 'Прямая связь • одна сеть Wi-Fi'
      const pc = (this.rtc = new RTCPeerConnection({ iceServers: [] }))
      const setup = (ch: RTCDataChannel) => {
        const w = { send: (v: string) => ch.send(v), close: () => ch.close() }
        ch.onopen = () => this.bind(w)
        ch.onmessage = (e) => {
          if (this.wire === w) this.receive(e.data)
        }
        ch.onclose = () => {
          if (this.wire === w) this.drop()
        }
      }
      pc.onicecandidate = (e) => {
        if (!e.candidate && this.rtc === pc) {
          this.localText = JSON.stringify(pc.localDescription)
          this.refresh()
        }
      }
      pc.onconnectionstatechange = () => {
        if (pc === this.rtc && pc.connectionState === 'failed')
          this.fail('Ключ устарел или сеть блокирует WebRTC. Повтори обмен.')
      }
      if (this.host) {
        setup(pc.createDataChannel('duel'))
        await pc.setLocalDescription(await pc.createOffer())
      } else if (input) {
        pc.ondatachannel = (e) => setup(e.channel)
        await pc.setRemoteDescription(JSON.parse(input))
        await pc.setLocalDescription(await pc.createAnswer())
      }
    } catch {
      this.status = 'Не удалось прочитать ключ. Скопируй его целиком.'
      this.refresh()
    }
  }
}
