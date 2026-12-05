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
// The terminal band, in cells: the percent column, and the bar's shortest length.
const TERM_PERCENT_CELLS = 4
const TERM_BAR_MIN_CELLS = 10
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

// Windows zone names, as tzutil.exe prints them, to IANA zones: the "001"
// (default) rows of CLDR's windowsZones.xml.
const WINDOWS_ZONES: Record<string, string> = {
  "Dateline Standard Time": "Etc/GMT+12",
  "UTC-11": "Etc/GMT+11",
  "Aleutian Standard Time": "America/Adak",
  "Hawaiian Standard Time": "Pacific/Honolulu",
  "Marquesas Standard Time": "Pacific/Marquesas",
  "Alaskan Standard Time": "America/Anchorage",
  "UTC-09": "Etc/GMT+9",
  "Pacific Standard Time (Mexico)": "America/Tijuana",
  "UTC-08": "Etc/GMT+8",
  "Pacific Standard Time": "America/Los_Angeles",
  "US Mountain Standard Time": "America/Phoenix",
  "Mountain Standard Time (Mexico)": "America/Mazatlan",
  "Mountain Standard Time": "America/Denver",
  "British Columbia Standard Time": "America/Vancouver",
  "Yukon Standard Time": "America/Whitehorse",
  "Alberta Standard Time": "America/Edmonton",
  "Central America Standard Time": "America/Guatemala",
  "Central Standard Time": "America/Chicago",
  "Easter Island Standard Time": "Pacific/Easter",
  "Central Standard Time (Mexico)": "America/Mexico_City",
  "Canada Central Standard Time": "America/Regina",
  "Manitoba Standard Time": "America/Winnipeg",
  "SA Pacific Standard Time": "America/Bogota",
  "Eastern Standard Time (Mexico)": "America/Cancun",
  "Eastern Standard Time": "America/New_York",
  "Haiti Standard Time": "America/Port-au-Prince",
  "Cuba Standard Time": "America/Havana",
  "US Eastern Standard Time": "America/Indianapolis",
  "Turks And Caicos Standard Time": "America/Grand_Turk",
  "Paraguay Standard Time": "America/Asuncion",
  "Atlantic Standard Time": "America/Halifax",
  "Venezuela Standard Time": "America/Caracas",
  "Central Brazilian Standard Time": "America/Cuiaba",
  "SA Western Standard Time": "America/La_Paz",
  "Pacific SA Standard Time": "America/Santiago",
  "Newfoundland Standard Time": "America/St_Johns",
  "Tocantins Standard Time": "America/Araguaina",
  "E. South America Standard Time": "America/Sao_Paulo",
  "SA Eastern Standard Time": "America/Cayenne",
  "Argentina Standard Time": "America/Buenos_Aires",
  "Greenland Standard Time": "America/Godthab",
  "Montevideo Standard Time": "America/Montevideo",
  "Magallanes Standard Time": "America/Punta_Arenas",
  "Saint Pierre Standard Time": "America/Miquelon",
  "Bahia Standard Time": "America/Bahia",
  "UTC-02": "Etc/GMT+2",
  "Azores Standard Time": "Atlantic/Azores",
  "Cape Verde Standard Time": "Atlantic/Cape_Verde",
  "UTC": "Etc/UTC",
  "GMT Standard Time": "Europe/London",
  "Greenwich Standard Time": "Atlantic/Reykjavik",
  "Sao Tome Standard Time": "Africa/Sao_Tome",
  "Morocco Standard Time": "Africa/Casablanca",
  "W. Europe Standard Time": "Europe/Berlin",
  "Central Europe Standard Time": "Europe/Budapest",
  "Romance Standard Time": "Europe/Paris",
  "Central European Standard Time": "Europe/Warsaw",
  "W. Central Africa Standard Time": "Africa/Lagos",
  "Jordan Standard Time": "Asia/Amman",
  "GTB Standard Time": "Europe/Bucharest",
  "Middle East Standard Time": "Asia/Beirut",
  "Egypt Standard Time": "Africa/Cairo",
  "E. Europe Standard Time": "Europe/Chisinau",
  "Syria Standard Time": "Asia/Damascus",
  "West Bank Standard Time": "Asia/Hebron",
  "South Africa Standard Time": "Africa/Johannesburg",
  "FLE Standard Time": "Europe/Kiev",
  "Israel Standard Time": "Asia/Jerusalem",
  "South Sudan Standard Time": "Africa/Juba",
  "Kaliningrad Standard Time": "Europe/Kaliningrad",
  "Sudan Standard Time": "Africa/Khartoum",
  "Libya Standard Time": "Africa/Tripoli",
  "Namibia Standard Time": "Africa/Windhoek",
  "Arabic Standard Time": "Asia/Baghdad",
  "Turkey Standard Time": "Europe/Istanbul",
  "Arab Standard Time": "Asia/Riyadh",
  "Belarus Standard Time": "Europe/Minsk",
  "Russian Standard Time": "Europe/Moscow",
  "E. Africa Standard Time": "Africa/Nairobi",
  "Iran Standard Time": "Asia/Tehran",
  "Arabian Standard Time": "Asia/Dubai",
  "Astrakhan Standard Time": "Europe/Astrakhan",
  "Azerbaijan Standard Time": "Asia/Baku",
  "Russia Time Zone 3": "Europe/Samara",
  "Mauritius Standard Time": "Indian/Mauritius",
  "Saratov Standard Time": "Europe/Saratov",
  "Georgian Standard Time": "Asia/Tbilisi",
  "Volgograd Standard Time": "Europe/Volgograd",
  "Caucasus Standard Time": "Asia/Yerevan",
  "Afghanistan Standard Time": "Asia/Kabul",
  "West Asia Standard Time": "Asia/Tashkent",
  "Ekaterinburg Standard Time": "Asia/Yekaterinburg",
  "Pakistan Standard Time": "Asia/Karachi",
  "Qyzylorda Standard Time": "Asia/Qyzylorda",
  "India Standard Time": "Asia/Calcutta",
  "Sri Lanka Standard Time": "Asia/Colombo",
  "Nepal Standard Time": "Asia/Katmandu",
  "Central Asia Standard Time": "Asia/Bishkek",
  "Bangladesh Standard Time": "Asia/Dhaka",
  "Omsk Standard Time": "Asia/Omsk",
  "Myanmar Standard Time": "Asia/Rangoon",
  "SE Asia Standard Time": "Asia/Bangkok",
  "Altai Standard Time": "Asia/Barnaul",
  "W. Mongolia Standard Time": "Asia/Hovd",
  "North Asia Standard Time": "Asia/Krasnoyarsk",
  "N. Central Asia Standard Time": "Asia/Novosibirsk",
  "Tomsk Standard Time": "Asia/Tomsk",
  "China Standard Time": "Asia/Shanghai",
  "North Asia East Standard Time": "Asia/Irkutsk",
  "Singapore Standard Time": "Asia/Singapore",
  "W. Australia Standard Time": "Australia/Perth",
  "Taipei Standard Time": "Asia/Taipei",
  "Ulaanbaatar Standard Time": "Asia/Ulaanbaatar",
  "Aus Central W. Standard Time": "Australia/Eucla",
  "Transbaikal Standard Time": "Asia/Chita",
  "Tokyo Standard Time": "Asia/Tokyo",
  "North Korea Standard Time": "Asia/Pyongyang",
  "Korea Standard Time": "Asia/Seoul",
  "Yakutsk Standard Time": "Asia/Yakutsk",
  "Cen. Australia Standard Time": "Australia/Adelaide",
  "AUS Central Standard Time": "Australia/Darwin",
  "E. Australia Standard Time": "Australia/Brisbane",
  "AUS Eastern Standard Time": "Australia/Sydney",
  "West Pacific Standard Time": "Pacific/Port_Moresby",
  "Tasmania Standard Time": "Australia/Hobart",
  "Vladivostok Standard Time": "Asia/Vladivostok",
  "Lord Howe Standard Time": "Australia/Lord_Howe",
  "Bougainville Standard Time": "Pacific/Bougainville",
  "Russia Time Zone 10": "Asia/Srednekolymsk",
  "Magadan Standard Time": "Asia/Magadan",
  "Norfolk Standard Time": "Pacific/Norfolk",
  "Sakhalin Standard Time": "Asia/Sakhalin",
  "Central Pacific Standard Time": "Pacific/Guadalcanal",
  "Russia Time Zone 11": "Asia/Kamchatka",
  "New Zealand Standard Time": "Pacific/Auckland",
  "UTC+12": "Etc/GMT-12",
  "Fiji Standard Time": "Pacific/Fiji",
  "Chatham Islands Standard Time": "Pacific/Chatham",
  "UTC+13": "Etc/GMT-13",
  "Tonga Standard Time": "Pacific/Tongatapu",
  "Samoa Standard Time": "Pacific/Apia",
  "Line Islands Standard Time": "Pacific/Kiritimati",
}

