# Repository Guidelines

## Project Structure & Module Organization

- `backend/src/` contains the Fastify API. Routes live in `routes/`, authentication middleware in `middleware/`, shared types in `types/`, and the in-memory data store in `store/`.
- `backend/src/server.test.ts` contains the Vitest API tests. `backend/db/init.sql` holds the PostgreSQL/PostGIS schema.
- `web/src/app/` contains the Next.js pages and global styles. `web/src/lib/api.ts` provides the API client. The `@/*` alias maps to `web/src/*`.
- `android/` and `ios/` contain native projects. Leave them untouched during web-only work.
- `render.yaml` defines the backend deployment. `docker-compose.yml` defines local infrastructure.

## Build, Test, and Development Commands

Use Node.js 22. Run commands from the indicated directory.

- `cd backend && npm ci` installs locked backend dependencies.
- `cd backend && npm test` runs the API tests.
- `cd backend && npm run build` compiles TypeScript into `dist/`.
- `cd backend && npm run dev` starts the API on port 4000.
- `cd web && npm ci` installs locked web dependencies.
- `cd web && npm run dev` starts the web preview on port 3000.
- `cd web && npm run build` checks the production build.

Set `BACKEND_URL` to the Render service URL in Vercel’s production environment. Locally, the proxy defaults to `http://localhost:4000`.

## Coding Style & Naming Conventions

Use TypeScript with strict checking and two-space indentation. Follow existing single-quoted strings and semicolons. Use camelCase for functions and variables, PascalCase for types and components, and descriptive route module names. Keep API calls in the shared client where practical. No dedicated formatter is configured.

## Testing Guidelines

Add Vitest cases in `*.test.ts` files near the code under test. Use Fastify injection for API behavior and assert response status and payloads. Run backend tests and the web production build before submitting changes. There is no configured coverage threshold.

## Commit & Pull Request Guidelines

Recent commits use short, imperative summaries such as `Fix Sign Out empty POST Content-Type error and ensure cookie expiry`. Describe the change and testing in pull requests. Include screenshots for visible web changes and link related issues when available.

## Security & Deployment

Keep secrets in environment variables and out of Git. Production uses PostgreSQL. Matchmaking still uses temporary in-memory state. After authorized web releases, verify the public site at `https://friends-app-self.vercel.app` and the backend `/health` endpoint.

## Resuming Work

Read `PROJECT-STATUS.md` when the user asks to resume. The user requires free services, web-first functionality, and approval of the next implementation plan. Leave mobile and visual redesign on hold unless requested.
