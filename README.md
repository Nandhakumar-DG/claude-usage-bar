# usage-bar

A Claude Code plugin that shows your **5-hour session** and **weekly plan** usage as colored bars above the prompt, with the time each window resets.

- Blue under 75%, amber from 75%, red from 90%; a toast when a window crosses 90%
- Reset times in your local time zone (under WSL, the Windows time zone)
- Keeps the last known bars across `/clear` and restarts, and clears a window when its reset time passes
- Drawn in VS Code, the desktop app and mobile (the terminal already has a status line for this)
- Needs a Claude subscription plan; with an API key there are no plan limits to show

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install usage-bar --marketplace Nandhakumar-DG/claude-usage-bar
```

Answer `y` to add the marketplace, then press Enter to pick the user scope.

From a shell:

```
claude plugin install usage-bar --marketplace Nandhakumar-DG/claude-usage-bar
```

In the desktop app: click **+** next to the prompt box → **Plugins** → **Add marketplace** with `Nandhakumar-DG/claude-usage-bar` → **Add plugin**.
