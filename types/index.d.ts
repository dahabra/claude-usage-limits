/** One rate-limit window as last reported: `five_hour` or `seven_day`. */
export type UsageWindow = { kind: string; percentUsed: number; resetsAt?: string }

/** The windows of the last reading and when it was taken (epoch ms). */
export type UsageReading = { windows: UsageWindow[]; at: number }

declare module 'claude-code' {
  interface PluginState {
    'usage-limits': {
      reading: Shaped<UsageReading | null>
      tick: number
    }
  }
}
