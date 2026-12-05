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

## What it runs, stores and sends

- **Sends:** nothing. The plugin makes no network calls. It reads the usage figures Claude Code already has for the session and draws them in the band above the prompt.
- **Stores:** in the plugin's own store on your computer, the last usage figures (percent used and reset time for each window) and the detected time zone. That way a new session shows the bars right away.
- **Runs:** one program, and only under WSL when `TZ` doesn't name a valid time zone. It reads the Windows time zone so that reset times match the clock you see, because WSL often keeps a different zone:

  ```
  powershell.exe -NoProfile -NonInteractive -Command "[void][Windows.Globalization.Calendar,Windows.Globalization,ContentType=WindowsRuntime]; ([Windows.Globalization.Calendar]::new()).GetTimeZone()"
  ```

  It's limited to 15 seconds. If PowerShell can't be reached, the plugin uses the time zone Claude Code runs in. On macOS, Linux outside WSL and Windows, it runs nothing.
