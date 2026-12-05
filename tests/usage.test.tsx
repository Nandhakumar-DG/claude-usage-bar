import { expect, mock, test } from 'claude-code/testing'

const BAND = {
  plugin: 'usage-bar',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 12,
    bodyColumns: 80,
    scroll: { offset: 0, bodyRows: 12 },
    view: {},
  },
} as const

const START = { cwd: '/work', surface: 'terminal', isInteractive: true } as const

const LIMITS = [
  { kind: 'seven_day', percentUsed: 37, resetsAt: '2026-12-09T13:29:00Z' },
  { kind: 'five_hour', percentUsed: 92.5, resetsAt: '2026-12-04T22:49:00Z' },
]

test('the terminal draws each window as a line of cells sized to the band', async ($, on) => {
  mock.clock(on, { now: Date.parse('2026-12-04T12:00:00Z') })
  mock.env(on, { TZ: 'Asia/Kolkata' })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({ value: { rateLimits: [] } as never }))
  on('session.measure', (_, e) => ({ changed: e.changed }))
  await $.session.start(START as never)
  await $.session.measure({ context: { percent: 10 } as never, rateLimits: LIMITS, changed: ['rateLimits'] })

  // 80 cells: label 15, bar, percent 5, then 1 + 28 for "Resets Wed, Dec 9 at 6:59 PM".
  const wide = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await wide.find({ type: 'Text', text: /^Session \(5hr\)\s+$/ }))?.text).toBe('Session (5hr)  ')
  expect((await wide.find({ type: 'Text', text: /^Weekly \(7 day\)\s+$/ }))?.text).toBe('Weekly (7 day) ')
  expect((await wide.find({ type: 'Text', text: /^ 93%\s*$/ }))?.text).toBe(' 93% ')
  expect((await wide.find({ type: 'Text', text: /^ 37%\s*$/ }))?.text).toBe(' 37% ')
  expect((await wide.find({ type: 'Text', text: /Resets Wed, Dec 9 at 6:59 PM$/ }))?.text).toBe(' Resets Wed, Dec 9 at 6:59 PM')
  // Bar of 80 - 15 - 5 - 29 = 31 cells, half-cell caps at each end: 93% fills
  // 29 of them, the track the other 2.
  expect((await wide.find({ type: 'Text', text: /^╺━{28}$/ }))?.text.length).toBe(29)
  expect((await wide.find({ type: 'Text', text: /^━╸$/ }))?.text.length).toBe(2)
  await wide.unmount()

  // Too narrow for the reset times: they go, the bar keeps its shortest length.
  const narrow = await $.ui.mount({ ...BAND, surface: 'terminal', props: { ...BAND.props, bodyColumns: 40 } })
  expect(await narrow.find({ type: 'Text', text: /Resets/ })).toBeUndefined()
  expect((await narrow.find({ type: 'Text', text: /^ 93%\s*$/ }))?.text).toBe(' 93% ')
  await narrow.unmount()
})

test('the band draws both windows, session first, on the other surfaces', async ($, on) => {
  const toasts: unknown[] = []
  mock.clock(on, { now: Date.parse('2026-12-04T12:00:00Z') })
  mock.env(on, { TZ: 'Asia/Kolkata' })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({ value: { rateLimits: [] } as never }))
  on('session.measure', (_, e) => ({ changed: e.changed }))
  on('ui.toast', (_, e) => (toasts.push(e), { value: undefined }))
  await $.session.start(START as never)

  await $.session.measure({
    context: { percent: 10 } as never,
    rateLimits: LIMITS,
    changed: ['rateLimits'],
  })

  for (const surface of ['desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })

    expect((await ui.find({ type: 'Text', text: /^Session \(5hr\)$/ }))?.text).toBe('Session (5hr)')
    expect((await ui.find({ type: 'Text', text: /^Weekly \(7 day\)$/ }))?.text).toBe('Weekly (7 day)')
    expect((await ui.find({ type: 'Text', text: /^93%$/ }))?.text).toBe('93%')
    expect((await ui.find({ type: 'Text', text: /^37%$/ }))?.text).toBe('37%')
    expect((await ui.find({ type: 'Text', text: /^Resets Wed, Dec 9 at 6:59 PM$/ }))?.text).toBe('Resets Wed, Dec 9 at 6:59 PM')
    await ui.unmount()
  }

  expect(toasts.length).toBe(1)
})

test('the band stays empty off a subscription', async ($, on) => {
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine</Text>
  })

  const ui = await $.ui.mount({ ...BAND, surface: 'vscode' })

  expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
  await ui.unmount()
})

