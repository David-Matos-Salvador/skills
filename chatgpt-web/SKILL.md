---
name: chatgpt-web
description: Conversa y genera imágenes con la sesión web de ChatGPT (chatgpt.com) sin API key, manejando un navegador headless Obscura en Rust (build stealth) con respaldo en Google Chrome. Úsala cuando David diga "pregúntale a ChatGPT", "habla con ChatGPT", "continúa el chat", "genera una imagen con ChatGPT/DALL·E", "mándale esto a ChatGPT", o quiera automatizar chatgpt.com con su cuenta. Make sure to use this skill whenever the user mentions ChatGPT web, a ChatGPT conversation, or generating images with ChatGPT, even if they do not explicitly say "skill".
---

# ChatGPT web

Convierte la sesión web de ChatGPT en una CLI para conversar y generar imágenes. No usa la API de
OpenAI ni una API key: usa la cuenta que ya iniciaste en el navegador.

Motor principal: **Obscura** (navegador headless en Rust, build *stealth*). Respaldo: **Google Chrome**
vía Playwright, para cuando el motor de Obscura no logra manejar la SPA de ChatGPT.

## Requisitos

- Node 18+ (probado con Node 24) y `npm install` dentro de esta carpeta.
- `obscura` en `~/.local/bin` (build stealth) — lo instala `scripts/install.sh`.
- Una cuenta de ChatGPT con login por **email + contraseña o código**. Si usas "Continuar con Google",
  conviene el motor Chrome (ver abajo).

## Instalación (una vez)

Desde la carpeta de esta skill:

```bash
npm install
./scripts/install.sh          # baja el build stealth de Obscura a ~/.local/bin
node scripts/chatgpt.mjs up   # levanta el servidor CDP en 127.0.0.1:9222
node scripts/chatgpt.mjs login
```

`login` es interactivo: pide email y luego contraseña o el código que llega al correo. Las cookies
quedan en `~/.obscura/chatgpt` (modo 0700). Trata esa carpeta como un llavero: quien la lea puede
entrar a tu cuenta.

## Uso

Ejecuta desde la carpeta de esta skill (`~/Desktop/private/skills/chatgpt-web`) o usa la ruta completa
al script, p. ej. `node ~/Desktop/private/skills/chatgpt-web/scripts/chatgpt.mjs status`.

```bash
node scripts/chatgpt.mjs ask "explica X"          # continúa la última conversación
node scripts/chatgpt.mjs ask --new "hola"        # empieza un chat nuevo
node scripts/chatgpt.mjs image "gato astronauta" --out ./img
node scripts/chatgpt.mjs status
node scripts/chatgpt.mjs shot /tmp/chatgpt.png    # captura para depurar
node scripts/chatgpt.mjs down
```

- `ask` imprime la respuesta en texto plano. Con `--json` devuelve `{ engine, conversation, text, images }`.
- `image` guarda los PNG en `chatgpt-images/` (o `--out DIR`) e imprime las rutas absolutas.
- La conversación se conserva en `~/.obscura/chatgpt/state.json`; `--new` la reinicia.
- `--timeout SEGUNDOS` sube el límite (por defecto 180 s).

### Elegir motor

```bash
node scripts/chatgpt.mjs ask "..." --engine obscura   # por defecto
node scripts/chatgpt.mjs ask "..." --engine chrome    # Chrome real, con perfil dedicado
```

Usa `--engine chrome` si:

- el login fue con Google/Apple y Obscura no completa el OAuth;
- ves `ChatGPT no esta logueado` justo después de un login correcto;
- el botón de enviar queda deshabilitado o el chat no responde;
- ChatGPT muestra "Unusual activity" o un captcha que Obscura no pasa.

Chrome abre una ventana con el perfil `~/.obscura/chatgpt/chrome-profile`; el primer `login --engine chrome`
te deja iniciar sesión a mano (incluido Google) y las cookies quedan guardadas. Luego `ask --engine chrome`
reutiliza ese perfil.

## Cómo trabajarlo

- **Conversar:** `ask` sin `--new` mantiene el hilo. Para un tema nuevo, `ask --new`.
- **Imágenes:** pide explícitamente "genera una imagen de ...". Si no aparece ninguna, prueba
  `--images-mode` (entra a la sección Images) o reformula el prompt. Si aun así falla, revisa que la
  cuenta tenga generación de imágenes disponible; `image` devuelve código 4 cuando no encuentra PNG.
- **Salida para otro programa:** usa `--json`; no parsees el texto decorado.
- **Primero diagnostica:** ante cualquier rareza, corre `status` y `shot` antes de cambiar de motor.

## Problemas comunes

| Síntoma | Qué hacer |
|---|---|
| `ChatGPT no esta logueado` | `node scripts/chatgpt.mjs login` (o `login --engine chrome`) |
| `Obscura no arranco` | `./scripts/install.sh`; verifica `~/.local/bin/obscura --version`; `node scripts/chatgpt.mjs up` |
| `No encontre el cuadro de texto` | ChatGPT cambió el DOM o hay un challenge: `shot` y `--engine chrome` |
| `ChatGPT no respondio a tiempo` | `--timeout 300`; confirma con `status` |
| `Unusual activity ...` | `--engine chrome`, espera unos minutos o baja el ritmo |
| `No encontre imagenes` | `--images-mode`, usa "genera una imagen de ..." y verifica el plan |
| El servidor queda colgado | `node scripts/chatgpt.mjs down` y `up` de nuevo |

## Notas de diseño

- Obscura pasa Cloudflare y renderiza chatgpt.com, pero ChatGPT es una SPA con un runtime propio
  (octane). Si su hidratación falla en Obscura, el botón de enviar puede quedar deshabilitado: ahí
  entra Chrome. Por eso la CLI abstrae el motor y comparte selectores.
- `playwright-core` no descarga navegadores; el motor Chrome usa el Google Chrome instalado en el
  sistema (`channel: "chrome"`).
- La sesión y el perfil de Chrome viven en `~/.obscura/chatgpt`; `storage-state.json` permite
  reutilizar las cookies de Chrome dentro de Obscura.

## Referencias

- `references/troubleshooting.md` — diagnóstico detallado y cómo inspeccionar la sesión.
- Obscura: <https://github.com/h4ckf0r0day/obscura> · <https://obscura.sh>
