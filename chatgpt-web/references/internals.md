# Internals — chatgpt-web

## Motores

| Motor | Cómo | Cuándo |
|---|---|---|
| `chrome` (default) | Google Chrome real, ventana visible, perfil dedicado en `~/.obscura/chatgpt/chrome-profile` | Uso normal; máxima compatibilidad con la SPA de ChatGPT |
| `chrome --plain` | Igual, sin `--disable-blink-features=AutomationControlled` | Cuando se prefiere un navegador literalmente normal, sin anti-detección |
| `obscura` | Navegador headless en Rust (Obscura), vía CDP, build *stealth* | Correr sin ventana; scraping/automatización headless |

`playwright-core` no descarga navegadores: el motor Chrome usa el Google Chrome instalado
(`channel: "chrome"`).

## Obscura

```bash
./scripts/install.sh                 # build stealth según OS/arch a ~/.local/bin
chatgpt up                           # obscura serve --stealth --storage-dir ~/.obscura/chatgpt
chatgpt ask "..." --engine obscura
chatgpt down
```

Obscura pasa Cloudflare y renderiza chatgpt.com, pero ChatGPT usa un runtime propio (octane). Si su
hidratación falla, el botón de enviar puede quedar deshabilitado; ahí conviene Chrome. El build
*stealth* ajusta el fingerprint del navegador y bloquea trackers: eso es lo que algunos agentes leen
como "evasión de detección".

## Sesión y almacenamiento

- `~/.obscura/chatgpt` (modo 0700) guarda cookies, `state.json` (última conversación), el perfil de
  Chrome y `storage-state.json`.
- `storage-state.json` permite inyectar las cookies de Chrome dentro de Obscura.
- Son credenciales: quien lea esa carpeta puede actuar como la cuenta. No la subas a git ni la
  compartas.

## Riesgo y consentimiento

Automatizar chatgpt.com con un navegador puede ir contra los términos de OpenAI (métodos
automatizados/programáticos, medidas anti-bot) y, en el peor caso, marcar la cuenta. Es la cuenta de
David y su decisión; no es una evasión de pago: usa la misma sesión y el mismo plan. Para un camino
100 % sancionado, usa la API oficial (`gpt-4o`, `gpt-image-1`) con una API key.

Recomendación para uso diario: Chrome normal, volumen bajo y pausas humanas.
