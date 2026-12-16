# RMS

RMS (Requirement Management System) is a self-hosted tool for managing requirements and tests across product lines. A requirement has a stable ID, an owner, revision history and a discussion. Test results identify the exact revisions they verified.

**[Open demo.html](./demo.html)** · **[Local demo website](http://127.0.0.1:4312/)** · **[Self-hosted sign-in](http://127.0.0.1:4310/)**

Open **demo.html** in a browser straight from the repository. The file contains the entire demo, including Atlas, its six custom attributes, traceability and test cases. It works offline without installing packages or creating an account. To go straight to the field definitions, choose **Requirements → Attributes**. You can also use the [Attributes](./demo.html#attributes) and [Traceability](./demo.html#trace) shortcuts into the same file.

If GitLab displays HTML source, download the file first. The local website links work while their processes are running. Use `npm run demo` for the demo or follow the authenticated server instructions below.

**Pilot status.** Start with fictional data. All signed-in accounts can see and export every project. The app uses one database and one workspace-wide revision counter. Review the [deployment boundaries](docs/operations.md#account-boundaries) before choosing an audience or entering company data.

## A five-minute walkthrough

1. **Start with a real review question.** In Atlas, open **ATL-001 · Sensor sampling interval and accuracy**. Read **Comments**, then expand **History**. The wording changed before approval. **Links** shows the test cases that cover it.
2. **Try a reviewer account.** Close the panel and select **Offline demo → Light user**. Post a comment on ATL-001. Editing and running tests are unavailable. Return to **Full user**.
3. **Show why revisions matter.** Edit the statement and save. The two previous passing results become stale. Open a linked test, read the steps, and record a simulated result. Both tests must pass on current revisions to mark the requirement as passed again.
4. **Compare linked requirements.** In **Traceability**, search for **ATL-001**. Compare the Level 1 statement with its four Level 2 children. Search for **ATL-004** to isolate temperature accuracy alongside its parent and test ATL-T004. Clear the search and choose **Add child** to draft another Level 2 requirement under that parent.
5. **Preserve and share.** Compare the project with **Baselines → Field trial 1.0**, or capture a new baseline. Print the frozen specification from its comparison dialog. From **Requirements → Export**, download an Excel workbook or a complete workspace JSON file.

The demo saves changes in this browser when storage is available. Both shortcuts use the same data. Previously edited Atlas demos gain the field definitions without adding fictional values to saved requirements. Moving the file, switching browsers or using private browsing can change access to that storage. Use **Export → Workspace JSON** to keep a copy of demo edits. **Offline demo → Reset demo** discards edits after confirmation and restores all three fictional projects. For shared data, run the authenticated server.

## Write and review two levels

Each project represents one product line. Start with a **Level 1** requirement describing an outcome the product must provide. Give each independently verifiable part of that outcome a **Level 2** requirement. Every child belongs to one Level 1 requirement in the same project. Add a child in **Traceability** to preselect the parent, or choose a level in **New requirement**. IDs stay fixed when a child moves between parents. The new revision records the change. Move the children first if a parent needs to become a child.

**Requirements** is the searchable register. Use **Filter → Level** to review one tier at a time. Enable the **Parent** column to see the link. Both the register and **Traceability** start with **Full text** on. Select and copy complete statements directly, or turn off **Full text** to scan the titles. **Columns** remembers each project and view separately in this browser when storage is available.

**Traceability** shows each Level 1 requirement once on the left, with its children to the right. On small screens the children follow their parent. Collapse a group to scan the next parent. Searching for a parent shows the whole group. Searching for a child keeps its parent in view. Filter by status, verification, priority, type or owner at either level. Use **No children** to find parents that still need decomposition.

A parent's own tests appear beneath its statement. Each child's tests and verification appear on its row. The Level 2 coverage percentage counts children with at least one linked test, regardless of the result. A passing parent test does not automatically verify its children. Use **L2 without tests** to find gaps. The workbook, CSV and printed specification follow the same parent-first order. JSON retains the original links and revisions.

## Customize requirement attributes

Open **Requirements → Attributes → New attribute**. A field belongs to one product line and is immediately available on both requirement levels, including existing records. Administrators and full users manage definitions and values. Light users can inspect them, choose columns, filter, export and comment. There are no private fields.

| Field type | Atlas example | What the author enters |
| --- | --- | --- |
| Web link | SharePoint memo or GitLab reference | An HTTP or HTTPS URL for a document, file or issue |
| Text | Source reference | A memo number and section, such as TM-014 §2.1 |
| Single choice | Subsystem | One option, such as Sensing |
| Multiple choice | Verification method | Any combination of Test, Analysis, Inspection and Demonstration |
| Bulleted list | Review checklist | One free-form entry per line |

**Try it in Atlas.** Open **ATL-001** and scroll to **Attributes**. The memo and source file also appear under **Links**. On a fresh Atlas demo, **SharePoint memo** and **Verification method** appear in both review views. Use **Columns → Reset columns** to restore these defaults if you previously customized the view. Search for `TM-014` to locate other requirements based on that memo. Open **Filter** to select a choice, find unfilled fields or show populated fields. Traceability has separate column settings and displays enabled values under each parent and child. The sample destinations use fictional addresses under `example.org`.

**Change values.** Edit one requirement or choose **Attributes → Set values** for a field. Select records by ID or wording, review their current values and confirm the proposed replacement or clear. Assignment replaces the whole value, including all selected choices or bullets. Only changed requirements get new revisions. As with a wording change, linked test results become stale. A conflict cancels the entire batch.

**Change definitions.** Rename an attribute, add choices, or use the arrows to reorder choices. Each choice has a permanent ID, so renaming it updates all current displays. Choices in use must be reassigned before removal. Archive a field to hide it and keep its values, then restore it from **Archived** if needed. For a different field type, create a new attribute. **Attributes → History** records definition changes separately from requirement edits. Earlier revisions and baselines retain their original labels and values.

**References and portability.** Prefer a SharePoint link that requires normal document access or a GitLab file link pinned to a commit. Use the text field for the document identifier as a fallback. RMS stores URLs and opens them on request. It does not fetch or synchronize the files. Anyone with workspace access can read exported links, including archived fields, so keep credentials and access tokens out of URLs. CSV and Excel include labeled attribute columns. Print includes populated values. JSON preserves the definitions, IDs and assignments.

A project supports up to 64 active attributes. Text and link values allow up to 4,000 characters. Choice fields support up to 100 options. Free lists allow up to 100 distinct entries of 300 characters each.

## Run the authenticated app

Use a current Node.js release, version 24.14 or later. Checked-in browser bundles let the service run without an npm install. It has no third-party server dependencies.

### Mac or Linux

From the repository root, run the following command. On macOS you can also double-click `Start.command`.

```sh
sh scripts/local.sh
```

On first use, enter a local administrator email, display name and password of at least 14 characters. The script prompts without echoing the password. Open [the sign-in page](http://127.0.0.1:4310/), create a project, and use **Settings → Members** to add individual accounts. Stop with Ctrl+C. Running the same command again uses the existing database at `~/.local/share/rms/rms.sqlite`. No demo records or credentials are inserted.

### Docker on a Linux host

Use Docker Engine and Compose v2. The following example builds a local image, initializes a fresh named volume once, and starts the app. Run the commands from the repository root in Bash. Use your own administrator email.

```bash
docker build -t rms:local .
(
  set -e
  export ADMIN_EMAIL=admin@example.org
  read -rs -p "Initial admin password (14+ characters) " ADMIN_PASSWORD
  echo
  export ADMIN_PASSWORD
  docker compose run --rm -e ADMIN_EMAIL -e ADMIN_PASSWORD app init
)
docker compose up -d --wait
docker compose ps
```

The service listens on the host at [127.0.0.1:4310](http://127.0.0.1:4310/). The `data` volume holds the database and backups. Use `docker compose stop` to stop it. Deleting the volume also destroys those backups. Keep an independent, encrypted copy elsewhere.

For a shared pilot, use one private Linux VM in the lab or on AWS, with persistent storage, an internal HTTPS reverse proxy and a dedicated hostname. Set `PUBLIC_ORIGIN` to the exact HTTPS origin and preserve the original Host and Origin headers. Keep port 4310 private. Use the [operations guide](docs/operations.md) for service configuration, account recovery, backup rotation and a restore drill.

### GitLab deployment

The [pipeline](.gitlab-ci.yml) verifies changes and builds an image for pushes to the protected default branch. The [release guide](docs/gitlab.md) covers registry access, host bootstrap, the protected deployment runner and recovery. Automatic rollout is opt-in. Once configured, a merge triggers a backup, image update and health check. A failed health check triggers an attempt to restart the old image and pauses automatic releases. A code rollback does not rewind user data.

This release pipeline is independent of issue tracking. The [integration plan](docs/integrations.md) describes future GitLab issue, merge request and ClickUp links. No webhook, external token or task sync is configured. Today, **Copy link** on a server record provides a link for pasting into an issue.

## What is stored

| Capability | Behavior |
| --- | --- |
| Projects and IDs | Each product has a permanent prefix. Requirements and tests have separate sequences, such as ATL-001 and ATL-T001. Retire requirements to preserve their IDs. |
| Full and light users | Full users create projects, edit content, record test outcomes and capture baselines. Light users can read, export and comment. Administrators also manage accounts and backups. |
| Traceability | Link parents and children in one project. A test may verify multiple requirements and vice versa. A link counts toward test coverage even if the test has never run. |
| Verification | Each result captures a procedure revision and all linked requirement revisions. Any new revision makes that evidence stale. A requirement passes only when all its linked tests have current passing results. |
| History | Edits create full snapshots with author and time. Comments and results are append-only. Baselines freeze requirements, tests and the latest result per test. The activity view is project-specific. |
| Export | CSV lists requirements. XLSX contains eight worksheets. Print or save a PDF specification in the browser. JSON includes every project's content, revisions, discussions, runs, baselines and member directory. |
| Recovery | Admins can back up immediately and choose an interval and retention count. The defaults are every 24 hours and 14 copies. Only SQLite snapshots support full restore. JSON omits password hashes, server settings and operational audit data. |

## Store the project in Git

The repository root contains the client, server, demo, tests, documentation, Docker configuration and GitLab pipeline. Keep them together. A new clone can open `demo.html` immediately. The repository excludes local dependencies, environment files, databases and backups. Keep operational data and credentials outside the checkout.

On macOS you can use this folder as it is. To place a clean local copy in `~/git_repos/RMS`, run [Install-RMS.command](scripts/Install-RMS.command) from this repository. It copies the current committed branch, removes the local source remote and stops if the destination already exists. No archive is needed.

To publish an existing local checkout, create an empty private GitLab project without a starter README. Run these commands in the RMS folder, substituting the project's clone URL. If an origin already exists, check its URL before pushing and skip the add command.

```sh
git status
git remote -v
git remote add origin 'YOUR_PRIVATE_GITLAB_CLONE_URL'
git push -u origin main
```

The push may start the GitLab pipeline. Review the release guide above before enabling automatic deployment. Git holds the application source. Use SQLite backups to recover a running workspace.

## Development

```sh
npm ci
npm run build
npm run check:build
npm test
sh deploy/test.sh
```

Edit the JSX, CSS and modules. Run the build and commit the regenerated `client/app.js`, `client/app.css` and `demo.html` with your changes. GitLab verifies that all three files match a fresh build. The build uses pinned React and esbuild dependencies. For an isolated network, mirror the npm packages and base images in approved internal registries. See [third-party notices](THIRD-PARTY.md).

| Directory | Responsibility |
| --- | --- |
| `client/` | React components, styles, export formats and separate server and offline data adapters |
| `shared/` | Domain rules shared by the API and demo, plus fictional fixtures |
| `server/` | HTTP server, sessions, roles, SQLite transactions, audit events and recovery CLI |
| `deploy/` | Container registry authentication, release and rollback scripts, simulated release tests |
| `tests/` | UI rendering, export, domain, authentication, conflict and recovery checks |

The first pilot should measure concurrent editing, recovery time and how easily reviewers can spot an untested change. Before broader rollout, evaluate project-specific access controls, SSO and MFA, formal approvals, independent audit retention and a per-record database design. Approval status is an editable field. It does not capture a signed approval or enforce separation of duties.
