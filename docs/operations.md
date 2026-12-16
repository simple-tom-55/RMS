# Operating RMS

Use this prototype for a small pilot with fictional data. Before using company data, have the responsible security and IT teams review the deployment, data classification, access boundaries and recovery plan. This project makes no claim of compliance or suitability for controlled information.

## First start

Run commands from the repository root with Node.js 24.14 or later. The self-hosted app serves the bundled browser files in `client/`. It initializes an empty workspace. The standalone demo has separate storage.

1. Create a private service directory on persistent local storage. Use a dedicated, unprivileged account. Keep secrets and all data outside the repository.
2. Create a random password in a password manager and place it in a file readable only by the service operator. Choose 14–256 characters. Set the initial email and name in the initialization command. The email identifies a local account. RMS does not send mail.
3. Start the service with the same `DATA_DIR` for every run. Only initialization and operator password recovery read the initial secret.

```sh
export DATA_DIR="$HOME/.local/share/rms"
ADMIN_EMAIL=admin@example.org ADMIN_NAME='Pilot admin' \
  ADMIN_PASSWORD_FILE="$HOME/.config/rms/initial-password" \
  node server/cli.mjs init

node server/cli.mjs serve
```

Open [RMS on this machine](http://127.0.0.1:4310). Sign in, add a project, and create individual accounts under **Settings → Members**. Give each person a different initial password through an approved private channel. Have each member use **Settings → Account** to change it. Initial passwords do not expire automatically.

### Moving from an earlier pilot

RMS has its own browser storage, `rms.sqlite` database, session cookie and default service directory. A fresh start will not import previous data. For an earlier pilot using the same SQLite schema, stop writes and take a backup with the existing application. Follow the restore rehearsal below in a **new, empty directory** before initializing RMS. Keep the originals until you have verified the restored instance. The demo uses separate fictional records and cannot restore a server backup.

Older workspaces may contain more than two levels. Traceability shows existing descendants under their top-level parent and flags deeper links with their actual parent ID. To bring them into the two-level model, explicitly move a leaf to a Level 1 parent or promote its parent to Level 1. Review the revised links and retest affected requirements. Existing histories and baselines retain the original links.

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `DATA_DIR` | `./data` | SQLite database directory. Use the same absolute path for all CLI commands. |
| `BACKUP_DIR` | `$DATA_DIR/backups` | Dedicated persistent archive directory for this instance. |
| `HOST` | `127.0.0.1` | Interface to bind. In a container use `0.0.0.0` and publish only to host loopback. |
| `PORT` | `4310` | Listening port. |
| `PUBLIC_ORIGIN` | Loopback URLs on `PORT` | Canonical URL seen by browsers, e.g. `https://requirements.example.org`. No path prefix. |
| `ADMIN_EMAIL` | Required at init | First administrator's email. |
| `ADMIN_NAME` | `Administrator` | First administrator's display name. |
| `ADMIN_PASSWORD_FILE` | Unset | Preferred initial or recovery secret. One final line ending is stripped. |
| `ADMIN_PASSWORD` | Unset | Alternative to the secret file for transient use. Avoid recording secrets in command history. |

Use a filesystem with SQLite locking and hard links. Run one service process per database. Monitor available storage and ensure the service account can create, link and delete files in both directories. Do not share the backup directory between instances because each instance prunes old copies.

## Linux or private cloud pilot

Start the same service on a dedicated internal VM or behind a reverse proxy on a lab host. For a shared deployment, terminate HTTPS at the proxy and set `PUBLIC_ORIGIN` to the exact browser origin. Preserve the external `Host` (including a nondefault port) and the browser's `Origin` header. Forward `/` and `/api/` unchanged to the service. Keep the direct HTTP port private. An HTTP request to `/healthz` checks database access and returns only `{"ok":true}` on success.

Use your existing supervisor to restart the process on failure. Restrict network access, encrypt storage and backup destinations, keep logs private, and monitor failed backups. Validate TLS, recovery, account revocation and performance in a test environment before expanding access.

### Account boundaries

- All signed-in members see the entire workspace, member directory and exports. Light members can comment. Full members can also edit content, run tests and capture baselines. Admins additionally manage accounts and backups.
- No project-level separation, SSO, MFA, external identity lifecycle or approval signatures are implemented. Choose separate environments for teams that cannot share data.
- Passwords use salted scrypt. Two concurrent hashes can use about 256 MiB in addition to normal service memory. Sessions expire after 12 hours. HTTPS enables Secure cookies. The server checks host, origin and per-session CSRF tokens on authenticated writes.
- The in-process sign-in throttle uses five-minute windows per email and peer address. Behind a proxy, requests share the proxy's address. Add appropriate perimeter throttling. Restarting the service resets those counters.
- Admin changes to another account revoke its sessions. A member changing their own password retains the current session. Disabled members remain in the directory to preserve authorship.
- To recover an active account locally, run `ADMIN_PASSWORD_FILE=/private/path node server/cli.mjs reset-password member@example.org` with the correct data directory. This revokes the account's sessions. Protect shell and volume access as administrative privileges.

## Backups and recovery

In **Settings → Backups**, an admin can start a backup or set a whole-hour interval (0 disables automatic runs) and retention of 1–365 copies. Defaults are 24 hours and 14 copies. The service checks at startup and once a minute while running. It takes the first scheduled copy when no prior backup exists. Manual and automatic copies share one schedule and retention policy. A successful backup resets the interval and prunes older copies.

```sh
# Creates a new snapshot and prints its absolute path.
node server/cli.mjs backup
```

Backups use SQLite `VACUUM INTO`, remove active sessions and check the staged copy before publishing a timestamped `.sqlite` file. Each contains project and account data, password hashes, history, settings and the audit log up to the snapshot. These files are **unencrypted** at the application layer. Keep a second encrypted copy in an independent failure domain. Check service logs for backup failures. Exclude unfinished `.partial` files from replication. The browser's JSON export omits credentials and server settings and cannot restore the instance.

### Rehearse a restore

Use a trusted backup from the same application version. Pick a new empty directory and a separate loopback port. Leave your original instance and its backups untouched.

```sh
(
  export DATA_DIR="$HOME/.local/share/rms-restore-test"
  unset BACKUP_DIR PUBLIC_ORIGIN
  node server/cli.mjs restore /absolute/path/to/backup.sqlite &&
    HOST=127.0.0.1 PORT=4311 node server/cli.mjs serve
)
```

Open [the recovery instance](http://127.0.0.1:4311). Sign in with credentials valid at the time of backup. Verify users, recent revisions, comments, baselines, test results and exports. Restoring clears all sessions. Changes made after the snapshot, including account deactivations and password resets, must be reconciled before granting access. Stop the test with Ctrl+C. For an actual recovery, stop writes, preserve the original volume, then point the supervisor at the validated restored directory and its own backup destination.

## Data model and limits

SQLite stores users, hashed sessions, backup settings and audit events in separate tables. The `workspace` table contains one versioned JSON document. Each content change acquires a write transaction, compares the submitted workspace version, applies the shared domain rules, then saves the document and audit event together. A conflicting edit returns HTTP 409. Copy unsaved text before refreshing to reconcile it.

The server loads and writes the whole workspace. Large histories, frequent baselines and many simultaneous editors will increase transfer sizes, memory usage, conflicts and backup pauses. Measure a representative workload before expanding beyond a small team. A larger deployment would benefit from per-record storage, indexed queries, pagination and per-record concurrency checks.

Attribute definitions are scoped to the project. Archived values remain in the database, history, backups and exports. Treat links as workspace content. Do not paste bearer tokens, passwords or anonymous edit links into these fields. Historical labels and choices are captured with revisions and baselines, so include typical choice lists and bulk edits when estimating storage and recovery times.

Each report revision stores references to immutable run IDs and local attachments. Original bytes are stored as base64 in the shared workspace document. Removing an attachment from the latest revision keeps it accessible in history. Workspace JSON exports and database backups include all files. Access links alone do not archive the targets.

The pilot accepts PNG, JPEG and PDF attachments up to 4 MiB combined per report revision and 32 MiB of files per workspace. The app limits action requests to 8 MiB. Check reverse proxy request limits before testing uploads. Base64 increases the request size and each workspace response includes historical files. Treat uploaded documents as untrusted. Type and size checks do not scan for malware or remove metadata. Use reviewed files and approved external storage for larger artifacts. Before scaling, move file bytes out of the workspace document and plan authenticated download, content scanning, storage quotas and coordinated restore tests.

Operators can run `node server/cli.mjs audit` to stream newline-delimited JSON for successful sign-ins, sign-outs, content changes, account updates and backup operations. The log is local and mutable with database access. It omits failed sign-ins and read events. Evaluate independent audit collection and retention for a shared deployment.

### Implementation references

- [SQLite snapshots with VACUUM INTO](https://www.sqlite.org/lang_vacuum.html#vacuuminto)
- [Node SQLite API](https://nodejs.org/api/sqlite.html)
- [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html#scrypt)
