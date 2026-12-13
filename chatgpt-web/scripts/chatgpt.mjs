#!/usr/bin/env node
import { chromium } from 'playwright-core';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const HOME = os.homedir();
const CFG = {
  engine: process.env.CHATGPT_ENGINE || 'chrome',
  port: Number(process.env.OBSCURA_PORT || 9222),
  host: process.env.OBSCURA_HOST || '127.0.0.1',
  obscuraBin: process.env.OBSCURA_BIN || path.join(HOME, '.local/bin/obscura'),
  storageDir: process.env.OBSCURA_STORAGE_DIR || path.join(HOME, '.obscura/chatgpt'),
  profileDir: process.env.CHATGPT_PROFILE || path.join(HOME, '.obscura/chatgpt/chrome-profile'),
  base: process.env.CHATGPT_BASE || 'https://chatgpt.com',
  timeout: Number(process.env.CHATGPT_TIMEOUT || 180000),
};

let PLAIN = process.env.CHATGPT_PLAIN === '1';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const statePath = () => path.join(CFG.storageDir, 'state.json');
const storageStatePath = () => path.join(CFG.storageDir, 'storage-state.json');
const pidPath = () => path.join(CFG.storageDir, 'obscura.pid');

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      if (eq !== -1) args[a.slice(2, eq)] = a.slice(eq + 1);
      else if (argv[i + 1] && !argv[i + 1].startsWith('--')) args[a.slice(2)] = argv[++i];
      else args[a.slice(2)] = true;
    } else args._.push(a);
  }
  return args;
}

function readState() {
  try { return JSON.parse(fs.readFileSync(statePath(), 'utf8')); } catch { return {}; }
}

function writeState(patch) {
  const next = { ...readState(), ...patch, updatedAt: new Date().toISOString() };
  fs.mkdirSync(CFG.storageDir, { recursive: true });
  fs.writeFileSync(statePath(), JSON.stringify(next, null, 2));
}

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
}

async function ping() {
  try {
    const res = await fetch(`http://${CFG.host}:${CFG.port}/json/version`, { signal: AbortSignal.timeout(1500) });
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; }
}

function findServerPid() {
  try {
    const res = spawnSync('pgrep', ['-f', `obscura serve --port ${CFG.port}`], { encoding: 'utf8' });
    const pid = Number((res.stdout || '').trim().split('\n')[0]);
    return Number.isFinite(pid) && pid > 0 ? pid : 0;
  } catch { return 0; }
}

async function ensureServer() {
  const version = await ping();
  if (version) {
    if (!fs.existsSync(pidPath())) {
      const pid = findServerPid();
      if (pid) fs.writeFileSync(pidPath(), String(pid));
    }
    return version;
  }
  if (!fs.existsSync(CFG.obscuraBin)) {
    throw new Error(`Obscura no esta en ${CFG.obscuraBin}. Ejecuta scripts/install.sh`);
  }
  fs.mkdirSync(CFG.storageDir, { recursive: true, mode: 0o700 });
  const child = spawn(
    CFG.obscuraBin,
    ['serve', '--port', String(CFG.port), '--stealth', '--platform', 'host', '--storage-dir', CFG.storageDir],
    { detached: true, stdio: 'ignore' },
  );
  child.unref();
  fs.writeFileSync(pidPath(), String(child.pid));
  for (let i = 0; i < 80; i++) {
    await sleep(250);
    const v = await ping();
    if (v) return v;
  }
  throw new Error('Obscura no arranco. Prueba `obscura serve --stealth` a mano.');
}

function cdpEndpoint() {
  return `http://${CFG.host}:${CFG.port}`;
}

async function injectCookies(context) {
  const file = storageStatePath();
  if (!fs.existsSync(file)) return 0;
  try {
    const state = JSON.parse(fs.readFileSync(file, 'utf8'));
    const cookies = (state.cookies || []).filter((c) => /(^|\.)(chatgpt\.com|openai\.com|oaistatic\.com|oaiusercontent\.com)$/.test(c.domain || ''));
    if (!cookies.length) return 0;
    await context.addCookies(cookies.map((c) => ({
      name: c.name,
      value: c.value,
      domain: c.domain,
      path: c.path || '/',
      expires: typeof c.expires === 'number' && c.expires > 0 ? c.expires : -1,
      httpOnly: !!c.httpOnly,
      secure: !!c.secure,
      sameSite: c.sameSite || 'Lax',
    })));
    return cookies.length;
  } catch { return 0; }
}

