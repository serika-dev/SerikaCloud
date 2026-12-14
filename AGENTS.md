# Agent Technical Overview: Serika Office Suite

This document provides essential context for AI agents working on the Serika codebase.

## 🚀 Architecture & Tech Stack
- **Framework**: Next.js (App Router)
- **Runtime**: Bun
- **Language**: TypeScript
- **Database**: PostgreSQL with Prisma ORM
- **Authentication**: Serika Accounts sign-in hand-off (`src/lib/accounts.ts`), kept in an Auth.js (NextAuth v5) JWT session shared across all apps. No local passwords or registration.
- **Storage Layer**: Modular abstraction (`src/lib/storage.ts`) supporting S3 (Backblaze B2) and Local Filesystem.
- **Styling**: Tailwind CSS 4, dark only, in the SerikaMoe / serika.moe brand style (see Design below).
- **UI Components**: Base UI / Shadcn UI inspired components.
- **Rich Text**: TipTap (ProseMirror-based) for SerikaDocs editor.

## 🏗️ Office Suite — Multi-App Architecture
All apps live in **one Next.js codebase** with subdomain routing via middleware:
- **cloud.serika.dev** → `src/app/(dashboard)/` — SerikaCloud (file storage)
- **write.serika.dev** → `src/app/write/` — SerikaDocs (document editor)
- **mail.serika.dev** → `src/app/mail/` — SerikaMail (email client)
- **present.serika.dev** → `src/app/present/` — SerikaPresent (presentations)

Middleware (`src/middleware.ts`) detects the subdomain and rewrites URLs internally.
For local dev, use `?app=write` / `?app=mail` / `?app=present` query params, or navigate directly to `/write`, `/mail`, `/present`.

### App Switcher
`src/components/shared/app-switcher.tsx` — grid popover to navigate between apps. Included in every app's sidebar/header.

## 📦 Key Modules
- `src/lib/storage.ts`: Unified file operations interface. Use instead of direct S3 calls.
- `src/lib/org.ts`: Organization helper utilities (role checks, membership queries, ticket numbering).
- `src/lib/audio-metadata.ts`: ID3 tags and album art via `music-metadata-browser`.
- `src/app/api/files/`: SerikaCloud file management endpoints.
- `src/app/api/docs/`: SerikaDocs CRUD endpoints.
- `src/app/api/mail/`: SerikaMail endpoints (list, send, aliases, incoming webhook, IMAP credentials).
- `src/app/api/org/`: Organization management (CRUD, members, invites, domains, groups, group-mail, tickets).
- `src/app/api/present/`: SerikaPresent endpoints (CRUD, slides).
- `src/components/files/`: Cloud file browsing and previews.
- `src/components/docs/`: TipTap document editor: toolbar, selection bubble, "/" block menu (`block-commands.ts`), link editor, outline, templates. Writing-surface styles are the `.tiptap` rules in `globals.css` (shared with the read-only viewer).
- `src/components/shared/item-library.tsx`: the Docs/Present home page (templates, grid/list, sort, rename, copy, delete).
- `src/components/mail/`: Email client UI + compose dialog + org admin + tickets + IMAP settings.
- `src/components/present/`: Slide editor, canvas, sorter, inspector, present mode. `slide-view.tsx` is the one slide renderer (thumbnails, present mode, share page, canvas); sizes are points on a 960×540 slide scaled with `cqw`. Themes and layouts in `themes.ts` (solid colours only); element fields in `types.ts`.

## 🛠️ Storage Abstraction
The app supports dual-mode storage controlled by `STORAGE_PROVIDER` (.env):
- **S3 Mode**: Uses `@aws-sdk/client-s3`. Expects B2 credentials.
- **Local Mode**: Saves files to `LOCAL_STORAGE_PATH` (default `./storage`). Handles recursive directory cleanup and basic range requests.

## 📧 SerikaMail Architecture
- **Sending**: AWS SES v2 (`@aws-sdk/client-sesv2`). Credentials via `AWS_SES_*` env vars.
- **Receiving**: `POST /api/mail/incoming` webhook — external MTA (Postal/Maddy) delivers here.
- **Address Setup**: Users choose their own `username@serika.pro` address on first visit. No auto-creation.
- **Aliases**: Users can create additional @serika.pro aliases routed to their primary mailbox.
- **Folders**: Auto-created when mailbox is claimed (inbox, sent, drafts, spam, trash, archive).
- **Domain**: `MAIL_DOMAIN` env var (default: `serika.pro`). `serika.email` is used only for verification emails via SMTP.

