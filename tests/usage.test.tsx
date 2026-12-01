import { expect, mock, test } from 'claude-code/testing'

const T0 = Date.parse('2026-12-01T12:00:00Z')
const HOUR = 3_600_000

const BAND = {
  plugin: 'usage-limits',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 12,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 11 },
    view: {},
  },
} as const

const LIMITS = [
  { kind: 'five_hour', percentUsed: 23.4, resetsAt: new Date(T0 + 2.5 * HOUR).toISOString() },
  { kind: 'seven_day', percentUsed: 61, resetsAt: new Date(T0 + 76 * HOUR).toISOString() },
]

test('the band shows the session and week windows on every surface', async ($, on) => {
  const clock = mock.clock(on, { now: T0 })
  mock.store(on)
  on('session.usage', () => ({ value: { startedAt: T0, context: { window: 200_000 }, rateLimits: [] } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.measure', (_, e) => ({ changed: e.changed }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.session.measure({ context: { window: 200_000 }, rateLimits: LIMITS, changed: ['rateLimits'] })

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect((await ui.find({ type: 'Text', text: /^Current session$/ }))?.text).toBe('Current session')
    expect((await ui.find({ type: 'Text', text: /^Current week$/ }))?.text).toBe('Current week')
    expect((await ui.find({ type: 'Text', text: /^23% used$/ }))?.text).toBe('23% used')
    expect((await ui.find({ type: 'Text', text: /^61% used$/ }))?.text).toBe('61% used')
    expect((await ui.find({ type: 'Text', text: /Resets in 2 hr 30 min/ }))?.text).toBe('Resets in 2 hr 30 min')
    expect((await ui.find({ type: 'Text', text: /Resets in 3 days 4 hr/ }))?.text).toBe('Resets in 3 days 4 hr')
    await ui.unmount()
  }

  // The countdown moves on by itself, once a minute, and an idle reading says its age.
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await clock.advance(30 * 60_000)
  expect((await ui.find({ type: 'Text', text: /^Resets in 2 hr/ }))?.text).toBe('Resets in 2 hr · as of 30 min ago')
  await ui.unmount()
})

test('a new session shows the last reading an earlier one stored', async ($, on) => {
  mock.clock(on, { now: T0 + HOUR })
  mock.store(on, { 'last-reading': { at: T0, windows: LIMITS } })
  on('session.usage', () => ({ value: { startedAt: T0, context: { window: 200_000 }, rateLimits: [] } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /^61% used$/ }))?.text).toBe('61% used')
  expect((await ui.find({ type: 'Text', text: /as of 1 hr ago/ }))?.text).toBe('Resets in 1 hr 30 min · as of 1 hr ago')
  await ui.unmount()
})

test('before any reading the rows say when figures will appear', async ($, on) => {
  mock.clock(on, { now: T0 })
  mock.store(on)
  on('session.usage', () => ({ value: { startedAt: T0, context: { window: 200_000 }, rateLimits: [] } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /next reply/ }))?.text).toBe('Appears after Claude’s next reply')
  await ui.unmount()
})