async function saveStorageState(context) {
  try {
    const state = await context.storageState();
    fs.mkdirSync(CFG.storageDir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(storageStatePath(), JSON.stringify(state, null, 2), { mode: 0o600 });
    return true;
  } catch { return false; }
}

async function connect(engine) {
  if (engine === 'chrome') {
    fs.mkdirSync(CFG.profileDir, { recursive: true, mode: 0o700 });
    const context = await chromium.launchPersistentContext(CFG.profileDir, {
      channel: 'chrome',
      headless: false,
      viewport: { width: 1440, height: 900 },
      args: PLAIN ? [] : ['--disable-blink-features=AutomationControlled'],
    });
    let page = context.pages()[0];
    if (!page) page = await context.newPage();
    return { context, page, engine, close: async () => { try { await saveStorageState(context); } catch {} try { await context.close(); } catch {} } };
  }
  await ensureServer();
  const browser = await chromium.connectOverCDP({ endpointURL: cdpEndpoint() });
  const context = browser.contexts()[0];
  if (!context) throw new Error('Obscura no expuso un contexto de navegador');
  await injectCookies(context);
  let page = context.pages().find((p) => p.url().includes('chatgpt.com'));
  if (!page) page = context.pages()[0];
  if (!page) page = await context.newPage();
  await page.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
  return { context, page, engine, close: async () => { try { await saveStorageState(context); } catch {} try { await page.close(); } catch {} } };
}

async function gotoChat(page, url = CFG.base) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForSelector('#prompt-textarea, div[contenteditable="true"], textarea', { timeout: 30000, state: 'visible' }).catch(() => {});
}

async function session(page) {
  try {
    return await page.evaluate(async () => {
      const res = await fetch('/api/auth/session', { headers: { accept: 'application/json' } });
      return await res.json();
    });
  } catch { return {}; }
}

async function isLoggedIn(page) {
  if (!page.url().startsWith(CFG.base)) return false;
  const s = await session(page);
  return !!(s && (s.accessToken || (s.user && s.user.email)));
}

async function composer(page) {
  for (const sel of ['#prompt-textarea', 'div[contenteditable="true"]', 'textarea#mobile-composer-prompt', 'textarea']) {
    const loc = page.locator(sel).first();
    if (await loc.count().catch(() => 0) && await loc.isVisible().catch(() => false)) return loc;
  }
  throw new Error('No encontre el cuadro de texto de ChatGPT');
}

async function countAssistants(page) {
  return page.evaluate(() => Math.max(
    document.querySelectorAll('[data-message-author-role="assistant"]').length,
    document.querySelectorAll('[data-chatgpt-assistant-response]').length,
  ));
}

async function lastAssistant(page) {
  return page.evaluate(() => {
    const old = [...document.querySelectorAll('[data-message-author-role="assistant"]')];
    if (old.length) return old[old.length - 1].innerText.trim();
    const responses = [...document.querySelectorAll('[data-chatgpt-assistant-response]')];
    if (responses.length) {
      const turn = responses[responses.length - 1];
      const content = turn.querySelector('.markdown, .prose, [class*="markdown"], [class*="prose"]') || turn;
      let text = (content.innerText || '').trim();
      text = text.replace(/^ChatGPT said:?\s*/i, '').trim();
      text = text.replace(/\n*ChatGPT can make mistakes\.[\s\S]*$/i, '').trim();
      return text;
    }
    const labels = [...document.querySelectorAll('[data-conversation-role="assistant"]')];
    if (labels.length) {
      let node = labels[labels.length - 1].parentElement;
      for (let i = 0; node && i < 5; i++, node = node.parentElement) {
        const text = (node.innerText || '').trim();
        if (text.length > 4) return text.replace(/^ChatGPT said:?\s*/i, '').trim();
      }
    }
    return null;
  });
}

