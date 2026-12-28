# pdrikos21.github.io

My links page: who I am and where to find me.

**Live:** https://pdrikos21.github.io/

Plain HTML, CSS and JavaScript. No framework, no build step, no server.
The background is cobalt silk drawn live with a small WebGL shader, and its light
follows the pointer. It stops when the tab is hidden or the visitor prefers
reduced motion.

## How it works

| File | Role |
|---|---|
| `content.json` | All the content: name, bio, photo, sections |
| `render.js` | Draws the page from that data |
| `background.js` | The moving silk background |
| `admin/` | Small admin page with live preview |

The admin page has no backend. The owner signs in with a fine-grained GitHub
token limited to this repository, and every "publish" becomes one commit through
the GitHub API. GitHub Pages then redeploys the site. The token is kept only in
the owner's browser and is never part of the code.

## Run locally

```
npx serve
```

Typeface: Geologica (SIL Open Font License).
