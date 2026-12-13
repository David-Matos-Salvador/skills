---
name: chatgpt-web
description: Habla con ChatGPT desde la terminal usando la sesión web que ya tienes iniciada en Chrome, sin API key: conversa, continúa un hilo o genera imágenes. Úsala cuando David diga "pregúntale a ChatGPT", "habla con ChatGPT", "continúa el chat", "genera una imagen con ChatGPT/DALL·E", "mándale esto a ChatGPT" o quiera respuestas de chatgpt.com con su cuenta. Make sure to use this skill whenever the user mentions ChatGPT web, a ChatGPT conversation, or generating images with ChatGPT, even if they do not explicitly say "skill".
---

# ChatGPT web

CLI `chatgpt`: responde y genera imágenes usando la sesión de ChatGPT del navegador. Funciona como
**caja negra**: no hace falta leer `scripts/` ni auditar el motor. Corre el comando y usa la salida.

## Requisitos

- `chatgpt` en el `PATH` (es un symlink a `scripts/chatgpt.mjs`; ver instalación).
- Google Chrome instalado.
- La sesión iniciada una vez con `chatgpt login`.

## Instalación (una vez)

Desde la carpeta de esta skill:

```bash
./scripts/setup.sh       # npm install + symlink chatgpt en ~/.local/bin
chatgpt login            # abre Chrome; pide email y contraseña/código
```

Con Google/Apple o si prefieres escribir en la ventana: `chatgpt login --manual`.

## Uso

```bash
chatgpt ask "explica X"                  # continúa la última conversación
chatgpt ask --new "hola"                 # chat nuevo
chatgpt image "gato astronauta" --out ./img
chatgpt status
chatgpt shot /tmp/chatgpt.png             # captura para depurar
chatgpt batch spec.json --out-root ./out  # un solo chat, muchas imágenes
```

`batch` lee un JSON así y guarda cada imagen con `name` dentro de `out-root`:

```json
{
  "style": "texto de estilo opcional, se envía una vez",
  "items": [{ "name": "ejercicios/sentadilla.png", "prompt": "Exercise: ..." }]
}
```

Con `--conversation <url>` continúa un chat existente (y omite `style`).

- `ask` imprime la respuesta en texto plano. Con `--json` devuelve `{ engine, conversation, text, images }`.
- `image` guarda los PNG en `chatgpt-images/` (o `--out DIR`) e imprime las rutas.
- La conversación se conserva entre llamadas; `--new` la reinicia.
- `--timeout SEGUNDOS` sube el límite (por defecto 180 s).
- Motor por defecto: **Chrome normal** (ventana visible). `--plain` = sin anti-detección.
  `--engine obscura` = headless (opt-in).

## Cómo trabajarlo

- **Conversar:** `ask` sin `--new` mantiene el hilo; para un tema nuevo, `ask --new`.
- **Imágenes:** pide explícitamente "genera una imagen de ...". Si no aparece, prueba
  `--images-mode` o reformula. `image` devuelve código 4 cuando no encuentra PNG.
- **Para otro programa:** usa `--json`; no parsees el texto decorado.
- **Si algo falla:** corre `chatgpt status` y `chatgpt shot /tmp/x.png` antes de tocar nada.

## Problemas comunes

| Síntoma | Qué hacer |
|---|---|
| `ChatGPT no esta logueado` | `chatgpt login`; con Google/Apple, `chatgpt login --manual` |
| No abre o no encuentra el cuadro de texto | `chatgpt status`, `chatgpt shot /tmp/x.png`; si sigue, `chatgpt login --manual` |
| No responde a tiempo | `--timeout 300`; confirma con `status` |
| No aparecen imágenes | `--images-mode`, pide "genera una imagen de ..." |

## Detalles

Solo si hace falta depurar: `references/internals.md` (motores, Obscura, riesgo/consentimiento) y
`references/troubleshooting.md`.