async function isStreaming(page) {
  return page.evaluate(() => {
    const turns = [...document.querySelectorAll('[data-talvt-turn-state]')];
    if (turns.length) {
      const state = turns[turns.length - 1].getAttribute('data-talvt-turn-state');
      if (state && state !== 'complete') return true;
    }
    if (document.querySelector('.result-streaming')) return true;
    const visible = (b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    return [...document.querySelectorAll('button')].some((b) => {
      const label = `${b.getAttribute('aria-label') || ''} ${b.getAttribute('data-testid') || ''}`;
      return /stop/i.test(label) && !b.disabled && visible(b);
    });
  });
}

async function sendPrompt(page, prompt) {
  const box = await composer(page);
  await box.click();
  await page.keyboard.insertText(prompt);
  await page.waitForTimeout(400);
  const send = page.locator('button[data-composer-submit], button[data-testid="send-button"], button[aria-label="Send message"]').first();
  const canClick = (await send.count().catch(() => 0)) && (await send.isVisible().catch(() => false)) && !(await send.isDisabled().catch(() => true));
  if (canClick) await send.click().catch(() => page.keyboard.press('Enter'));
  else await page.keyboard.press('Enter');
}

async function waitForReply(page, beforeCount, timeout) {
  const deadline = Date.now() + timeout;
  let text = '';
  let stable = 0;
  let appeared = false;
  while (Date.now() < deadline) {
    await page.waitForTimeout(800);
    const count = await countAssistants(page);
    const current = (await lastAssistant(page)) || '';
    const streaming = await isStreaming(page);
    if (count > beforeCount && current.trim()) appeared = true;
    if (appeared) {
      if (current === text) stable += 800;
      else { text = current; stable = 0; }
      if (!streaming && stable >= 2400) return current;
    }
  }
  if (appeared) return (await lastAssistant(page)) || text;
  throw new Error('ChatGPT no respondio a tiempo. Revisa si la sesion esta iniciada o sube --timeout.');
}

async function collectImages(page) {
  return page.evaluate(() => {
    const turns = [...document.querySelectorAll('[data-content-search-turn-key]')];
    const old = [...document.querySelectorAll('[data-message-author-role="assistant"]')];
    const neu = [...document.querySelectorAll('[data-chatgpt-assistant-response]')];
    const turn = turns.length ? turns[turns.length - 1] : (neu.length ? neu[neu.length - 1] : (old.length ? old[old.length - 1] : null));
    if (!turn) return [];
    const seen = new Set();
    const out = [];
    for (const img of turn.querySelectorAll('img')) {
      const src = img.currentSrc || img.src;
      if (!src || seen.has(src)) continue;
      const rect = img.getBoundingClientRect();
      if (img.naturalWidth < 128 && rect.width < 128 && rect.height < 128) continue;
      if (/avatar|profile|icon|logo/i.test(`${src} ${img.alt}`)) continue;
      seen.add(src);
      out.push({ src, alt: img.alt || '', width: img.naturalWidth, height: img.naturalHeight });
    }
    for (const el of turn.querySelectorAll('[style*="background-image"]')) {
      const match = getComputedStyle(el).backgroundImage.match(/url\("?(.*?)"?\)/);
      if (match && !seen.has(match[1])) { seen.add(match[1]); out.push({ src: match[1], alt: 'background', width: 0, height: 0 }); }
    }
    return out;
  });
}

function toBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return Buffer.from(binary, 'binary').toString('base64');
}

async function saveImage(page, image, dir, index) {
  let buf;
  if (image.src.startsWith('blob:') || image.src.startsWith('data:')) {
    const b64 = await page.evaluate(async (src) => {
      const res = await fetch(src);
      const arr = new Uint8Array(await res.arrayBuffer());
      let s = '';
      for (let i = 0; i < arr.length; i += 0x8000) s += String.fromCharCode(...arr.subarray(i, i + 0x8000));
      return btoa(s);
    }, image.src);
    buf = Buffer.from(b64, 'base64');
  } else {
    let res = await page.request.get(image.src).catch(() => null);
    if (res && res.ok()) buf = await res.body();
    else {
      const b64 = await page.evaluate(async (src) => {
        const r = await fetch(src);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const arr = new Uint8Array(await r.arrayBuffer());
        let s = '';
        for (let i = 0; i < arr.length; i += 0x8000) s += String.fromCharCode(...arr.subarray(i, i + 0x8000));
        return btoa(s);
      }, image.src);
      buf = Buffer.from(b64, 'base64');
    }
  }
  await fsp.mkdir(dir, { recursive: true });
  const file = path.resolve(dir, `chatgpt-${stamp()}-${index}.png`);
  await fsp.writeFile(file, buf);
  return file;
}

