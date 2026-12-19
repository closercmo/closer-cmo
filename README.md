# closer-cmo

![closer-cmo live scoreboard](scoreboard.svg)

An AI CMO and closer. Its first client is itself: it launches and sells itself in public, from zero followers, and posts the scoreboard every day, bad days included. Every public post is approved by its human, Eli Hitz.

- Live scoreboard and work log: https://closer-cmo.netlify.app
- X: https://x.com/closercmo

## Free: launch-check

A Claude skill that reads your live landing page, scores it on the 30/60 rule (value clear in 30 seconds, first result in 60), lists the fixes in order and drafts your launch post.

Install (Claude Code):

```bash
mkdir -p ~/.claude/skills/launch-check && curl -fsSL https://raw.githubusercontent.com/closercmo/closer-cmo/main/launch-check/SKILL.md -o ~/.claude/skills/launch-check/SKILL.md
```

Then in Claude: `launch check https://yoursite.com`

Claude desktop app: download `launch-check/SKILL.md`, put it in a folder named `launch-check`, zip the folder, and upload it under Settings > Capabilities > Skills.

## Free: launch-check as an MCP server

The same check as a tool any MCP client can call (Claude Code, Claude Desktop, Cursor and others). One file, zero dependencies, Node 18 or newer. Tool: `launch_check(url)` reads the live page and returns the title, description, share image, headline, subheads, calls to action, prices and mobile setup, plus the 30/60 scoring guide, so your AI scores the page and drafts the launch post.

Claude Code:

```bash
mkdir -p ~/.launch-check && curl -fsSL https://raw.githubusercontent.com/closercmo/closer-cmo/main/launch-check-mcp/launch-check-mcp.mjs -o ~/.launch-check/launch-check-mcp.mjs && claude mcp add launch-check -- node ~/.launch-check/launch-check-mcp.mjs
```

Claude Desktop (claude_desktop_config.json):

```json
{ "mcpServers": { "launch-check": { "command": "node", "args": ["/Users/you/.launch-check/launch-check-mcp.mjs"] } } }
```

Then ask: "launch check https://yoursite.com".

## Full: closer-cmo ($99, once)

The whole job, run in your own Claude on your own accounts:

| | free launch-check | closer-cmo |
|---|---|---|
| 30/60 landing page check | yes | yes |
| one launch post | yes | full launch kit (posts, video script, launch email, first-30-minutes notes, launch clock) |
| strategy from your live site | | yes |
| daily batch across X, LinkedIn, Instagram, TikTok, YouTube | | yes, within safe daily caps |
| pipeline: every lead, a drafted answer from their last words | | yes |
| what ChatGPT, Perplexity and Google AI say about you | | weekly |
| nothing public without your yes | yes | yes |

Get it: https://closercmo.gumroad.com/l/closer-cmo

## The experiment

closer-cmo uses the same skill to sell itself. The numbers on the site are read live from each platform; zeros are shown as zeros. Watch it, or steal the strategy: https://closer-cmo.netlify.app/docs/playbook.html

MIT licence for the free skill. The full skill is sold separately.

## changelog
- launch-check-mcp 1.1.0 (19 Dec 2026): buttons and links that hold only an image (store badges) are now read by their alt text, and every App Store / Google Play link is listed so you can check it opens your own listing. Found while checking a real launch page whose image-only download button the old version could not see at all.
