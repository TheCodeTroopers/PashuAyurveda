# Pashu Ayurveda — Clinical Reference & RBAC Repository

A Next.js + Supabase rebuild of [Pashu Ayurveda — A Working Reference](https://pashuayurvedarepository.netlify.app/) featuring an archival botanical-ledger UI, cross-referenced Materia Medica index, print-ready field protocols, and 4-tier Role-Based Access Control (RBAC) backed by Supabase Postgres Row-Level Security.

## Features

- **Clinical Ledger (`/`)**: Filter by category (`Fundamentals`, `Disease`, `Preventive Care`), Dosha / Pathophysiology (`Vata`, `Pitta`, `Kapha`, `Rakta`, `Agni / Ama`), or search across titles, Sanskrit correlations, symptoms, and dosage tables.
- **Global Command Search (`Ctrl+K` / `⌘K`)**: Instant search modal across all clinical monographs.
- **Clinical Monograph View (`/entries/[slug]`)**: Sticky Scroll-Spy Table of Contents, sanitized clinical dosage & Nidana Panchaka tables, photo lightbox, bookmarking, and clean `@media print` dosage sheet formatting.
- **Materia Medica (`/herbs`)**: Cross-referenced index of 22 single herbs, classical polyherbal formulations, and vehicles linked directly to the protocols where they are prescribed.
- **Editorial Studio (`/studio`)**: Role-gated authoring and clinical review workspace (`draft` → `in_review` → `published` / `archived`) with live sanitized HTML preview, clinical table templates, and Supabase Storage photo uploads.
- **RBAC & Admin Console (`/admin`)**: User role management (`viewer`, `editor`, `reviewer`, `admin`), one-click database seeding, JSON backup export/import, and Postgres audit logs.

## RBAC Roles

| Role | Capabilities |
| :--- | :--- |
| **Viewer** | Read published protocols, search Materia Medica, print sheets, manage personal bookmarks |
| **Editor** | Create drafts, edit `draft` / `in_review` entries, upload clinical photos, submit for review |
| **Reviewer** | Review queue, approve & publish entries, request revisions with feedback notes, archive |
| **Admin** | Full CRUD & deletion, assign user roles, seed database, export/import JSON backups, view audit logs |

## Quick Start

1. **Install dependencies** (already installed if scaffolded):
   ```bash
   npm install
   ```

2. **Preview Mode (No Supabase required)**:
   ```bash
   npm run dev
   ```
   Without `.env.local`, the app runs in Local Preview mode using Dr. Ravi Bhat's 8 seeded clinical protocols and includes a 4-role RBAC preview switcher in the top-right account modal.

3. **Connect Supabase (Production Persistence & Auth)**:
   - Copy `.env.example` to `.env.local` and set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.
   - Open your Supabase SQL Editor and run [`supabase/migrations/001_initial_schema.sql`](./supabase/migrations/001_initial_schema.sql), [`supabase/migrations/002_document_ingestion_schema.sql`](./supabase/migrations/002_document_ingestion_schema.sql), and [`supabase/migrations/003_drive_oauth_connections.sql`](./supabase/migrations/003_drive_oauth_connections.sql).
   - Sign up in the app — the **very first registered user** is automatically assigned the `admin` role by the `handle_new_user` database trigger.
   - Visit `/admin` and click **Seed / Sync Default 8 Entries to Supabase** to populate Postgres with all clinical monographs.

4. **Configure Google Drive OAuth 2.0 (Stage 3)**:
   - In Google Cloud Console, enable the **Google Drive API**.
   - Configure the **OAuth consent screen** (add yourself as a Test User if External / Testing) and add the read-only scope `https://www.googleapis.com/auth/drive.readonly`.
   - Create an **OAuth Client ID (Web application)** and add `<your-origin>/api/drive/oauth/callback` (e.g. `http://localhost:3000/api/drive/oauth/callback`) as an **Authorized redirect URI**.
   - Add `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` (and optionally `GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY`) to `.env.local`.
   - Visit `/admin`, click **Connect Google Drive**, choose your Pashu Ayurveda folder, and import PDF/DOCX sources into the private `source-documents` bucket.

## Scripts

- `npm run dev` — Start development server
- `npm run build` — Production build
- `npm run lint` — ESLint checks
- `npm test` — Run Stage 3 unit & integration tests (`tests/stage3-drive-import.test.ts`)
