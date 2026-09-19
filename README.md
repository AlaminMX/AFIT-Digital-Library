# AFIT Digital Library

A department-organized digital library for the Air Force Institute of Technology (AFIT), Kaduna. Visitors browse faculties → departments → books/journals; an admin panel handles document upload (any format is converted to PDF), metadata generation, and catalog management.

- **Frontend:** React 19 + React Router 7 + Vite + Tailwind
- **Backend:** Express 5 (TypeScript, run via `tsx`)
- **Data:** Supabase (Postgres + Storage) as the primary store, with a local-disk JSON/file fallback so the app keeps working if Supabase isn't configured or a call fails
- **Document pipeline:** any uploaded format is normalized to PDF (`mammoth`, `pdf-lib`, `pdfjs-dist`) with AI-assisted metadata/abstract generation (`@google/genai`)

## Local setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Create a `.env.local` file (see [Environment variables](#environment-variables) below). At minimum you need `ADMIN_PASSWORD` — the server refuses to start without it.
3. Start the dev server:
   ```bash
   npm run dev
   ```
   This runs `server.ts` via `tsx`, which mounts Vite in middleware mode and serves the app at `http://localhost:3000`.

## Environment variables

| Variable | Required | Used by | Purpose |
|---|---|---|---|
| `ADMIN_PASSWORD` | **Yes** | server | Admin login password. No hardcoded default exists — the server exits on startup if this is unset (see `server/lib/auth.ts`). |
| `VITE_SUPABASE_URL` | For Supabase mode | client + server | Supabase project URL. |
| `VITE_SUPABASE_ANON_KEY` | For Supabase mode | client | Anon key used by the browser for public, RLS-restricted reads. |
| `SUPABASE_SERVICE_ROLE_KEY` | Recommended for Supabase mode | server | Service-role key used by the admin API (uploads, CRUD, storage cleanup). Falls back to `VITE_SUPABASE_ANON_KEY` if unset, but that key is subject to RLS and will silently limit what admin actions can do — set the service role key explicitly for a working admin panel. |
| `SUPABASE_URL` | No | server | Alternate name for the project URL if you don't want to reuse the `VITE_`-prefixed one server-side. |

If none of the Supabase variables are set, the app runs entirely on the local fallback: catalog data lives in JSON files under `data/`, and uploaded files land under `public/uploads/`. This is enough to develop and test the whole app without a Supabase project.

## Scripts

| Command | Does |
|---|---|
| `npm run dev` | Start the local dev server (`tsx server.ts`) with Vite middleware and hot reload. |
| `npm run build` | Build the client (`vite build`) and bundle the server (`esbuild server.ts → dist/server.cjs`). |
| `npm start` | Run the built server: `node dist/server.cjs`. |
| `npm run lint` | ESLint over the whole project. |
| `npm run preview` | Preview the built client via `vite preview` (no backend). |

## Two server entry points

