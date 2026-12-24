# ThreadLink web

The Next.js app. See the README at the top of the repo for setup.

| Command | Does |
|---|---|
| `npm run dev` | Development server on http://localhost:3000 |
| `npm test` | Vitest |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript |
| `npm run build` | Production build |

Requests to `/api/*` go to the Go API with the `/api` prefix removed. `API_INTERNAL_URL` says where the API is. Next.js reads it when it builds.

All calls to the API go through `lib/api.ts`. It keeps the access token in memory only and refreshes it once on a 401.

The web server reads these when a page is requested, so one image works everywhere:

| Setting | Does |
|---|---|
| `GOOGLE_CLIENT_ID` | Shows Google's sign-in button on `/signin`. Without it, the page says Google sign-in isn't set up |
| `SITE_URL` | The landing site. `/signin` links to its `/privacy` and `/terms`, and leaves them out without it |
| `TEST_LOGIN` | `true` shows a name field on `/signin` for test sign-in. `make dev` and `make up-qa` turn it on |
