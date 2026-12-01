# Usage limits band for Claude Code

A Claude Code mod that keeps your plan usage in view. A small band sits right
above the prompt with two rows, laid out like Claude's **Settings → Usage** page:

- **Current session**: the 5-hour window, with "N% used" and "Resets in 2 hr 30 min"
- **Current week**: the 7-day window, with "N% used" and "Resets in 3 days 4 hr"

In the desktop app, VS Code and on mobile each row shows the label with its reset
time under it, a thin rounded bar that follows light and dark mode, and the percent
used. In a terminal the bar is drawn with block characters. The bar turns red when
a limit is reached, and the countdown updates every minute.

The figures come from the rate-limit readings Claude's replies carry, so a fresh
install fills in after Claude's next reply. The last reading is kept, so a new
session shows it straight away and says how old it is once it is more than ten
minutes old. Session and week limits are reported on Claude subscription plans.

## Install

At the prompt of a terminal session:

```
/plugin install usage-limits --marketplace dahabra/claude-usage-limits
```

Answer `y` to add the marketplace, then choose the user scope so it loads in every
session.

From a shell:

```bash
claude plugin install usage-limits --marketplace dahabra/claude-usage-limits
```

In the desktop app, where `/plugin` does not run: click **+** next to the prompt box,
then **Plugins**, **Add marketplace** with `dahabra/claude-usage-limits`,
then **Add plugin**.

For Claude Code cloud sessions, add these lines to the environment's setup script:

```bash
claude plugin marketplace add dahabra/claude-usage-limits || true
claude plugin install usage-limits@claude-usage-limits || true
```

## Develop

```bash
claude plugin validate .
```

```bash
claude plugin test .
```
