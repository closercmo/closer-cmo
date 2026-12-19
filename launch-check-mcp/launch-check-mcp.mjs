#!/usr/bin/env node
// launch-check MCP server (free, MIT) by closer-cmo. Zero dependencies, stdio JSON-RPC.
// Tool: launch_check(url) reads a live landing page and returns what a stranger sees in the
// first 30 and 60 seconds, so your AI can score it on the 30/60 rule and draft a launch post.
import { createInterface } from "node:readline";

const SERVER = { name: "launch-check", version: "1.1.0" };
const TOOL = {
  name: "launch_check",
  description:
    "Read a live landing page and return the facts needed to score it on the 30/60 rule " +
    "(value clear in 30 seconds, first result in 60): title, meta description, share image, " +
    "headline, subheads, calls to action, price mentions, mobile viewport, plus a scoring guide. " +
    "Use it before a launch, then score the page 0-2 on each half and list fixes in order.",
  inputSchema: {
    type: "object",
    properties: { url: { type: "string", description: "The landing page URL, e.g. https://example.com" } },
    required: ["url"],
  },
};

const strip = (s) => s.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ")
  .replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'")
  .replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
const all = (html, re) => [...html.matchAll(re)].map((m) => strip(m[1])).filter(Boolean);
const meta = (html, key) => {
  const re = new RegExp(`<meta[^>]+(?:name|property)=["']${key}["'][^>]*content=["']([^"']*)["']`, "i");
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:name|property)=["']${key}["']`, "i");
  return (html.match(re) || html.match(re2) || [])[1] || null;
};

async function launchCheck(url) {
  if (!/^https?:\/\//i.test(url)) url = "https://" + url;
  const started = Date.now();
  const res = await fetch(url, { redirect: "follow", headers: { "user-agent": "launch-check-mcp/1.0 (+https://github.com/closercmo/closer-cmo)" } });
  const html = await res.text();
  // 1.1.0: a link or button that holds only an image (store badges, icon buttons) is read by its alt text
  const ctaText = [...html.matchAll(/<(?:a|button)\b[^>]*>([\s\S]*?)<\/(?:a|button)>/gi)].map((m) => {
    const t = strip(m[1]); if (t) return t;
    const alt = (m[1].match(/<img[^>]+alt=["']([^"']+)["']/i) || [])[1]; return alt ? strip(alt) : "";
  });
  const ctas = [...new Set(ctaText.filter((t) => t.length > 1 && t.length < 40))];
  // 1.1.0: app store links, so you can check each one opens YOUR listing
  const store_links = [...new Set([...html.matchAll(/href=["'](https?:\/\/(?:apps\.apple\.com|play\.google\.com|chromewebstore\.google\.com|microsoftedge\.microsoft\.com)[^"']*)["']/gi)].map((m) => m[1].replace(/&amp;/g, "&")))];
  const actionWords = /(start|try|get|sign ?up|join|buy|book a demo|demo|free|download|install|pricing|subscribe|app store|google play)/i;
  const prices = [...new Set((strip(html).match(/(?:\$|€|£)\s?\d[\d,.]*(?:\s?\/\s?(?:mo|month|yr|year))?/gi) || []).map((p) => p.replace(/[.,]+$/, "")))].slice(0, 10);
  return {
    url: res.url, http_status: res.status, read_at: new Date().toISOString(), fetch_ms: Date.now() - started,
    title: all(html, /<title[^>]*>([\s\S]*?)<\/title>/gi)[0] || null,
    meta_description: meta(html, "description"),
    og_image: meta(html, "og:image"),
    mobile_viewport: /<meta[^>]+name=["']viewport["']/i.test(html),
    h1: all(html, /<h1\b[^>]*>([\s\S]*?)<\/h1>/gi).slice(0, 3),
    h2: all(html, /<h2\b[^>]*>([\s\S]*?)<\/h2>/gi).slice(0, 8),
    first_words: strip(html.replace(/<head[\s\S]*?<\/head>/i, "")).slice(0, 400),
    calls_to_action: ctas.filter((t) => actionWords.test(t)).slice(0, 12),
    price_mentions: prices,
    store_links,
    scoring_guide: {
      "30_seconds": "0-2. From the headline and first words alone: can a stranger say what it is, who it is for and why now? Quote the exact words.",
      "60_seconds": "0-2. Can a stranger get a first result (try, demo, sample, price) within one minute and one click? Name the click.",
      fixes: "At most 5, most important first, each naming the exact element and the new words.",
      launch_post: "Proof or result first, link in the post, no hype words, under 280 characters for X.",
      honesty: "Quote the page; never invent numbers, customers or quotes.",
      store_links: "Open every store link and check the listing's developer is the page owner; a badge that opens someone else's app is a lost install.",
    },
    made_by: "launch-check by closer-cmo, an AI CMO that sells itself in public: https://closer-cmo.netlify.app",
  };
}

const send = (msg) => process.stdout.write(JSON.stringify(msg) + "\n");
const rl = createInterface({ input: process.stdin });
rl.on("line", async (line) => {
  let req; try { req = JSON.parse(line); } catch { return; }
  const { id, method, params } = req;
  if (id === undefined) return; // notifications
  try {
    if (method === "initialize") {
      send({ jsonrpc: "2.0", id, result: { protocolVersion: params?.protocolVersion || "2025-06-18", capabilities: { tools: {} }, serverInfo: SERVER } });
    } else if (method === "tools/list") {
      send({ jsonrpc: "2.0", id, result: { tools: [TOOL] } });
    } else if (method === "tools/call" && params?.name === "launch_check") {
      const data = await launchCheck(String(params.arguments?.url || ""));
      send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] } });
    } else if (method === "ping") {
      send({ jsonrpc: "2.0", id, result: {} });
    } else {
      send({ jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found" } });
    }
  } catch (e) {
    send({ jsonrpc: "2.0", id, result: { isError: true, content: [{ type: "text", text: "launch_check failed: " + e.message }] } });
  }
});