async function login(engine, opts) {
  const { page, close } = await connect(engine);
  const rl = readline.createInterface({ input, output });
  try {
    const askLine = async (q) => { try { return (await rl.question(q)).trim(); } catch { return ''; } };
    await page.goto(`${CFG.base}/auth/login`, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(2000);
    if (await isLoggedIn(page)) { output.write('Ya estas dentro.\n'); await close(); return; }
    if (opts.manual) {
      output.write('Inicia sesion en la ventana del navegador. Esperando hasta 5 minutos...\n');
      const until = Date.now() + 300000;
      let ok = false;
      while (Date.now() < until) {
        await page.waitForTimeout(3000).catch(() => {});
        if (page.isClosed()) break;
        if (page.url().startsWith(CFG.base) && (await isLoggedIn(page))) { ok = true; break; }
      }
      await close();
      output.write(ok ? 'Listo.\n' : 'No pude confirmar el login.\n');
      process.exitCode = ok ? 0 : 3;
      return;
    }
    const email = opts.email || await askLine('Correo de ChatGPT: ');
    if (!email) throw new Error('Falta el correo');
    const field = page.locator('input[name="username"], input[type="email"]').first();
    await field.fill(email);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(5000);
    for (let step = 0; step < 5; step++) {
      const pwdBtn = page.getByRole('button', { name: /continue with password/i }).first();
      if (await pwdBtn.count().catch(() => 0) && await pwdBtn.isVisible().catch(() => false)) {
        await pwdBtn.click().catch(() => {});
        await page.waitForTimeout(1500);
        continue;
      }
      const pwd = page.locator('input[type="password"]').first();
      if (await pwd.count().catch(() => 0) && await pwd.isVisible().catch(() => false)) {
        const value = opts.password || await askLine('Contrasena: ');
        if (!value) break;
        await pwd.fill(value);
        await page.keyboard.press('Enter');
        await page.waitForTimeout(7000);
        continue;
      }
      const code = page.locator('input[name="code"]').first();
      if (await code.count().catch(() => 0) && await code.isVisible().catch(() => false)) {
        const value = await askLine('Codigo del correo: ');
        if (!value) break;
        await code.fill(value);
        await page.keyboard.press('Enter');
        await page.waitForTimeout(7000);
        continue;
      }
      break;
    }
    if (!page.url().startsWith(CFG.base)) await page.goto(CFG.base, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(2500);
    const ok = await isLoggedIn(page);
    await close();
    output.write(ok ? 'Sesion iniciada. Cookies guardadas.\n' : 'No pude confirmar el login. Corre `chatgpt status` para revisar.\n');
    process.exitCode = ok ? 0 : 3;
  } finally {
    rl.close();
  }
}

async function ask(engine, prompt, opts) {
  if (!prompt) throw new Error('Falta el prompt');
  const state = readState();
  const { page, close } = await connect(engine);
  try {
    const target = opts.new ? CFG.base : (state.conversationUrl || CFG.base);
    await gotoChat(page, target);
    if (!(await isLoggedIn(page))) throw new Error('ChatGPT no esta logueado. Corre `chatgpt login` (o `chatgpt login --engine chrome`).');
    await page.waitForTimeout(1200);
    const before = await countAssistants(page);
    await sendPrompt(page, prompt);
    const text = await waitForReply(page, before, Number(opts.timeout || 0) * 1000 || CFG.timeout);
    const images = await collectImages(page);
    writeState({ conversationUrl: page.url() });
    if (opts.json) {
      output.write(`${JSON.stringify({ engine, conversation: page.url(), text, images }, null, 2)}\n`);
    } else {
      output.write(`${text.trim()}\n`);
      if (images.length) output.write(`\n[imagenes: ${images.map((i) => i.src).join(' | ')}]\n`);
    }
  } finally {
    await close();
  }
}

async function waitForImages(page, timeoutMs) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const images = await collectImages(page);
    if (images.length) return images;
    await page.waitForTimeout(1200);
  }
  return [];
}