## 🏢 Organization Support
- **Models**: Organization, OrgMember, OrgDomain, OrgInvite, UserGroup, GroupMember, GroupMailbox, GroupMailFolder, GroupEmail, Ticket, TicketMessage, ImapCredential.
- **Roles**: `OrgRole` enum — OWNER > ADMIN > MEMBER. Role checks via `requireOrgRole()` in `src/lib/org.ts`.
- **Custom Domains**: Orgs can add custom domains with DNS verification (MX, SPF, DKIM, DMARC). Managed via `/api/org/[orgId]/domains`.
- **Group Mailboxes**: Shared inboxes (e.g. `support@acme.com`) linked to user groups or org-wide catch-all. Incoming webhook routes to group mailboxes.
- **Ticketing**: Ticket system per org with priorities (URGENT/HIGH/MEDIUM/LOW), statuses (OPEN/IN_PROGRESS/WAITING/RESOLVED/CLOSED), assignment, and internal notes.
- **Invites**: Token-based invite system with email verification and role assignment.
- **Webhooks**: `MAIL_WEBHOOK_SECRET` is required (constant-time compare); SNS needs `SES_SNS_TOPIC_ARN` and `SES_S3_BUCKET_NAME` and is signature-verified.
- **IMAP Access**: Users generate app passwords via `/api/mail/imap` for external mail clients. Passwords are bcrypt-hashed; plaintext shown once on creation.

## 🔑 Authentication (Serika Accounts)
- `GET /api/auth/accounts/start?returnTo=` → accounts `/api/auth/handoff/start` (PKCE verifier + state in the httpOnly `serika_cloud_handoff` cookie).
- `GET /api/auth/accounts/callback?code&state` → `signIn("serika-accounts")` (provider in `src/lib/auth.ts`) redeems the code with `POST /internal/auth/exchange-code` and upserts the local user (`src/lib/accounts-users.ts`: by `accountsId`, else by verified email, else new).
- The accounts token lives in the encrypted session JWT; the Node `jwt` callback re-verifies it (`/internal/verify`) every `SERIKA_ACCOUNTS_RECHECK_SECONDS` and ends the session when accounts says no. Accounts being unreachable keeps the session.
- Admins come from serika.moe's staff directory (`src/lib/staff.ts`): role `admin` in product `SERIKA_STAFF_PRODUCT` (default `cloud`), else, until that product exists, the Serika Accounts admins; plus `ADMIN_EMAILS`. `User.isAdmin` is rewritten at sign-in and every re-check (granted and revoked); there is no manual admin toggle.
- `session.user` has `id`, `isAdmin`, `name`, `email`, `image` (types in `src/types/next-auth.d.ts`). Admin APIs still re-check `User.isAdmin` in the database.
- The accounts side (serika-accounts repo): product `serika-cloud` in `src/security/handoff.ts` (callbacks), `internalAccess.ts` (verify, get-user, auth/exchange-code) and `redirects.ts` (trusted hosts).

## 🎨 Design
Follow SerikaMoe's `docs/design.md`: dark only (no theme switch), serika.moe's violet (`bg-primary`, `text-violet`), Outfit, near-black surfaces.
- Page titles: `PageHeader` from `src/components/brand.tsx` (`text-4xl md:text-6xl font-black uppercase italic tracking-tighter`) with one muted meta line and one primary action.
- Groups: `Panel` (one quiet `rounded-xl border-white/[0.08] bg-white/[0.02]` container of rows); headline numbers: `StatStrip`; empty states: `EmptyState` (dashed box).
- No pill chips or coloured badges: states are a coloured dot plus text, kinds are plain muted text. No glows, glass, gradients or pulsing. Buttons may be round.
- Docs, Mail and Present use `SuiteTopBar`; Cloud uses the sidebar in `components/layout`.

## 🔧 Core Conventions
1. **File Keys**: Always generated via `generateB2Key(userId, fileName)` to ensure uniqueness and user isolation.
2. **Recursive Deletion**: Folder deletion MUST be recursive. Use `getDeepFiles` to identify all nested assets before purging.
3. **MIME Types**: Use `mime-types` lookup for all extraction and upload operations.
4. **Storage Quotas**: Always increment/decrement `User.storageUsed` in the same transaction or immediate sequence as file operations.
5. **Subdomain Routing**: New apps must be added to `SUBDOMAIN_APPS` in middleware.ts and get their own route segment.

## 📄 File Previews
- **Video/Music**: Handled via custom players in `FilePreview.tsx`.
- **Images**: Direct rendering.
- **PDF/Text**: Rendered via sandboxed iframes.
- **Scaling**: Previews use `sm:max-w-4xl` for a spacious feel on desktop.

## 🗄️ Schema changes
Edit `prisma/schema.prisma`; `bun run start` applies it on deploy (`scripts/migrate.ts`: `prisma/sql/*.sql`, then `prisma db push` without `--accept-data-loss`). Anything `db push` would refuse (unique index on existing data, NOT NULL changes, renames) goes in a new numbered, idempotent `prisma/sql/NNN_name.sql`.

## 🧪 Tests
`bun run test` (upload suites, `tests/accounts.test.ts`, `tests/staff.test.ts`) and `npx tsc --noEmit` before every commit.

## 🚧 Current WIP / Gotchas
- **BigInt Serialization**: Prisma `BigInt` (size/storageUsed) must be converted to `Number` before sending in JSON responses.
- **Storage Auto-Repair**: `/api/user` contains a self-healing bridge that recalculates quotas if they fall out of sync.
- **MTA Setup Required**: SerikaMail receiving requires an external MTA (Postal/Maddy) configured to POST to `/api/mail/incoming` with `MAIL_WEBHOOK_SECRET` bearer token.
- **DNS for Subdomains**: Coolify needs wildcard or per-app subdomain configuration (cloud/write/mail/present.serika.dev).
