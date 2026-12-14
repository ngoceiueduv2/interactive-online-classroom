# Deployment and repository operations

For the Windows Server IIS pilot, see the [english.mathbook.vn deployment runbook](../../deploy/english.mathbook.vn/README.md). The release script packages Vite assets, the ASP.NET Core API and the sample lesson together.

## Runtime baseline and compatibility
Target `.NET 10 LTS` for ASP.NET Core, `Node 24 LTS` for client tooling, and `MariaDB 11.4+` (`utf8mb4`, UTC). Inspect host topology, reverse proxy WebSocket forwarding/timeouts, TLS certificates, MariaDB privileges/backups and UDP/TURN availability before applying changes. No production migration or configuration changes without explicit owner approval.

## Build and configuration
- Commit global.json/tool versions and generated npm lockfile; dependency version pin, automated update PRs only after packages are present. Use current supported patches. Restore/build/test deterministic commands in README and CI after ILW-001.
- Configuration from appsettings (nonsecret defaults) + environment variables/user secrets. Example keys: ConnectionStrings__LearningDb, Content__Root, Classroom__BaseUrl, Turn__Urls, Turn__SharedSecret, Turn__CredentialTtlSeconds. Store physical secrets outside repo. No values in reports. Use separate development/test DB and synthetic fixtures. No production credentials required in CI.
- Host built Vite assets same origin with ASP.NET Core static files; client API/hub same origin, hashed frontend bundles. Versioned lesson files served with appropriate cache control, accurate content type, file path validation. Do not expose noncontent directories/DB dump or source code. HTTPS required for media except localhost development. Reverse proxy supports upgrade and long-lived websocket connection; avoid proxy caching live state.
- Use native SignalR WebSocket preferred, reconnect and state resync; no separate signaling deployment. Single server instance first. Configure health endpoint without secret details.
- MariaDB uses versioned migrations in [deploy/migrations](../../deploy/migrations). Give each migration a zero-padded numeric prefix. The published app embeds these files and executes them in filename order. Provision a schema on the existing server after approval, with a verified backup and a migration account where practical. Use UTC and utf8mb4.

## coturn
A separate process/service not ASP.NET Core. Verify public IP/relay ports, UDP/TCP access, reachable certificate/domain for TURN/TLS, firewall/NAT mapping, possible 443 conflict; don't change host settings until user approves. Configure authenticated time-limited credentials, quotas, relay port range, non-public internal destinations denied, credential secret server-side. Test direct & forced relay from two real networks. Scope small pilot; measure peak TURN egress and actual relay duration. Avoid relying on public STUN/TURN service without permission/terms. If no reachable relay can be set up yet, mark internet reliability limited; do not claim TURN success from LAN tests.

Set STUN endpoints with `Turn__StunUrls__0` and additional indexed entries. Set `Turn__Urls__0` and additional indexed entries to approved TURN endpoints, and configure the same secret in `Turn__SharedSecret` and coturn's REST auth configuration. `Turn__CredentialTtlSeconds` defaults to 7200. Without these settings, the local browser test uses host candidates. Only joined seats can request credentials.

The consolidated [initial schema](../../deploy/migrations/001_initial_schema.sql) creates all 22 MariaDB tables (`utf8mb4`, UTC) for accounts, rooms, attendance, pinned lesson documents, durable learning state, solo-study lookup history, chat anchors and Google Drive recording sessions. On a disposable Development database, `Database__Initialize=true` applies embedded migrations automatically; on an external host, run the SQL initialization script directly (or `dotnet ILW.Api.dll migrate-db`). External deployment requires the approved HTTPS proxy to preserve the canonical host, forward the trusted scheme and allow WebSocket upgrades.

Restrict access to the DB and backups because workspace rows retain invitation tokens for admin link recovery. For a Windows restore on the same host, restore the MariaDB backup and the configured `DataProtection:KeysPath` key ring together. The configured Windows key ring uses machine-bound DPAPI protection; plan key portability separately before moving to another host. Never use the Development-only seed accounts on an external deployment.

## Security/data minimization
Personal app, not public commercial identity product. Still enforce HTTPS/WSS, random scoped seat tokens, validate and authorize every command, host creation gated, 2-seat limit, bounded requests and rate limits, plain-text escaping, no open TURN. Capability URLs must not be leaked in logs or referer; exchange for session credential and strip token from URL. Protect actual student data and backups, never commit real PDFs, data or recorded files. Recording requires a local destination and a monitor chosen in Chrome, with visible status for both seats. No production telemetry containing student answers, chats, SDP, camera frames or filenames. Retention owner-defined; do not silently delete saved work.

## Release gates
1. Bootstrap + core automated tests green.
2. Disposable MariaDB integration plus browser synthetic two-context tests.
3. Real Chrome Windows/macOS and independent network direct/TURN, local record tested; report not-run matrix honestly.
4. Staging deployment on approved nonproduction path, validate migration and rollback/backup.
5. Owner reviews milestone report and demo and explicitly authorizes production deployment. Agents perform agreed deployment and verification; no auto deploy in CI.

## GitHub operating rules
Default main, private repository unless owner says otherwise. Protected branch/ruleset if supported: PR, required CI, prohibit force push/deletion; do not impose unreachable human-review requirement for a single-owner personal repo, use independent agent review evidence. GitHub Issues map to ILW task IDs, one task per PR (split only when documented). Squash or rebase coherent commits per repo convention. Workflows read-only minimal permissions; pin verified full action SHAs, use dependency review/alerts if available, do not use pull_request_target for untrusted code. Branch protection/rulesets are repository settings, not achieved by a markdown file; verify actual configuration before reporting. No secrets or deploy permissions in bootstrap.
