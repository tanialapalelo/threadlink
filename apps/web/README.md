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
