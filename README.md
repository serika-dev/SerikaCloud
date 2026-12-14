# 🌌 SerikaCloud

SerikaCloud is Serika's office suite: file storage (Cloud), documents (Docs), email (Mail) and slides (Present), signed in with your Serika account. It has secure archive management, recursive folder operations, and dual-mode storage (S3/Cloud or Local Filesystem).





## ✨ Features

- **🎨 serika.moe's look**: dark only, serika.moe's violet, Outfit, big tight headings (the SerikaMoe brand style).
- **🔑 One Serika account**: sign in with Serika Accounts (passkeys, Discord, GitHub, 2FA) across Cloud, Docs, Mail and Present.
- **📁 Advanced File Management**:
  - **Zip & Share**: Recursively zip entire folders and generate share links in one click.
  - **Secure Extraction**: Safely extract `.zip` files with automatic filtering of dangerous executables.
  - **Recursive Nuke**: Deep-delete folder hierarchies with automatic cloud storage cleanup.
- **🎧 Media-First Experience**:
  - Custom compact music player with ID3 metadata extraction (Album Art, Artist, Title).
  - High-fidelity video player supporting common web formats.
  - Edge-to-edge grid previews with dynamic backdrops.
- **🔌 Modular Storage Layer**:
  - **S3 Mode**: Native support for S3-compatible providers (Backblaze B2, AWS, etc.).
  - **Local Mode**: Self-host using your own Linux server's local disk or `/media/` mounts.
- **⚡ Performance**: Built with **Next.js 16 (App Router)** and **Bun** for blazing-fast execution and streaming-native file operations.
- **🛠️ Self-Healing**: Automated storage quota repairs ensure your account always reflects actual usage.

## 🚀 Quick Start

### Prerequisites
- [Bun](https://bun.sh) runtime installed.
- PostgreSQL database.

### Installation
1. Clone the repository:
   ```bash
   git clone https://github.com/serika-dev/SerikaCloud.git
   cd SerikaCloud
   ```
2. Install dependencies:
   ```bash
   bun install
   ```
3. Configure environment:
   ```bash
   cp .env.example .env
   # Edit .env with your database and storage credentials
   ```
4. Set up the database (also runs automatically on every `bun run start`):
   ```bash
   bun run db:migrate
   ```
5. Run the development server:
   ```bash
   bun dev
   ```

## 🔑 Sign-in with Serika Accounts

SerikaCloud has no passwords of its own: everyone signs in with their Serika account
(accounts.serika.dev) through the sign-in hand-off. The browser goes to accounts, signs in
there with any method (password, passkey, Discord, GitHub, email link, 2FA) and comes back
to `/api/auth/accounts/callback` with a one-time code that only this server can redeem
(service key + PKCE). The accounts session is re-checked every few minutes, so signing out
everywhere, a ban or a suspension on accounts also ends the SerikaCloud session.

| Variable | Default | |
| --- | --- | --- |
| `SERIKA_ACCOUNTS_SERVICE_KEY` | (falls back to `AUTH_SERVICE_INTERNAL_KEY`) | SerikaCloud's key on accounts (`SERVICE_CLIENTS` entry `serika-cloud=…`). Required. |
| `SERIKA_ACCOUNTS_URL` | `https://accounts.serika.dev` | Where browsers sign in. |
| `SERIKA_ACCOUNTS_INTERNAL_URL` | the public URL | Server-to-server address, if different. |
| `SERIKA_ACCOUNTS_PRODUCT` | `serika-cloud` | Hand-off product id. |
| `SERIKA_ACCOUNTS_RECHECK_SECONDS` | `300` | How often a session is re-verified. |
| `SERIKA_STAFF_KEY` | | Key for serika.moe's staff directory (`/api/internal/staff/<product>`), the same kind Serika Accounts uses. |
| `SERIKA_STAFF_PRODUCT` | `cloud` | SerikaCloud's product in the staff directory. |
| `ADMIN_EMAILS` | | Comma-separated emails that are always admins (`ADMIN_USER` still counts). |
| `AUTH_SECRET` | | Auth.js secret for SerikaCloud's own session cookie. |

**Admins** are managed on serika.moe (Admin → Staff): role `admin` in SerikaCloud's product
there. Until the directory has that product, SerikaCloud's admins are the Serika Accounts admins
from the same directory. It is checked at sign-in and with every session re-check, so taking
someone off the staff page removes their admin here too. Admins are ordinary users as well
(their own files, mail, docs) with the Admin section on top.

Accounts registers the four callbacks (`https://{cloud,write,mail,present}.serika.dev/api/auth/accounts/callback`)
for product `serika-cloud`. Outside production, `http://localhost:*` callbacks work too.

**Existing users** keep their files: the first time someone signs in with a Serika account
whose (verified) email matches a SerikaCloud user, that user is linked to it. Sessions from
before the switch are signed out once.

## 📦 Self-Hosting & Local Storage

SerikaCloud is designed to be easily self-hosted on Linux servers. To use local disk instead of S3:

1. Update `.env`:
   ```env
   STORAGE_PROVIDER="local"
   LOCAL_STORAGE_PATH="/media/your-hard-drive/serika-data"
   ```
2. The application will automatically create the directory structure and manage files locally while maintaining full performance.

### Database migrations on deploy

`bun run start` first runs `scripts/migrate.ts`: every idempotent `prisma/sql/*.sql` in name
order, then `prisma db push` (never with `--accept-data-loss`). A step that fails is logged
and the app starts on the existing schema; set `MIGRATE_STRICT=1` to stop instead, or
`SKIP_DB_MIGRATE=1` to skip. Put changes `db push` won't make unattended (unique indexes,
NOT NULL changes, data fixes) in a new numbered `prisma/sql/` file written to be safe to run
again.

