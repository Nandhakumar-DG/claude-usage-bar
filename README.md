# usage-bar

A Claude Code plugin that shows your **5-hour session** and **weekly plan** usage as colored bars above the prompt, with the time each window resets.

- Blue under 75%, amber from 75%, red from 90%; a toast when a window crosses 90%
- Reset times in your local time zone (under WSL, the Windows time zone)
- Keeps the last known bars across `/clear` and restarts, and clears a window when its reset time passes
- Drawn in the terminal CLI, VS Code, the desktop app and mobile; in the terminal the bars are lines of `━` cells that fill the width
- Needs a Claude subscription plan; with an API key there are no plan limits to show

## Install

From a shell:

```
claude plugin marketplace add Nandhakumar-DG/claude-usage-bar
claude plugin install usage-bar@claude-usage-bar
```

At the prompt of a Claude Code terminal session:

```
/plugin marketplace add Nandhakumar-DG/claude-usage-bar
/plugin install usage-bar@claude-usage-bar
```

In VS Code, where `/plugin` isn't available: open **Manage Plugins** → **Marketplaces**, add `Nandhakumar-DG/claude-usage-bar`, then install **usage-bar** from the **Plugins** tab with the user scope.

In the desktop app: click **+** next to the prompt box → **Plugins** → **Add marketplace** with `Nandhakumar-DG/claude-usage-bar` → **Add plugin**.

Then run `/reload-plugins` or start a new session.

To update later: `claude plugin marketplace update claude-usage-bar`, then `claude plugin update usage-bar@claude-usage-bar`.

## What it runs, stores and sends

- **Sends:** nothing, to nowhere. The plugin makes no network calls and has no way out of your computer. It reads the usage figures Claude Code already has for the session and draws them in the band above the prompt. It also shows a notice in Claude Code when a window passes 90%.
- **Stores:** in the plugin's own store on your computer, the last usage figures (percent used and reset time for each window) and the detected time zone. That way a new session shows the bars right away.
- **Runs:** one program, `tzutil.exe /g`, with those fixed arguments. It runs only under WSL, and only when `TZ` doesn't name a valid time zone. `tzutil.exe` is built into Windows, and `/g` only prints the current Windows time zone name, such as `India Standard Time`. It changes nothing. The plugin maps that name to an IANA zone with a table built in from Unicode CLDR. WSL often keeps a different zone from Windows, and this is how reset times match the clock you see. The call is limited to 15 seconds. If `tzutil.exe` can't be reached, the plugin uses the time zone Claude Code runs in. On macOS, Linux outside WSL and Windows, it runs nothing.