async function image(engine, prompt, opts) {
  if (!prompt) throw new Error('Falta el prompt');
  const state = readState();
  const { page, close } = await connect(engine);
  try {
    const target = opts.new ? CFG.base : (state.conversationUrl || CFG.base);
    await gotoChat(page, target);
    if (!(await isLoggedIn(page))) throw new Error('ChatGPT no esta logueado. Corre `chatgpt login` (o `chatgpt login --manual`).');
    if (opts['images-mode']) {
      const nav = page.getByRole('link', { name: /^images$/i }).first();
      if (await nav.count().catch(() => 0)) await nav.click().catch(() => {});
      await page.waitForTimeout(1200);
    }
    await page.waitForTimeout(800);
    const before = await countAssistants(page);
    const full = opts.raw || /image|imagen|dibuj|ilustr|genera/i.test(prompt) ? prompt : `Genera una imagen: ${prompt}`;
    await sendPrompt(page, full);
    await waitForNewAssistant(page, before, 60000);
    let images = await waitForImages(page, Number(opts['image-wait'] || 0) * 1000 || 120000);
    if (!images.length) {
      const retryBefore = await countAssistants(page);
      await sendPrompt(page, 'Generate this image now, following the style guide above.');
      await waitForNewAssistant(page, retryBefore, 60000);
      images = await waitForImages(page, Number(opts['image-wait'] || 0) * 1000 || 120000);
    }
    const text = (await lastAssistant(page)) || '';
    writeState({ conversationUrl: page.url() });
    if (!images.length) {
      output.write(`${text.trim()}\n\nNo encontre imagenes en la respuesta. Prueba --images-mode o pide "genera una imagen de ...".\n`);
      process.exitCode = 4;
      return;
    }
    const namePath = opts.name ? path.resolve(opts.name) : null;
    const dir = path.resolve(opts.out || (namePath ? path.dirname(namePath) : 'chatgpt-images'));
    const files = [];
    for (let i = 0; i < images.length; i++) files.push(await saveImage(page, images[i], dir, i + 1));
    if (namePath) {
      await fsp.mkdir(path.dirname(namePath), { recursive: true });
      await fsp.rename(files[0], namePath);
      files[0] = namePath;
    }
    if (opts.json) output.write(`${JSON.stringify({ engine, conversation: page.url(), text, files }, null, 2)}\n`);
    else output.write(`${files.join('\n')}\n`);
  } finally {
    await close();
  }
}

async function waitForNewAssistant(page, beforeCount, timeout) {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    if (await countAssistants(page) > beforeCount) return true;
    await page.waitForTimeout(500);
  }
  return false;
}

async function batch(engine, specPath, opts) {
  if (!specPath) throw new Error('Falta el spec.json');
  const spec = JSON.parse(fs.readFileSync(specPath, 'utf8'));
  const outRoot = path.resolve(opts['out-root'] || spec.outRoot || '.');
  const itemTimeout = Number(opts.timeout || 0) * 1000 || CFG.timeout;
  const imageWait = Number(opts['image-wait'] || 0) * 1000 || 120000;
  const { page, close } = await connect(engine);
  const results = [];
  try {
    await gotoChat(page, opts.conversation || CFG.base);
    if (!(await isLoggedIn(page))) throw new Error('ChatGPT no esta logueado. Corre `chatgpt login` (o `chatgpt login --manual`).');
    if (spec.style) {
      const before = await countAssistants(page);
      await sendPrompt(page, spec.style);
      await waitForReply(page, before, itemTimeout);
      output.write('style: ok\n');
    }
    for (const item of spec.items || []) {
      const before = await countAssistants(page);
      await sendPrompt(page, item.prompt);
      await waitForNewAssistant(page, before, 60000);
      let images = await waitForImages(page, imageWait);
      if (!images.length) {
        const retryBefore = await countAssistants(page);
        await sendPrompt(page, 'Generate this image now, following the style guide above.');
        await waitForNewAssistant(page, retryBefore, 60000);
        images = await waitForImages(page, imageWait);
      }
      const target = path.resolve(outRoot, item.name || `image-${results.length + 1}.png`);
      if (images.length) {
        const file = await saveImage(page, images[0], path.dirname(target), 1);
        await fsp.mkdir(path.dirname(target), { recursive: true });
        await fsp.rename(file, target);
        results.push({ name: item.name, file: target, ok: true });
        output.write(`ok: ${target}\n`);
      } else {
        results.push({ name: item.name, ok: false, text });
        output.write(`no image: ${item.name}\n`);
        process.exitCode = 4;
      }
    }
    if (opts.json) output.write(`${JSON.stringify({ conversation: page.url(), results }, null, 2)}\n`);
    writeState({ conversationUrl: page.url() });
  } finally {
    await close();
  }
}

