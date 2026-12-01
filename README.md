# grokSebCoding

Slack coding agent powered by the Grok (xAI) API. It works in Slack code channels (code, diff and HTML preview tabs) and pushes code to repositories in the `sebslack26` GitHub organization. All GitHub calls are locked to that org.

## Setup

1. Create the Slack app from `manifest.json` at https://api.slack.com/apps (Create New App, From a manifest). Enable Socket Mode and generate an app-level token with `connections:write`.
2. Install the app to the workspace and copy the bot token.
3. `cp .env.example .env` and fill in `SLACK_BOT_TOKEN`, `SLACK_APP_TOKEN`, `XAI_API_KEY` and `GITHUB_TOKEN` (a token with write access to the org's repos).
4. `npm install && npm start`

## Usage

`/code <task>`, @mention, DM, or the *New code task* shortcut. Ask it to push to GitHub and it creates a repo, commits to a branch and opens a PR in `sebslack26`.