async function detectZone($: EngineInterface): Promise<string | undefined> {
  const tz = await $.env.get('TZ')
  if (isZone(tz)) return tz
  if (await $.env.get('WSL_DISTRO_NAME')) {
    try {
      // The one program this plugin runs, with fixed arguments; the README names it.
      // It prints the Windows zone name, such as "India Standard Time", with
      // "_dstoff" added when daylight saving is turned off.
      const { exitCode, stdout } = await $.process.run(['tzutil.exe', '/g'], { timeoutMs: 15000 })
      const name = WINDOWS_ZONES[stdout.trim().replace(/_dstoff$/, '')]
      if (exitCode === 0 && isZone(name)) return name
    } catch {
      // tzutil.exe not reachable: fall through to the engine's own zone.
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

    if (e.surface === 'terminal') {
      // The terminal draws in whole cells: a Box bar there is a solid block of
      // colour, so the bar is a line of ━ instead, coloured up to the percent.
      const rows = sorted(list).map(limit => ({
        kind: limit.kind,
        label: LABELS[limit.kind] ?? limit.kind,
        percent: Math.round(Math.max(0, Math.min(100, limit.percentUsed))),
        resets: resets(limit.resetsAt, timeZone, now),
      }))
      const labelCells = Math.max(...rows.map(r => r.label.length))
      const resetsCells = Math.max(...rows.map(r => r.resets.length))
      // Label, gap, bar, gap, percent, gap, reset time: the bar takes the rest,
      // as it grows to fill the row on the other surfaces.
      const fixed = labelCells + 1 + 1 + TERM_PERCENT_CELLS
      // Drop the reset times before squeezing the bar below its shortest length.
      const showResets = e.props.bodyColumns - fixed - 1 - resetsCells >= TERM_BAR_MIN_CELLS
      const barCells = Math.max(
        TERM_BAR_MIN_CELLS,
        e.props.bodyColumns - fixed - (showResets ? 1 + resetsCells : 0),
      )
      return (
        <Box flexDirection="column">
          {rows.map(row => {
            const filled = Math.round((row.percent / 100) * barCells)
            // Half-cell caps at both ends, as the pill's rounded ends on the
            // other surfaces: ╺ starts the line at the cell's middle, ╸ ends it there.
            const line = '╺' + '━'.repeat(barCells - 2) + '╸'
            return (
              <Box key={row.kind} flexDirection="row">
                <Text>{row.label.padEnd(labelCells + 1)}</Text>
                <Text color={color(row.percent)}>{line.slice(0, filled)}</Text>
                <Text color={TRACK}>{line.slice(filled)}</Text>
                <Text>{` ${`${row.percent}%`.padEnd(TERM_PERCENT_CELLS)}`}</Text>
                {showResets && row.resets ? <Text dimColor>{` ${row.resets}`}</Text> : null}
              </Box>
            )
          })}
        </Box>
      )
    }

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
