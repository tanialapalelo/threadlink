# Settings

Everything is read from the environment when a program starts. `make dev` fills in fake values for this computer. A wrong value stops the start with a message that names the setting.

## API

| Name | Needed | What |
|---|---|---|
| `DATABASE_URL` | always | Address of the Postgres database |
| `JWT_SIGNING_KEY` | always | Signs access tokens. At least 32 bytes, for example `openssl rand -base64 48`. A new one makes every open page ask for a new access token |
| `GOOGLE_CLIENT_ID` | production | The client ID of Google sign-in. Not a secret. The web app needs the same one |
| `APP_ENV` | no | `production` (default), `development` or `test` |
| `PORT` | no | Default `8080` |
| `TRUST_PROXY` | behind a proxy | `true` takes a person's address from `X-Real-IP`. Without it everyone behind the proxy shares the limits. Only turn it on if the proxy always sets that header itself |
| `ALLOWED_EMAILS` | no | Only these Google accounts may sign in, separated by commas. Empty lets everyone in. A person who is already signed in stays signed in |
| `VAPID_PRIVATE_KEY` | for notifications | A secret. `api -push-key` prints a new one. Keep it: with another one, every device has to turn notifications on again |
| `VAPID_SUBJECT` | with the one above | How a push service can reach the maintainer: the address of the app (`https://…`) or an email address |
| `ALERT_WEBHOOK_URL` | no | A secret. An incoming webhook of Slack or Discord that hears about errors, at most once every 10 minutes and without details |
| `TEST_LOGIN` | never in production | `true` lets anyone sign in with only a name. The API refuses to start with it in production |
| `PREVIEW_MODE` | never in production | `fixtures` answers previews from a fixed list. Default `live` |

`api stats` prints how much ThreadLink is used, as numbers only. In the container: `/api stats`.

## Web

| Name | Needed | What |
|---|---|---|
| `GOOGLE_CLIENT_ID` | for Google sign-in | The same as for the API |
| `SITE_URL` | no | The site with the privacy page and the terms. Without it there are no links to them |
| `TEST_LOGIN` | never in production | `true` shows the field for test sign-in |
| `SHORTCUT_URL` | no | The iPhone Shortcut that sends links to ThreadLink. Without it the help page explains copying and pasting |
| `SHOW_PARTS` | no | `true` shows `/parts`, a page with the shared parts |
| `API_INTERNAL_URL` | while building | Where `/api` goes when no proxy does it. Default `http://localhost:8080` |

## Behind the proxy

`deploy/nginx.conf.example` does all of this; [deploy.md](deploy.md) has the steps.

- Send `/api/*` to the API without the `/api` prefix, and everything else to the web app.
- Set `X-Real-IP` yourself, so a visitor cannot choose it.
- Do not log the query string of `/share`: it holds the links people share.
