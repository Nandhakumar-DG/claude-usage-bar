import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Limit } from '../types'

const limits = atom({ plugin: 'usage-bar', key: 'limits' } as const, [] as Limit[])
// The detected time zone for reset times; empty until detection finishes.
const zone = atom({ plugin: 'usage-bar', key: 'zone' } as const, '')
// The time of the last minute tick. The band reads it, so each tick redraws the
// band even when no response came: reset times that have passed clear, and
// "today" follows the clock past midnight.
const minute = atom({ plugin: 'usage-bar', key: 'minute' } as const, 0)
const MINUTE_MS = 60_000

const LABELS: Record<string, string> = {
  five_hour: 'Session (5hr)',
  seven_day: 'Weekly (7 day)',
  spend_limit: 'Spend limit',
}
const ORDER = ['five_hour', 'seven_day', 'spend_limit']
const WARN_AT = 75
const ALERT_AT = 90

// Hex, not theme keys: VS Code drew the theme keys as greys.
const TRACK = '#484848'
// Bar sizes are in text lines. VS Code's line here measured 23.33 device
// pixels, so each value is a whole number of pixels on that line: a part pixel
// is rounded up on one row and down on the next, and the bars come out unequal.
const LINE_PX = 23.33
const px = (n: number) => n / LINE_PX
// Bar thickness inside its 1px border: 5px, the same at any width.
const BAR_HEIGHT = px(5)
// Room between the bars, in text lines.
const ROW_GAP = px(5)
// Column widths in characters, in the proportional font VS Code, desktop and
// mobile use (the band is not drawn in the terminal).
const LABEL_CELLS = 12
// Space between label, bar, percent and reset text, in characters.
const COL_GAP = 1
const PERCENT_CELLS = 4
const RESETS_CELLS = 24.5
// The bar's shortest length, in characters. Below it the reset time wraps
// onto its own line under the bar instead of squeezing the bar further.
const BAR_MIN_CELLS = 16
function color(percent: number): string {
  if (percent >= ALERT_AT) return '#e5484d'
  if (percent >= WARN_AT) return '#e5a50a'
  return '#198be9'
}

// Reset times are shown in the device's time zone, found in this order:
// 1. the TZ variable, when it names a real zone;
// 2. under WSL, the Windows zone: WSL keeps its own (often America/Los_Angeles),
//    which is not the clock the person sees;
// 3. the zone the engine itself runs in.
function isZone(name: string | undefined): name is string {
  if (!name) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: name })
    return true
  } catch {
    return false
  }
}

async function detectZone($: EngineInterface): Promise<string | undefined> {
  const tz = await $.env.get('TZ')
  if (isZone(tz)) return tz
  if (await $.env.get('WSL_DISTRO_NAME')) {
    try {
      // The one program this plugin runs; the README names it.
      const { exitCode, stdout } = await $.process.run(
        [
          'powershell.exe',
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          '[void][Windows.Globalization.Calendar,Windows.Globalization,ContentType=WindowsRuntime]; ([Windows.Globalization.Calendar]::new()).GetTimeZone()',
        ],
        { timeoutMs: 15000 },
      )
      const name = stdout.trim()
      if (exitCode === 0 && isZone(name)) return name
    } catch {
      // powershell.exe not reachable: fall through to the engine's own zone.
    }
  }
  return undefined
}

const systemZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

// "Resets at 10:50 PM" today, "Resets Wed, Dec 9 at 1:30 PM" on another day.
function resets(resetsAt: string | undefined, timeZone: string, now: number): string {
  if (!resetsAt) return ''
  const ms = Date.parse(resetsAt)
  if (Number.isNaN(ms)) return ''
  const when = new Date(Math.round(ms / 60000) * 60000)
    const time = when.toLocaleTimeString('en-US', { timeZone, hour: 'numeric', minute: '2-digit' })
  const dayOf = (d: Date) => d.toLocaleDateString('en-US', { timeZone })
  if (dayOf(when) === dayOf(new Date(now))) return `Resets at ${time}`
  const day = when.toLocaleDateString('en-US', { timeZone, weekday: 'short', month: 'short', day: 'numeric' })
  return `Resets ${day} at ${time}`
}

function sorted(list: readonly Limit[]): Limit[] {
  const rank = (k: string) => (ORDER.includes(k) ? ORDER.indexOf(k) : ORDER.length)
  return [...list].sort((a, b) => rank(a.kind) - rank(b.kind))
}

async function store($: EngineInterface, next: readonly Limit[]) {
  const before = await read($, limits)
  for (const limit of next) {
    const was = before.find(l => l.kind === limit.kind)?.percentUsed ?? 0
    if (was < ALERT_AT && limit.percentUsed >= ALERT_AT) {
      $.ui.toast(`${LABELS[limit.kind] ?? limit.kind} usage at ${Math.round(limit.percentUsed)}%`)
    }
  }
  const plain = next.map(l => ({ kind: l.kind, percentUsed: l.percentUsed, resetsAt: l.resetsAt }))
  await update($, limits, () => plain)
  // Kept across sessions too, so a new session (/clear, a restart) shows the
  // last known bars at once instead of nothing until the next API response.
  await $.store.set(STORE_LIMITS, plain).catch(() => undefined)
}