test('under WSL the reset times follow the Windows zone, not WSL\'s', async ($, on) => {
  mock.env(on, { WSL_DISTRO_NAME: 'Ubuntu' })
  const ran: string[][] = []
  on('process.run', (_, e) => {
    ran.push([...e.argv])
    return { value: { exitCode: 0, stdout: 'India Standard Time', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({ value: { rateLimits: [] } as never }))
  on('session.measure', (_, e) => ({ changed: e.changed }))

  await $.session.start(START as never)
  await $.session.measure({ context: { percent: 10 } as never, rateLimits: LIMITS, changed: ['rateLimits'] })

  const ui = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(ran[0]).toEqual(['tzutil.exe', '/g'])
  expect((await ui.find({ type: 'Text', text: /^Resets Wed/ }))?.text).toBe('Resets Wed, Dec 9 at 6:59 PM')
  await ui.unmount()
})

test('a new session (/clear) draws the last known bars before any response', async ($, on) => {
  mock.env(on, { TZ: 'Asia/Kolkata' })
  const saved = new Map<string, unknown>([
    ['limits', [
      { kind: 'five_hour', percentUsed: 40, resetsAt: '2999-01-01T00:00:00Z' },
      { kind: 'seven_day', percentUsed: 80, resetsAt: '2000-01-01T00:00:00Z' },
    ]],
  ])
  on('store.get', (_, e) => ({ value: saved.get(e.key) }))
  on('store.set', (_, e) => (saved.set(e.key, e.value), { value: undefined } as never))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({ value: { rateLimits: [] } as never }))

  await $.session.start(START as never)

  const ui = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect((await ui.find({ type: 'Text', text: /^Session \(5hr\)$/ }))?.text).toBe('Session (5hr)')
  expect((await ui.find({ type: 'Text', text: /^40%$/ }))?.text).toBe('40%')
  // The weekly window's reset time has passed: it has started over.
  expect((await ui.find({ type: 'Text', text: /^0%$/ }))?.text).toBe('0%')
  await ui.unmount()
})

test('/clear raises no session.start: the band draws the saved bars by itself', async ($, on) => {
  mock.env(on, { TZ: 'Asia/Kolkata' })
  const saved = new Map<string, unknown>([
    ['limits', [
      { kind: 'five_hour', percentUsed: 12, resetsAt: '2999-01-01T00:00:00Z' },
      { kind: 'seven_day', percentUsed: 46, resetsAt: '2999-01-02T00:00:00Z' },
    ]],
  ])
  on('store.get', (_, e) => ({ value: saved.get(e.key) }))

  // No session.start, no response yet: only the band drawing.
  const ui = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect((await ui.find({ type: 'Text', text: /^12%$/ }))?.text).toBe('12%')
  expect((await ui.find({ type: 'Text', text: /^46%$/ }))?.text).toBe('46%')
  await ui.unmount()
})

test('with no prompts, the minute tick clears a window once its reset time passes', async ($, on) => {
  const clock = mock.clock(on, { now: Date.parse('2026-12-04T22:10:30Z') })
  mock.env(on, { TZ: 'Asia/Kolkata' })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({ value: { rateLimits: [] } as never }))
  on('session.measure', (_, e) => ({ changed: e.changed }))
  await $.session.start(START as never)
  await $.session.measure({
    context: { percent: 10 } as never,
    rateLimits: [
      { kind: 'five_hour', percentUsed: 40, resetsAt: '2026-12-04T22:20:00Z' },
      { kind: 'seven_day', percentUsed: 46, resetsAt: '2026-12-09T08:00:00Z' },
    ],
    changed: ['rateLimits'],
  })

  const ui = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect((await ui.find({ type: 'Text', text: /^40%$/ }))?.text).toBe('40%')
  // 22:10Z is 3:40 AM on Dec 5 in Kolkata, the same day as the reset.
  expect((await ui.find({ type: 'Text', text: /^Resets at 3:50 AM$/ }))?.text).toBe('Resets at 3:50 AM')

  // Five minutes on, nothing sent: still counting down.
  await clock.advance(5 * 60_000)
  expect((await ui.find({ type: 'Text', text: /^40%$/ }))?.text).toBe('40%')

  // Past 22:20Z, still nothing sent: the window has started over.
  await clock.advance(6 * 60_000)
  expect(await ui.find({ type: 'Text', text: /^40%$/ })).toBeUndefined()
  expect((await ui.find({ type: 'Text', text: /^0%$/ }))?.text).toBe('0%')
  expect(await ui.find({ type: 'Text', text: /^Resets at 3:50 AM$/ })).toBeUndefined()
  expect((await ui.find({ type: 'Text', text: /^46%$/ }))?.text).toBe('46%')
  await ui.unmount()
})
