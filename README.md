# How to install Usage Bar in Claude Code

Dec 5, 2026 · @Nandhakumar

## What Usage Bar is

Usage Bar is a Claude Code plugin. It shows how much of your 5-hour session and weekly plan you have used, as colored bars above the prompt, with the time each one resets.

You do not need to download or clone anything. Claude Code fetches the plugin from GitHub when you install it.

You need:

- Claude Code (terminal, VS Code, or the desktop app)
- A Claude subscription plan. With an API key there are no plan limits to show.

The bars show up in the terminal, VS Code, the desktop app and mobile.

## Install it

Pick the one place you use Claude Code and follow those steps. Installing once covers every project.

### Option A: From a terminal (easiest)

Copy these two lines into any terminal and press Enter after each:

```
claude plugin marketplace add Nandhakumar-DG/claude-usage-bar
claude plugin install usage-bar@claude-usage-bar
```

The first line tells Claude Code where the plugin lives. The second installs it.

### Option B: Inside a Claude Code terminal session

Type these at the Claude Code prompt, one at a time:

```
/plugin marketplace add Nandhakumar-DG/claude-usage-bar
/plugin install usage-bar@claude-usage-bar
```

### Option C: In VS Code

The `/plugin` command doesn't work in VS Code, so use the menu:

1. Open **Manage Plugins**.
2. Go to the **Marketplaces** tab and add `Nandhakumar-DG/claude-usage-bar`.
3. Go to the **Plugins** tab and install **usage-bar**. Choose the **user** scope so it works in every project.

### Option D: In the Claude desktop app

1. Click **+** next to the prompt box.
2. Choose **Plugins**, then **Add marketplace**.
3. Enter `Nandhakumar-DG/claude-usage-bar`.
4. Click **Add plugin** on **usage-bar**.

## After installing

1. Run `/reload-plugins`, or close Claude Code and open a new session.
2. Send a message. Two bars appear above the prompt: the 5-hour session and the week, each with its reset time.

## How it looks

In VS Code:

![Usage Bar in VS Code: session and weekly bars above the prompt, with reset times](docs/images/vscode.png)

In the terminal:

![Usage Bar in the terminal: session and weekly bars above the prompt, with reset times](docs/images/terminal.png)

What the colors mean:

| Color | Usage |
| --- | --- |
| Blue | under 75% |
| Amber | 75% to 89% |
| Red | 90% and up (you also get a pop-up notice) |

## Update or remove it

To get the newest version, run:

```
claude plugin marketplace update claude-usage-bar
claude plugin update usage-bar@claude-usage-bar
```

To remove it, run `claude plugin uninstall usage-bar@claude-usage-bar`.

## Privacy

The plugin sends nothing anywhere and makes no network calls. It only reads the usage numbers Claude Code already has and saves the last ones on your computer, so the bars show right away in a new session.

Source and full details: [github.com/Nandhakumar-DG/claude-usage-bar](https://github.com/Nandhakumar-DG/claude-usage-bar)