const STORE_LIMITS = 'limits'
const STORE_ZONE = 'zone'

const clockNow = ($: EngineInterface) => $.clock.now().catch(() => Date.now())

// A window whose reset time has passed has started over, so it reads 0% until
// the next response says otherwise.
function expire(list: readonly Limit[], now: number): Limit[] {
  return list.map(l => {
    const at = l.resetsAt ? Date.parse(l.resetsAt) : NaN
    return !Number.isNaN(at) && at <= now ? { kind: l.kind, percentUsed: 0 } : l
  })
}

// The last limits any session saw.
async function remembered($: EngineInterface, now: number): Promise<Limit[]> {
  const saved = await $.store.get(STORE_LIMITS).catch(() => undefined)
  if (!Array.isArray(saved)) return []
  return expire(
    (saved as Limit[]).filter(l => l && typeof l.kind === 'string' && typeof l.percentUsed === 'number'),
    now,
  )
}

// Once a minute, on the minute (a second past it, so a reset due at :00 has
// passed), with or without prompts. A reload stops `every` and runs
// session.start again, which starts a fresh one.
let ticking: { cancel: () => void } | undefined
async function startTicking($: EngineInterface) {
  ticking?.cancel()
  const tick = () => {
    void (async () => {
      const now = await clockNow($)
      const held = await read($, limits)
      const fresh = expire(held, now)
      if (fresh.some((l, i) => l !== held[i])) await update($, limits, () => fresh)
      await update($, minute, () => now)
    })().catch(() => undefined)
  }
  const now = await clockNow($)
  const first = MINUTE_MS - (now % MINUTE_MS) + 1000
  ticking = $.clock.after(first, () => {
    tick()
    ticking = $.clock.every(MINUTE_MS, tick)
  })
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    // Seed from what earlier sessions saw, before anything slow.
    const seed = await remembered($, await clockNow($))
    if (seed.length > 0 && (await read($, limits)).length === 0) await update($, limits, () => seed)
    const savedZone = await $.store.get(STORE_ZONE).catch(() => undefined)
    if (isZone(savedZone as string | undefined)) await update($, zone, () => savedZone as string)
    // Not awaited: asking Windows takes a second or two, and the band redraws
    // when the zone arrives.
    void detectZone($)
      .then(async found => {
        if (!found) return
        await update($, zone, () => found)
        await $.store.set(STORE_ZONE, found).catch(() => undefined)
      })
      .catch(() => undefined)
    await startTicking($)
    const usage = await $.session.usage()
    if (usage.rateLimits.length > 0) await store($, usage.rateLimits)
    return result
  })

  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('rateLimits')) await store($, e.rateLimits)
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    // Not in the terminal: there a status line already shows usage, and the
    // bars draw as solid blocks of colour.
    if (e.surface === 'terminal') return next(e)
    // /clear wipes the session's values and raises no session.start, so when
    // the session holds none yet the band draws what the last session saw.
    const now = (await read($, minute)) || (await clockNow($))
    const held = await read($, limits)
    const list = held.length > 0 ? expire(held, now) : await remembered($, now)
    const savedZone = await $.store.get(STORE_ZONE).catch(() => undefined)
    const timeZone =
      (await read($, zone)) || (isZone(savedZone as string | undefined) ? (savedZone as string) : systemZone())
    if (e.props.hasSurvey || list.length === 0) return next(e)

    const { Box, Text } = $.ui.resolve(e)

    return (
      <Box flexDirection="column" rowGap={ROW_GAP} backgroundColor="background">
        {sorted(list).map(limit => {
          const percent = Math.round(Math.max(0, Math.min(100, limit.percentUsed)))
          return (
            <Box key={limit.kind} flexDirection="row" flexWrap="wrap" alignItems="center" columnGap={COL_GAP} width="100%">
              <Box width={LABEL_CELLS}>
                <Text>{LABELS[limit.kind] ?? limit.kind}</Text>
              </Box>
              <Box
                flexGrow={1}
                minWidth={BAR_MIN_CELLS}
                alignSelf="center"
                height={BAR_HEIGHT}
                borderStyle="round"
                borderColor={TRACK}
                backgroundColor={TRACK}
                overflow="hidden"
              >
                {percent > 0 ? (
                  <Box
                    width={`${percent}%`}
                    height="100%"
                    borderStyle="round"
                    borderColor={color(percent)}
                    backgroundColor={color(percent)}
                  />
                ) : null}
              </Box>
              <Box width={PERCENT_CELLS}>
                <Text>{`${Math.round(limit.percentUsed)}%`}</Text>
              </Box>
              <Box minWidth={RESETS_CELLS} flexDirection="row">
                <Text dimColor>{resets(limit.resetsAt, timeZone, now)}</Text>
              </Box>
            </Box>
          )
        })}
      </Box>
    )
  })
}
