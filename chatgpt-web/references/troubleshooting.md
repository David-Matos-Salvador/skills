# Troubleshooting — chatgpt-web

## Ver el estado

```bash
chatgpt status
```

Imprime motor, si el servidor CDP responde, si la sesión está iniciada, la URL actual y cuántas
cookies ve. Si `logged_in: false`, corre `chatgpt login`.

## Revisar la página

```bash
chatgpt shot /tmp/ahora.png
chatgpt eval "location.href"
chatgpt eval "document.body.innerText.slice(0,500)"
```

Si la captura muestra el login, la sesión no está. Si muestra un challenge de Cloudflare, usa
`chatgpt login --manual`.

## Reiniciar la sesión

```bash
chatgpt down
rm -rf ~/.obscura/chatgpt        # borra cookies, state.json y perfil de Chrome
chatgpt up
chatgpt login
```

Cuidado: `~/.obscura/chatgpt` contiene tokens de sesión en claro.

## Login con Google o Apple

```bash
chatgpt login --manual
```

Abre una ventana de Chrome con un perfil dedicado; inicia sesión a mano. Al cerrar, las cookies
quedan en `~/.obscura/chatgpt/chrome-profile` y se exportan a `storage-state.json`.

## El botón de enviar sigue deshabilitado

Pasa cuando ChatGPT sirve una versión reducida o su runtime no termina de hidratar. En Chrome suele
funcionar; si no, revisa con `shot` si hay un modal de login o un aviso de cuenta.

## "Unusual activity has been detected from your device"

Lo devuelve el endpoint de conversación cuando el dispositivo no le resulta confiable. Espera unos
minutos, baja el ritmo, o prueba `--plain`.

## No aparecen imágenes

- Pide "genera una imagen de ..." de forma explícita.
- Prueba `--images-mode`.
- Confirma que la cuenta tiene generación de imágenes habilitada (plan y región).
- Con `--json` verás qué `images` detectó la última respuesta.

## Logs de Playwright

```bash
DEBUG=pw:api chatgpt ask "hola"
```

Útil para ver qué selector está esperando y por qué falla la interacción.