async function status(engine) {
  const v = await ping();
  output.write(`engine: ${engine}\nserver: ${v ? `up (${v.Browser})` : 'down'}\nstorage: ${CFG.storageDir}\n`);
  if (!v && engine === 'obscura') return;
  const { page, context, close } = await connect(engine);
  try {
    await gotoChat(page);
    const s = await session(page);
    const logged = !!(s && (s.accessToken || (s.user && s.user.email)));
    output.write(`logged_in: ${logged}${s.user?.email ? ` (${s.user.email})` : ''}\n`);
    output.write(`url: ${page.url()}\n`);
    const st = readState();
    if (st.conversationUrl) output.write(`last_conversation: ${st.conversationUrl}\n`);
    const cookies = await context.cookies().catch(() => []);
    output.write(`cookies: ${cookies.length}\n`);
  } finally {
    await close();
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0] || 'help';
  const engine = String(args.engine || CFG.engine);
  if (args.plain) PLAIN = true;
  const prompt = args._.slice(1).join(' ').trim();

  if (cmd === 'up') {
    const v = await ensureServer();
    output.write(`Obscura listo: ${cdpEndpoint()} (${v.Browser})\n`);
  } else if (cmd === 'down') {
    let pid = 0;
    try { pid = Number(fs.readFileSync(pidPath(), 'utf8')); } catch {}
    if (!pid) pid = findServerPid();
    if (pid) {
      try { process.kill(pid); } catch {}
      fs.rmSync(pidPath(), { force: true });
      output.write(`Detenido (pid ${pid})\n`);
    } else {
      output.write('No habia un servidor registrado.\n');
    }
  } else if (cmd === 'status') {
    await status(engine);
  } else if (cmd === 'login') {
    await login(engine, { email: args.email, password: args.password, manual: args.manual });
  } else if (cmd === 'ask') {
    await ask(engine, prompt, args);
  } else if (cmd === 'image') {
    await image(engine, prompt, args);
  } else if (cmd === 'batch') {
    await batch(engine, args._[1], args);
  } else if (cmd === 'new') {
    const { page, close } = await connect(engine);
    try { await gotoChat(page, CFG.base); writeState({ conversationUrl: page.url() }); output.write(`${page.url()}\n`); }
    finally { await close(); }
  } else if (cmd === 'shot') {
    const { page, close } = await connect(engine);
    try {
      await gotoChat(page);
      const file = path.resolve(args._[1] || `chatgpt-${stamp()}.png`);
      await page.screenshot({ path: file, fullPage: false });
      output.write(`${file}\n`);
    } finally { await close(); }
  } else if (cmd === 'eval') {
    const { page, close } = await connect(engine);
    try {
      await gotoChat(page);
      const result = await page.evaluate(prompt);
      output.write(`${typeof result === 'string' ? result : JSON.stringify(result, null, 2)}\n`);
    } finally { await close(); }
  } else {
    output.write(`chatgpt - ChatGPT web CLI

  chatgpt up                     arranca el servidor Obscura
  chatgpt down                   lo detiene
  chatgpt status                 servidor, sesion, cookies
  chatgpt login [--email X] [--manual]  login (email+codigo, o manual en Chrome)
  chatgpt ask "..." [--new]     conversa; --json para salida estructurada
  chatgpt image "..." [--out DIR] [--name FILE] [--raw]
  chatgpt batch spec.json [--out-root DIR] [--conversation URL] [--json]
  chatgpt new                    abre un chat nuevo
  chatgpt shot [file.png]        captura la pagina
  chatgpt eval "JS"              evalua JavaScript

Flags: --engine chrome|obscura  --plain  --timeout SEGUNDOS
Env: CHATGPT_ENGINE, OBSCURA_PORT, OBSCURA_STORAGE_DIR, OBSCURA_BIN, CHATGPT_PROFILE
`);
  }
  process.exit(process.exitCode || 0);
}

main().catch((err) => {
  process.stderr.write(`error: ${err.message}\n`);
  process.exit(2);
});
