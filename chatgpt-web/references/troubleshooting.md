# Troubleshooting — chatgpt-web

## Ver el estado

```bash
node scripts/chatgpt.mjs status
```

Imprime motor, si el servidor CDP responde, si la sesión está iniciada, la URL actual y cuántas
cookies ve. Si `logged_in: false`, corre `login`.

## Ver el servidor Obscura

```bash
node scripts/chatgpt.mjs up
cat ~/.obscura/chatgpt/obscura.pid
curl -s http://127.0.0.1:9222/json/version
tail -f ~/.obscura/chatgpt/obscura.log   # solo si lo arrancaste con log
```

`up` es idempotente: si ya hay un servidor en el puerto, lo reutiliza. `down` lo detiene.

## Revisar la página

```bash
node scripts/chatgpt.mjs shot /tmp/ahora.png
node scripts/chatgpt.mjs eval "location.href"
node scripts/chatgpt.mjs eval "document.body.innerText.slice(0,500)"
```

Si la captura muestra el login, la sesión no está. Si muestra un challenge de Cloudflare, usa
`--engine chrome`.

## Reiniciar la sesión

```bash
node scripts/chatgpt.mjs down
rm -rf ~/.obscura/chatgpt        # borra cookies, state.json y perfil de Chrome
node scripts/chatgpt.mjs up
node scripts/chatgpt.mjs login
```

Cuidado: `~/.obscura/chatgpt` contiene tokens de sesión en claro.

## Login con Google o Apple

El flujo por email/código funciona dentro de Obscura. Para Google/Apple:

```bash
node scripts/chatgpt.mjs login --engine chrome
```

Se abre una ventana de Chrome con un perfil dedicado; inicia sesión a mano. Al cerrar, las cookies
quedan en `~/.obscura/chatgpt/chrome-profile` y se exportan a `storage-state.json`, que el motor
Obscura inyecta antes de navegar.

## El botón de enviar sigue deshabilitado

Pasa cuando ChatGPT sirve una versión reducida o su runtime no termina de hidratar en Obscura. En ese
caso hay dos caminos:

1. `--engine chrome` (recomendado).
2. Revisar con `shot` si hay un modal de login o un aviso de cuenta.

## "Unusual activity has been detected from your device"

Lo devuelve el endpoint de conversación cuando el dispositivo no le resulta confiable. Soluciones:
motor Chrome, esperar unos minutos, no lanzar muchos `ask` seguidos, o usar una red/proxy estable.

## No aparecen imágenes

- Pide "genera una imagen de ..." de forma explícita.
- Prueba `--images-mode`.
- Confirma que la cuenta tiene generación de imágenes habilitada (plan y región).
- Con `--json` verás qué `images` detectó la última respuesta; si viene vacío, no hubo PNG en el DOM.

## Logs de Playwright

```bash
DEBUG=pw:api node scripts/chatgpt.mjs ask "hola"
```

Útil para ver qué selector está esperando y por qué falla la interacción.
