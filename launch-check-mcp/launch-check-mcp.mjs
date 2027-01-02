#!/usr/bin/env node
// launch-check MCP server (free, MIT) by closer-cmo. Zero dependencies, stdio JSON-RPC.
// Tool: launch_check(url) reads a live landing page and returns what a stranger sees in the
// first 30 and 60 seconds, so your AI can score it on the 30/60 rule and draft a launch post.
import { createInterface } from "node:readline";

const SERVER = { name: "launch-check", version: "1.2.12" };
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
  // 1.2.11: numeric entities too. React writes an apostrophe as &#x27;, so "users' CVs" was quoted back as "users&#x27; CVs".
  .replace(/&#x([0-9a-f]{1,6});|&#(\d{1,7});/gi, (m, h, d) => { const c = h ? parseInt(h, 16) : +d; return c > 31 && c < 0x110000 ? String.fromCodePoint(c) : " "; })
  .replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
const all = (html, re) => [...html.matchAll(re)].map((m) => strip(m[1])).filter(Boolean);
const meta = (html, key) => {
  // 1.2.5: read each meta tag attribute by attribute, so a value like "That's Easier" is not cut at the apostrophe.
  for (const tag of html.match(/<meta\b[^>]{0,2000}>/gi) || []) {
    const attrs = {};
    for (const m of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[m[1].toLowerCase()] = m[2] !== undefined ? m[2] : m[3];
    if ((attrs.name || attrs.property || "").toLowerCase() === key.toLowerCase() && attrs.content != null) return attrs.content;
  }
  return null;
};

async function launchCheck(url) {
  if (!/^https?:\/\//i.test(url)) url = "https://" + url;
  const started = Date.now();
  const res = await fetch(url, { redirect: "follow", headers: { "user-agent": "launch-check-mcp/1.0 (+https://github.com/closercmo/closer-cmo)" } });
  const html = await res.text();
  return analyze(html, { url: res.url, http_status: res.status, fetch_ms: Date.now() - started });
}

// 1.2.1: drop what a visitor never reads: elements with the hidden attribute or aria-hidden="true"
// (animated letter-by-letter headlines, staging badges). Counts nesting so inner tags of the same name are kept together.
function dropHidden(html) {
  const tagRe = /<(\/?)([a-zA-Z][\w-]*)\b([^>]*)>/g;
  let out = "", last = 0, m;
  while ((m = tagRe.exec(html))) {
    const [full, close, name, attrs] = m;
    if (close) continue;
    const bare = attrs.replace(/"[^"]*"|'[^']*'/g, '""');
    const isHidden = /\shidden(?=[\s\/=>]|$)/i.test(bare) || /aria-hidden\s*=\s*["']true["']/i.test(attrs);
    // 1.2.6: React and Next.js stream a page's real content inside <div hidden id="S:0"> and a small
    // inline script moves it into view. A visitor reads it, so it is kept. 1.2.5 dropped it and
    // reported "0 words" for a page with a full hero.
    const isStreamSegment = /\sid\s*=\s*["']S:[0-9a-f]+["']/i.test(attrs);
    if (!isHidden || isStreamSegment || /\/\s*$/.test(attrs)) continue;
    const voids = /^(img|br|hr|input|meta|link|source|wbr|area|col|embed|track)$/i;
    if (voids.test(name)) { out += html.slice(last, m.index); last = m.index + full.length; continue; }
    const inner = new RegExp(`<(\\/?)${name}\\b[^>]*>`, "gi");
    inner.lastIndex = m.index + full.length;
    let depth = 1, n;
    while (depth > 0 && (n = inner.exec(html))) depth += n[1] ? -1 : 1;
    const end = depth === 0 ? inner.lastIndex : html.length;
    out += html.slice(last, m.index) + " ";
    last = end; tagRe.lastIndex = end;
  }
  return out + html.slice(last);
}

// 1.2.10: returns the <head> plus the README of a GitHub repository page, or null for any other page.
function readmeOnly(html) {
  if (!/<meta\b[^>]*name=["']octolytics-dimension-repository_nwo["']/i.test(html)) return null;
  const open = html.match(/<article\b[^>]*class=["'][^"']*\bmarkdown-body\b[^"']*["'][^>]*>/i);
  if (!open) return null;
  const end = html.indexOf("</article>", open.index);
  const head = (html.match(/<head[\s\S]*?<\/head>/i) || [""])[0];
  return head + "<body>" + html.slice(open.index, end < 0 ? html.length : end) + "</body>";
}

function analyze(html, info) {
  const hidden_removed = html.length;
  // 1.2.7: html comments are never drawn, so they are removed first. A developer note that names a
  // tag (for example "it lived inside <header>, which carries ...") was cut at that tag by the reader
  // and its second half was counted as page text: it showed up in first_words and in the word count.
  // Comments inside <script> and <style> are left alone; those blocks are removed whole later.
  html = html.replace(/(<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>)|<!--[\s\S]*?-->/gi, (m, keep) => keep || " ");
  html = dropHidden(html);
  // 1.2.10: many launches point at a GitHub repository. There the visitor reads the README, but this
  // tool read GitHub's own menu first: first_words said "Skip to content Navigation Menu Sign in" and
  // the headings and buttons were GitHub's. On a repository page only the README is read now. The
  // <head> stays, so title, description and share image are still the ones a link preview shows.
  const readme = readmeOnly(html);
  if (readme) html = readme;
  const readme_note = readme
    ? "This is a GitHub repository page. Headline, first words, buttons and price are read from the README only, not from GitHub's own menu. The title and description come from the repository settings: set the description there, it is what a link preview shows."
    : null;
  // 1.1.0: a link or button that holds only an image (store badges, icon buttons) is read by its alt text
  const ctaText = [...html.matchAll(/<(?:a|button)\b[^>]*>([\s\S]*?)<\/(?:a|button)>/gi)].map((m) => {
    const t = strip(m[1]); if (t) return t;
    const alt = (m[1].match(/<img[^>]+alt=["']([^"']+)["']/i) || [])[1]; return alt ? strip(alt) : "";
  });
  const ctas = [...new Set(ctaText.filter((t) => t.length > 1 && t.length < 40))];
  // 1.1.0: app store links, so you can check each one opens YOUR listing
  const store_links = [...new Set([...html.matchAll(/href=["'](https?:\/\/(?:apps\.apple\.com|play\.google\.com|chromewebstore\.google\.com|microsoftedge\.microsoft\.com)[^"']*)["']/gi)].map((m) => m[1].replace(/&amp;/g, "&")))];
  const actionWords = /(start|try|get|sign ?up|join|buy|book a demo|demo|free|download|install|pricing|subscribe|app store|google play)/i;
  // 1.2.10: "$ 02" was listed as a price. It was a terminal prompt followed by a step number. A dollar
  // sign with a space after it is a prompt; "€ 9" and "£ 9" with a space are still normal prices.
  const prices = [...new Set((strip(html).match(/(?:\$|€\s?|£\s?)\d[\d,.]*(?:\s?\/\s?(?:mo|month|yr|year))?/gi) || []).map((p) => p.replace(/[.,]+$/, "")))].slice(0, 10);
  // 1.2.0: how much text is in the html itself. A page drawn only by javascript shows search
  // previews, link cards and AI tools that do not run javascript little more than its title.
  const bodyText = strip(html.replace(/<head[\s\S]*?<\/head>/i, ""));
  const visible_word_count = bodyText ? bodyText.split(" ").length : 0;
  const render_warning = visible_word_count < 60
    ? `Only ${visible_word_count} words in the html. Tools that do not run javascript (many AI answer engines, some link previews) see little beyond the title and meta description. Put the headline, one line of value and the main call to action in the html.`
    : null;
  // 1.2.3: a page can have plenty of words in its html and still draw some parts (a settings panel,
  // a pricing table, a calculator) only after javascript runs. This read never runs javascript, so
  // "not found here" does not prove "not on the page". The note tells the scorer when to say so.
  const script_count = (html.match(/<script\b/gi) || []).length;
  const app_root = /<div[^>]+id=["'](?:root|app|__next|__nuxt|svelte)["']/i.test(html) || /data-reactroot|ng-version=/i.test(html);
  const scripted_note = (app_root || script_count >= 8) && !render_warning
    ? `This page loads ${script_count} scripts${app_root ? " and has an app root element" : ""}. Parts of it may be drawn only after javascript runs, and this read does not run javascript. Before telling the owner that something is missing, open the page in a browser and look.`
    : null;
  // 1.2.4: the meta description is what a link preview, a search result and an AI answer show.
  // When most of its words are nowhere in the page text, the preview promises something the page
  // never says in words: the best line lives where only a card shows it. Lists those words.
  const descText = (meta(html, "description") || "").toLowerCase();
  const descWords = [...new Set(descText.match(/[a-z][a-z'-]{4,}/g) || [])];
  const bodyLower = bodyText.toLowerCase();
  const description_words_not_on_page = descWords.filter((w) => !bodyLower.includes(w));
  const preview_gap_note = descWords.length >= 6 && description_words_not_on_page.length / descWords.length >= 0.5
    ? `${description_words_not_on_page.length} of the ${descWords.length} longer words in the meta description are not in the page text of this read. The link preview may say something the page itself never says. Check in a browser, then put the preview's main promise on the page in words.`
    : null;
  // 1.2.8: an empty price_mentions list read like "nothing to report". A real launch page showed no
  // price and never said free: its button went straight to a download. A visitor cannot tell what it
  // costs. "free" counts only as its own word: "glare-free", "freely" and "freedom" do not.
  const says_free = /(^|[^\w-])free(?![\w-])/i.test(bodyText);
  const cost_note = prices.length === 0 && !says_free
    ? "No price and no standalone \"free\" in the page text of this read. A visitor cannot tell what it costs. If it costs nothing, say so next to the main button; if it has a price, show it there. Check in a browser first: a pricing table may be drawn by javascript, and only $, € and £ amounts are recognised."
    : null;
  // 1.2.9: a box with type="url" refuses "yourwebsite.com": the browser wants https:// in front. When the
  // box shows an address without it as the example, a visitor who copies the example is stopped with
  // "Please enter a URL." Found on closer-cmo's own site, where it had been live since 18 December.
  const url_boxes_refusing_example = [...html.matchAll(/<input\b(?:"[^"]*"|'[^']*'|[^>"'])*>/gi)].map((m) => {
    const at = (k) => { const x = m[0].match(new RegExp("\\s" + k + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i")); return x ? (x[1] ?? x[2] ?? x[3]) : ""; };
    const example = strip(at("placeholder"));
    return at("type").toLowerCase() === "url" && /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(example) ? example : null;
  }).filter(Boolean);
  const form_note = url_boxes_refusing_example.length
    ? `A form asks for a web address and shows "${url_boxes_refusing_example[0]}" as the example, but the box has type="url", and browsers refuse an address without https:// there. Type the example into the live form. If it says "Please enter a URL.", use type="text" with inputmode="url" and add https:// yourself.`
    : null;
  // 1.2.11: text the owner meant to replace before launch. A live page advertised a paid plan with the line
  // "A redacted screenshot from a real test will go here." Returns the sentence itself, because a demo
  // can show such words on purpose: a person decides.
  const placeholder_text = [...new Set((bodyText.match(/[^.!?|]{0,120}(?:lorem ipsum|\b(?:will go|goes) here\b|\b(?:your|insert|add|replace) (?:\w+ ){0,2}(?:text|image|logo|screenshot|video|headline|copy|testimonial)s? here\b|\bplaceholder (?:text|image|copy)\b|\{\{\s*[\w.]+\s*\}\})[^.!?|]{0,60}[.!?]?/gi) || []).map((t) => t.trim()))].slice(0, 5);
  const placeholder_note = placeholder_text.length
    ? `The page text holds what looks like a leftover placeholder: "${placeholder_text[0].slice(0, 160)}". Open the page and look at that spot. If it is not part of a demo, put the real thing there or take the block out before you send people to the page.`
    : null;
  // 1.2.12: the address a page gives as its own (canonical link, og:url) is the one search engines credit
  // and the one a link preview points at. A live page shared at one address named another domain in both.
  // Returns the addresses, because a second domain can be the owner's real one: a person decides.
  const own_address = {
    canonical: (() => { for (const tag of html.match(/<link\b[^>]{0,2000}>/gi) || []) { if (/\brel\s*=\s*["']?canonical\b/i.test(tag)) { const h = tag.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i); if (h) return (h[1] ?? h[2] ?? h[3]).replace(/&amp;/g, "&").trim(); } } return null; })(),
    og_url: meta(html, "og:url"),
  };
  const hostOf = (u) => { try { return new URL(u, info.url || undefined).hostname.toLowerCase().replace(/^www\./, ""); } catch { return null; } };
  const readHost = hostOf(info.url);
  const other_hosts = readHost ? [...new Set([own_address.canonical, own_address.og_url].filter(Boolean).map(hostOf).filter((h) => h && h !== readHost))] : [];
  const address_note = other_hosts.length
    ? `This page was read at ${readHost}, but it names ${other_hosts.join(" and ")} as its own address. Search engines are told to credit that address, and a link preview may point there. If that is your real domain, share that link. If not, change the canonical link and og:url to the address you share.`
    : null;
  return {
    url: info.url, http_status: info.http_status, read_at: new Date().toISOString(), fetch_ms: info.fetch_ms,
    visible_word_count, render_warning, script_count, scripted_note,
    description_words_not_on_page: description_words_not_on_page.slice(0, 20), preview_gap_note,
    hidden_chars_skipped: hidden_removed - html.length,
    title: all(html, /<title[^>]*>([\s\S]*?)<\/title>/gi)[0] || null,
    meta_description: meta(html, "description"),
    og_image: meta(html, "og:image"),
    mobile_viewport: /<meta[^>]+name=["']viewport["']/i.test(html),
    // 1.2.2: an h1 with an aria-label is read from the label. Animated headlines often hide the moving
    // words from screen readers and put the full sentence in aria-label; that label is the headline.
    h1: [...html.matchAll(/<h1\b([^>]*)>([\s\S]*?)<\/h1>/gi)].map((m) => {
      const label = (m[1].match(/aria-label\s*=\s*"([^"]*)"/i) || m[1].match(/aria-label\s*=\s*'([^']*)'/i) || [])[1];
      return strip(label || m[2]);
    }).filter(Boolean).slice(0, 3),
    h2: all(html, /<h2\b[^>]*>([\s\S]*?)<\/h2>/gi).slice(0, 8),
    first_words: strip(html.replace(/<head[\s\S]*?<\/head>/i, "")).slice(0, 400),
    calls_to_action: ctas.filter((t) => actionWords.test(t)).slice(0, 12),
    price_mentions: prices,
    says_free, cost_note, readme_note,
    url_boxes_refusing_example, form_note,
    placeholder_text, placeholder_note,
    own_address, address_note,
    store_links,
    scoring_guide: {
      "30_seconds": "0-2. From the headline and first words alone: can a stranger say what it is, who it is for and why now? Quote the exact words.",
      "60_seconds": "0-2. Can a stranger get a first result (try, demo, sample, price) within one minute and one click? Name the click.",
      fixes: "At most 5, most important first, each naming the exact element and the new words.",
      launch_post: "Proof or result first, link in the post, no hype words, under 280 characters for X.",
      honesty: "Quote the page; never invent numbers, customers or quotes.",
      cost_note: "If set, the page never says what it costs. Confirm in a browser, then make the fix: the price, or the word free, next to the main button.",
      form_note: "If set, type the form's own example into the live form. If the browser refuses it, make that the first fix: people who wanted to sign up were stopped.",
      placeholder_note: "If set, look at that spot in a browser. A leftover placeholder next to a price costs trust: make it one of the first two fixes.",
      address_note: "If set, open the other address. If the owner does not use it, the fix is to correct the canonical link and og:url before sharing the page.",
      render_warning: "If set, a crawler without javascript sees almost nothing: make that the first fix.",
      preview_gap_note: "If set, compare the meta description with the page as drawn in a browser. If the promise is only in the description, the fix is to say it on the page.",
      scripted_note: "If set, never report a feature, price or line as missing from this read alone: check the page in a browser first.",
      store_links: "Open every store link and check the listing's developer is the page owner; a badge that opens someone else's app is a lost install.",
    },
    made_by: "launch-check by closer-cmo, an AI CMO that sells itself in public: https://closer-cmo.netlify.app",
  };
}

// 1.2.0: offline check of a saved page: node launch-check-mcp.mjs --html page.html https://example.com
if (process.argv[2] === "--html") {
  const { readFileSync } = await import("node:fs");
  const out = analyze(readFileSync(process.argv[3], "utf8"), { url: process.argv[4] || null, http_status: null, fetch_ms: 0 });
  process.stdout.write(JSON.stringify(out, null, 2) + "\n");
  process.exit(0);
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
