# Deploying to Cloudflare (free)

The site runs as a **Cloudflare Worker** connected to GitHub (`er-prathu/portfolio`), at
`https://portfolio.<your-subdomain>.workers.dev`. Every push to `main` rebuilds and redeploys it.

- `npm run build` creates `public/` with only what visitors need: the home page (`home.html`, published as
  `index.html`), the 3D desk (`room.html`, served at `/room`), its config files and the 3D models. Server code, tests and `.env` are never copied into it.
- `wrangler.jsonc` tells Cloudflare to serve `public/` and to run `src/worker.js` for anything that isn't a file.
- `src/worker.js` sends `/api/contact` to the contact form (`functions/api/contact.js` → `lib/contact.js`).

## 1. Resend (free)

resend.com → sign up → **API Keys → Create API Key** with "Sending access". Copy the key (starts with `re_`);
it is shown only once.

## 2. Cloudflare build settings

Worker → **Settings → Build**:

| Setting | Value |
|---|---|
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Root directory | `/` |

The Worker must be named **portfolio**, matching `"name"` in `wrangler.jsonc`. If yours has another name,
change that line to match it.

## 3. Contact form settings

Worker → **Settings → Variables and Secrets** → Add:

| Name | Type | Value |
|---|---|---|
| `RESEND_API_KEY` | **Secret** | your `re_...` key |
| `CONTACT_EMAIL` | Text | the email address your Resend account uses (see below) |
| `CONTACT_FROM_EMAIL` | Text | `Portfolio <onboarding@resend.dev>` |
| `ALLOWED_ORIGIN` | Text (optional) | `https://portfolio.<your-subdomain>.workers.dev` |

**Without your own domain**, Resend's test sender `onboarding@resend.dev` only delivers to the address your Resend
account was created with, so `CONTACT_EMAIL` must be that address. Check spam the first time.

Saving variables in the dashboard deploys them; `keep_vars` in `wrangler.jsonc` stops later deploys from
wiping them.

## 4. Prove delivery

Open the live site, go to **Contact**, send a real message, and check your inbox (and spam). The form only says
"Message sent." when Resend has accepted the email; any failure shows an error and keeps the text.

If it fails: Worker → **Observability → Logs**. Log lines are events like `contact.send_failed` or
`contact.not_configured` with Resend's status code; they never contain the key, addresses or messages.

## Later: your own domain

1. Buy the domain (e.g. `prathameshpatil.dev`).
2. Worker → **Settings → Domains & Routes → Add → Custom domain**.
3. Resend → **Domains → Add Domain**, add the DNS records it lists, wait for "Verified".
4. Set `CONTACT_FROM_EMAIL` to e.g. `Portfolio <contact@prathameshpatil.dev>`, `CONTACT_EMAIL` to any inbox,
   update `ALLOWED_ORIGIN`.

## The two 3D rooms, and going back

`/room` opens the coastal room (`scene-v2/`). `/room?scene=classic` opens the previous one, and the page switches to it by
itself if the coastal room can't load.

- **Undo a release at once:** Cloudflare → Workers & Pages → portfolio → Deployments → pick the earlier one → Rollback. The next
  push to `main` deploys again, so follow it with one of the two below.
- **Make the classic room the default again:** in `room.html`, change `sceneQ.get('scene') !== 'classic'` to `=== 'v2'`, push.
- **Undo the whole change:** `git revert <commit>`, push. The last release before the coastal room was `ec80ed3`.

## What the Worker serves besides files

- `POST /api/contact`: the contact form (above).
- `GET /api/geo`: the visitor's approximate city from Cloudflare's own request data (`request.cf`), used by the
  weather when the browser's location isn't shared. No key, no third-party lookup, nothing stored. Turn it off with
  `ipLocationUrl: ''` in `weather.config.js`.

## Résumé

Only your own PDF is published. Put it in `resume/` and set `resumePdf` in `site.config.js`, for example
`resumePdf: 'resume/Prathamesh-Patil-Resume.pdf'`. Visitors download it as `resumeDownloadName`.

- With a PDF: every "Download résumé" button, the header link, the floppy disk and the terminal's `resume`
  command download it.
- Without one: those places say "résumé on request" and link to email. Nothing links to a missing file.
- `npm run build` fails if `resumePdf` points at a file that doesn't exist.

Email, LinkedIn, GitHub and the GitHub username for the repository list are in the same file.

## Known limits

- The rate limit (5 messages per visitor per 10 minutes) is kept in memory per Cloudflare instance, so it is
  softer than on a single server. The honeypot, validation and duplicate checks are unaffected.
- `/recruiter` (the old text view) redirects to the home page.
- The download link in `home.html` is written out in the page: if you rename the résumé PDF, change it there too. A test checks this.

## Local commands

```bash
npm test
```

```bash
npm start
```

`npm start` serves the site and form at http://localhost:3000 using `.env`.