### Mail webhooks

`MAIL_WEBHOOK_SECRET` is required for `/api/mail/incoming` (the MTA sends it as a bearer
token). SES receipt via SNS needs `SES_SNS_TOPIC_ARN` (comma-separated allowed) and
`SES_S3_BUCKET_NAME`; messages are signature-checked and must name that topic and bucket.

### Large uploads behind Cloudflare / Coolify

Browser uploads use authenticated multipart requests, normally **16 MiB per request**, so a multi-gigabyte file does not exceed Cloudflare's per-request upload limit. Backblaze/S3 assembles the parts in object storage; local storage assembles them on disk. Failed chunks are retried individually, and the file becomes visible only after its size and quota have been checked.

- Deploy the updated frontend and API together (`bun install --frozen-lockfile`, `bun x prisma generate`, `bun run build`, then restart). Existing tabs must refresh to load the new uploader. No database migration or bucket CORS change is required.
- Keep `AUTH_SECRET` or `NEXTAUTH_SECRET` set to the same persistent value on every app instance. Upload sessions are signed, scoped to the signed-in user, and expire after 24 hours.
- Standard Cloudflare upload limits can stay enabled. If an additional nginx/Traefik proxy has its own body limit, allow **at least 64 MiB** per request (for nginx, `client_max_body_size 64m;`). Chunk size increases for files above 156.25 GiB, up to 64 MiB. The maximum file size is 625 GiB, subject to the user's storage quota.
- The S3/B2 key must allow multipart creation, part upload/listing, completion, abort, object HEAD/read, and deletion. Configure the bucket's lifecycle to abort incomplete multipart uploads after at least one day, so closing a browser cannot leave abandoned parts indefinitely.
- For local storage, mount a persistent `LOCAL_STORAGE_PATH`, shared between replicas. Staging uses its `.uploads` directory and final assembly temporarily needs enough disk for both the parts and the finished file. Abandoned session directories older than 24 hours can be removed; never remove active sessions.
- A JSON `413` with code `STORAGE_QUOTA_EXCEEDED` means the account lacks space; an HTML `413` generally comes from a proxy body limit. The uploader displays the specific error and does not repeatedly retry permanent failures.

Run all tests with `bun run test`, or only the upload regression checks with `bun run test:uploads`. The suites run separately to isolate mocked database/auth modules from the real local-storage tests.

## 🤖 Agent Friendly

This repository includes an `AGENTS.md` file designed to help AI coding assistants understand the architecture and conventions of the project, making it perfect for pair-programming with AI.

## 🤝 Contributing

We welcome contributions! Please see our [CONTRIBUTING.md](CONTRIBUTING.md) for the PR guide and branching conventions.

## 📄 License & Compliance

SerikaCloud is licensed under the [MIT License](LICENSE). 

For a comprehensive list of third-party packages and their respective licenses, please refer to [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
