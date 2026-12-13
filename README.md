# skills

Skills personales de David para agentes de IA (Claude, opencode y cualquier cliente que lea `SKILL.md`).
Cada skill es una carpeta autocontenida con instrucciones, scripts y referencias.

## Skills

| Skill | Qué hace |
|---|---|
| [`chatgpt-web`](chatgpt-web/) | Conversa y genera imágenes con tu sesión web de ChatGPT, sin API key. Motor: Obscura (headless, stealth) con respaldo en Chrome. |

## Instalar en un agente

Clona el repo donde quieras (por ejemplo `~/Desktop/private/skills`) y enlaza las skills que uses:

```bash
git clone git@github.com:David-Matos-Salvador/skills.git ~/Desktop/private/skills
ln -s ~/Desktop/private/skills/chatgpt-web ~/.agents/skills/chatgpt-web
ln -s ~/.agents/skills/chatgpt-web ~/.claude/skills/chatgpt-web
```

Cada skill explica sus propios requisitos en su `SKILL.md`.

## Agregar una skill

1. Crea `nombre-de-la-skill/SKILL.md` con frontmatter `name` y `description`.
2. Deja scripts en `scripts/` y documentación de apoyo en `references/`.
3. Actualiza la tabla de arriba.

## Licencia

MIT. Ver [`LICENSE`](LICENSE).