- **`server.ts`** — the entry point for local dev and any persistent-process host. Ensures local storage directories exist, seeds fallback JSON files, mounts Vite middleware in dev / serves `dist/` in production, and calls `app.listen()`.
- **`api/index.ts`** — the entry point Vercel actually invokes. Vercel's Node runtime calls the exported Express app directly per request, so this file deliberately skips `app.listen()`, skips seeding local JSON/upload directories (Vercel's filesystem is read-only outside `/tmp`), and skips static/SPA serving (handled by Vercel's static hosting + the rewrites in `vercel.json`). If you deploy to Vercel, Supabase env vars must be set — the local-disk fallback isn't available there.

## Data model & Supabase schema

Migrations live in `supabase/migrations/`. Apply them to a Supabase project and point the env vars above at it. Core tables:

- `faculties`: `id`, `name`, `slug`, `description`, `is_visible`, `display_order`
- `departments`: `id`, `faculty_id`, `name`, `slug`, `description`, `is_visible`, `display_order`, plus optional presentation fields (`color`, `icon`, `background_image_url`)
- `books` / `journals`: catalog records with `department_id`, `title`, `author`/`publisher`, `file_path`, `file_size`, `status`, etc. — see `TABLE_COLUMNS` in `server/lib/crud-factory.ts` for the exact allowed column set used to sanitize writes.

RLS policies restrict anonymous (`anon`) reads to `is_visible = true` rows; admin writes go through the service-role key, which bypasses RLS.

## API surface

**Public (no auth):**
- `GET /api/departments`, `GET /api/departments/:slug`
- `GET /api/books`, `GET /api/journals` (filterable by `department_id` or `slug`)
- `GET /api/carousel`, `GET /api/stats`
- `GET /api/documents/download`, `GET /api/documents/stream` — serve/proxy a document's PDF for viewing/downloading
- `POST /api/documents/save-cover` — caches a client-rendered PDF-page-1 thumbnail back onto a book/journal record. Deliberately unauthenticated (any visitor's browser can populate the cache for everyone else), but tightly validated: `cover_image` must be a base64 image data URL under ~3MB, and the target record must already exist.

**Admin (`requireAdminAuth` — session cookie or `Authorization: Bearer <token>`):**
- `POST /api/admin/login`, `GET /api/admin/session`, `POST /api/admin/logout`
- `GET/POST/PUT/DELETE /api/admin/{departments,books,journals}` — generic CRUD, see `crud-factory.ts`
- `GET/POST/PUT/DELETE /api/admin/carousel`, `POST /api/admin/upload` (carousel/thumbnail images)
- `POST /api/admin/upload-document`, `POST /api/admin/upload-documents` — convert-and-store single/batch documents
- `POST /api/admin/generate-abstract`, `POST /api/admin/regenerate-metadata`
- `POST /api/admin/reconcile-bucket` — sync unlinked Supabase storage files into the catalog

## Security notes

- **Admin auth:** session tokens are random 32-byte hex, stored hashed in Supabase (`admin_sessions`) with an in-memory cache as a fast path, 24h TTL. Login is rate-limited per IP (5 failed attempts → 15-minute lockout) via `server/lib/auth.ts`.
- **No default admin password:** `getAdminSecret()` throws if `ADMIN_PASSWORD` isn't set, and `server.ts` treats that as fatal on startup rather than falling back to anything hardcoded.
- **Path-traversal guard:** any route that resolves a `/uploads/...` string to a real file on disk (`documents/stream`, `documents/download`, `regenerate-metadata`, and the admin delete cleanup in `crud-factory.ts`) goes through `resolveUploadPath()` in `server/lib/storage.ts`, which rejects anything that resolves outside `public/uploads/`. Don't bypass this with a raw `path.join(process.cwd(), "public", ...)` if you touch these routes again.
- **SSRF guard:** any route that fetches a "remote document URL" server-side goes through `isAllowedRemoteDocumentUrl()`, which only permits `https://*.supabase.co`. This exists because `documents/stream` in particular takes an unauthenticated `url` query param — without the allowlist it's an open proxy that will fetch internal/private addresses on the server's behalf.
- **`save-cover` payload validation:** this endpoint is intentionally public (see API surface above), so it validates `cover_image` against a strict base64-image-data-URL pattern with a size cap, rather than trusting an arbitrary string/URL from an unauthenticated caller.

If you're extending any of the above, keep the validation at the shared-helper level (`resolveUploadPath` / `isAllowedRemoteDocumentUrl`) rather than re-implementing the check inline — that's what let the same fix cover four separate call sites.

## Known limitations

- No automated test suite yet — verification is manual (`npm run lint`, `tsc --noEmit`, `npm run build`, and exercising routes directly).
- Single shared admin password rather than per-user accounts; fine for a small library staff, not intended to scale to many distinct admins.
- The production client bundle exceeds Vite's 500kB chunk-size warning threshold (mainly `pdfjs-dist`'s worker and the main bundle). Functional, but a candidate for code-splitting if load time becomes a concern.
