import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { UsageReading, UsageWindow } from '../types'

// The last reading of the account's rate-limit windows. Kept in $.state for
// the drawing and in $.store so a new session shows it before its first reply.
const reading = atom({ plugin: 'usage-limits', key: 'reading' } as const, null, {
  shape: 'reading-1',
})
// Bumped once a minute so the "Resets in ..." countdown redraws on its own.
const tick = atom({ plugin: 'usage-limits', key: 'tick' } as const, 0)

const STORE_KEY = 'last-reading'

const ROWS = [
  { kind: 'five_hour', label: 'Current session' },
  { kind: 'seven_day', label: 'Current week' },
] as const

type Row = {
  label: string
  percent: number | null
  shown: string
  reset: string
  isMaxed: boolean
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

function isReading(value: unknown): value is UsageReading {
  if (typeof value !== 'object' || value === null) return false
  const v = value as { windows?: unknown; at?: unknown }

  return Array.isArray(v.windows) && typeof v.at === 'number'
}

function toReading(windows: readonly UsageWindow[], at: number): UsageReading {
  return {
    at,
    windows: windows.map(w =>
      w.resetsAt === undefined
        ? { kind: w.kind, percentUsed: w.percentUsed }
        : { kind: w.kind, percentUsed: w.percentUsed, resetsAt: w.resetsAt },
    ),
  }
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

// "3 hr 12 min", "4 days 2 hr", "45 min": relative, so no time zone is needed.
function span(ms: number): string {
  if (ms < MINUTE) return 'less than a minute'
  const days = Math.floor(ms / DAY)
  const hours = Math.floor((ms % DAY) / HOUR)
  const minutes = Math.floor((ms % HOUR) / MINUTE)
  if (days > 0) return hours > 0 ? `${plural(days, 'day', 'days')} ${hours} hr` : plural(days, 'day', 'days')
  if (hours > 0) return minutes > 0 ? `${hours} hr ${minutes} min` : `${hours} hr`

  return `${minutes} min`
}

function rowsOf(last: UsageReading | null, now: number): Row[] {
  return ROWS.map(({ kind, label }) => {
    const w = last?.windows.find(one => one.kind === kind)
    if (!w) {
      return {
        label,
        percent: null,
        shown: '–',
        reset: last ? 'Not reported for this plan' : 'Appears after Claude’s next reply',
        isMaxed: false,
      }
    }
    const resetAt = w.resetsAt ? Date.parse(w.resetsAt) : NaN
    const hasReset = Number.isFinite(resetAt) && resetAt <= now
    const percent = hasReset ? 0 : Math.max(0, w.percentUsed)
    // Claude shows whole percents and never rounds a window up to full.
    const whole = percent >= 100 ? Math.round(percent) : Math.min(99, Math.round(percent))
    let reset = ''
    if (hasReset) reset = 'Window has reset'
    else if (Number.isFinite(resetAt)) reset = `Resets in ${span(resetAt - now)}`
    if (last && now - last.at > 10 * MINUTE && !hasReset) {
      reset += `${reset ? ' · ' : ''}as of ${span(now - last.at)} ago`
    }

    return { label, percent, shown: `${whole}% used`, reset, isMaxed: percent >= 100 }
  })
}

// A thin rounded bar like the one on Claude's Usage settings page; it follows
// the app's light or dark scheme on its own.
function barSvg(percent: number | null, width: number, isMaxed: boolean): string {
  const height = 8
  const p = Math.min(100, Math.max(0, percent ?? 0))
  const fill = p <= 0 ? 0 : Math.min(width, Math.max(height, Math.round((width * p) / 100)))
  const light = isMaxed ? '#c4413b' : '#2c84db'
  const dark = isMaxed ? '#e5625c' : '#4a9ff5'

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    `<style>.t{fill:rgba(31,30,29,0.12)}.f{fill:${light}}` +
    `@media (prefers-color-scheme:dark){.t{fill:rgba(255,255,255,0.14)}.f{fill:${dark}}}</style>` +
    `<rect class="t" width="${width}" height="${height}" rx="${height / 2}"/>` +
    (fill > 0 ? `<rect class="f" width="${fill}" height="${height}" rx="${height / 2}"/>` : '') +
    `</svg>`
  )
}

const LABEL_COLS = 16
const PERCENT_COLS = 9

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const usage = await $.session.usage()
    if (usage.rateLimits.length > 0) {
      const fresh = toReading(usage.rateLimits, await $.clock.now())
      await update($, reading, () => fresh)
      await $.store.set(STORE_KEY, fresh)
    } else if ((await read($, reading)) === null) {
      const stored = await $.store.get(STORE_KEY)
      if (isReading(stored)) await update($, reading, () => stored)
    }
    $.clock.every(MINUTE, () => {
      void update($, tick, n => n + 1)
    })

    return next(e)
  })

  // Pushed by the engine after each turn and whenever a window moves a point.
  on('session.measure', async ($, e, next) => {
    if (e.rateLimits.length > 0) {
      const at = await $.clock.now()
      const fresh = toReading(e.rateLimits, at)
      await update($, reading, () => fresh)
      await $.store.set(STORE_KEY, fresh)
    }

    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)

    await read($, tick)
    const rows = rowsOf(await read($, reading), await $.clock.now())
    const els = $.ui.resolve(e)
    const columns = e.props.bodyColumns

    if (!('Svg' in els)) {
      // Terminal: Claude Code's own /usage look, a bar of block cells.
      const { Box, Text } = els
      const resetCols = 26
      const bar = Math.max(8, Math.min(40, columns - LABEL_COLS - PERCENT_COLS - resetCols - 4))

      return (
        <Box flexDirection="column">
          {rows.map(row => {
            const filled = row.percent === null ? 0 : Math.round((Math.min(100, row.percent) / 100) * bar)
            const color = row.isMaxed ? 'error' : 'suggestion'

            return (
              <Box flexDirection="row" gap={1}>
                <Box width={LABEL_COLS} flexShrink={0}>
                  <Text bold wrap="truncate-end">{row.label}</Text>
                </Box>
                <Box flexShrink={0}>
                  <Text>
                    <Text color={color}>{'█'.repeat(filled)}</Text>
                    <Text color="subtle">{'░'.repeat(bar - filled)}</Text>
                  </Text>
                </Box>
                <Box width={PERCENT_COLS} flexShrink={0} justifyContent="flex-end">
                  <Text>{row.shown}</Text>
                </Box>
                <Box flexGrow={1} flexShrink={1} marginLeft={1}>
                  <Text dimColor wrap="truncate-end">{row.reset}</Text>
                </Box>
              </Box>
            )
          })}
        </Box>
      )
    }

    // Desktop, editor and phone: the Usage settings layout, a label with its
    // reset time under it, a thin rounded bar, and "N% used" at the right.
    const { Box, Text, Svg } = els
    const isNarrow = columns < 56
    const labelCols = isNarrow ? 15 : 20
    const width = Math.round(Math.max(72, Math.min(460, (columns - labelCols - 14) * 6.5)))

    return (
      <Box flexDirection="column" gap={1} paddingX={1} paddingY={0}>
        {rows.map(row => (
          <Box flexDirection="row" alignItems="center" gap={2}>
            <Box flexDirection="column" width={labelCols} flexShrink={0}>
              <Text size="footnote" weight="medium" wrap="truncate-end">
                {row.label}
              </Text>
              <Text size="caption" dimColor wrap="truncate-end">
                {row.reset}
              </Text>
            </Box>
            <Box flexGrow={1} flexShrink={1}>
              <Svg
                source={barSvg(row.percent, width, row.isMaxed)}
                alt={`${row.label}: ${row.shown}`}
                width={width}
                height={8}
              />
            </Box>
            <Box flexShrink={0} width={10} justifyContent="flex-end">
              <Text size="footnote" dimColor tabular>
                {row.shown}
              </Text>
            </Box>
          </Box>
        ))}
      </Box>
    )
  })
}
