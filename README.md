# RMS

RMS (Requirement Management System) is a self-hosted tool for managing requirements and tests across product lines. A requirement has a stable ID, an owner, revision history and a discussion. Test results identify the exact revisions they verified.

**[Preview the module workspace](https://simple-tom-55.github.io/RMS/doors-ish-test/)** · [Original demo](https://simple-tom-55.github.io/RMS/) · [Run locally](#run-the-demo-locally) · [Self-host RMS](#run-the-authenticated-app)

This branch, `doors-ish-test`, opens directly in a numbered requirements sheet. To try it offline, download this branch with **Code → Download ZIP**, extract it and open `demo.html`. If you already have this branch checked out, open the file from the repository root. The two online demos keep separate sample edits, profiles and view preferences.

**Use sample data only.** The offline demo includes three fictional products. It keeps edits in this browser when storage is available and has no connection to a shared RMS workspace.

## Work in a module

- **Navigate.** Expand a project in Explorer to open Requirements, Test cases or Traceability. Click the project name for its overview. The module outline jumps to a section. The chevron beside a section number folds its children. Sorting keeps matching children with their parent. Use the permanent ID for references because a move can change the outline number.
- **Inspect.** Click an ID or title. A wide window shows the record alongside the sheet. On a smaller screen it opens over the sheet. Follow links and switch between details, results, comments and revision history. Press Esc to close the panel.
- **Edit.** Click a status, priority or owner. Double-click a statement or custom value, or use the pencil to edit a title. Arrow keys move the focused cell. In Object text, Enter edits the title and F2 edits the visible statement. Save with Ctrl+Enter or ⌘+Enter. Esc cancels. A saved change creates a revision wherever that object is shared.
- **Trace.** Select a count in Links and choose **Manage links** to connect or disconnect an existing requirement and test. The count reflects this project. The inspector includes related records across projects. In the matrix, click the chain icon to manage links directly. Changing a link revises the test and makes prior results stale.
- **Customize.** Use **Standard view → Attribute view** to see custom fields. Drag a header edge to resize it or double-click the edge to reset it. Set columns, filters and sort order, then choose **Save view as…** from the view menu. Named views are local to this browser, user, project and module. Column widths apply across views. Search terms are temporary.

**Pilot status.** Start with fictional data. All signed-in accounts can see and export every project. The app uses one database and one workspace-wide revision counter. Review the [deployment boundaries](docs/operations.md#account-boundaries) before choosing an audience or entering company data.

## A five-minute walkthrough

1. **Start with a real review question.** In Atlas, open **ATL-001 · Sensor sampling interval and accuracy**. Read **Comments**, then expand **History**. The wording changed before approval. **Links** shows the test cases that cover it.
2. **Try a reviewer account.** Close the panel and select **Offline demo → Light user**. Post a comment on ATL-001. Editing and running tests are unavailable. Return to **Full user**.
3. **Show why revisions matter.** Edit the statement and save. The two previous passing results become stale. Open a linked test, read the steps, and record a simulated result. Both tests must pass on current revisions to mark the requirement as passed again.
4. **Compare linked requirements.** In **Traceability**, search for **ATL-001**. Compare the Level 1 statement with its four Level 2 children. Search for **ATL-004** to isolate temperature accuracy alongside its parent and test ATL-T004. Clear the search and choose **Add child** to draft another Level 2 requirement under that parent.
5. **Preserve and share.** Compare the project with **Baselines → Field trial 1.0**, or capture a new baseline. Print the frozen specification from its comparison dialog. From **Requirements → Export**, download an Excel workbook or a complete workspace JSON file.

Use your browser’s **Back** and **Forward** buttons to revisit records and tabs. Right-click a requirement ID or title to open it in another tab or copy the link. A demo link points to a view in the recipient’s own copy of the sample data. It does not include your edits.

The standalone file and local HTTP preview have separate browser storage. Moving the file, switching browsers or using private browsing can change access to saved edits. Use **Export → Workspace JSON** to keep a copy. **Offline demo → Reset demo** discards edits after confirmation and restores all three fictional projects. Previously edited Atlas demos gain the field definitions without adding fictional values to saved requirements.

## Reuse work across product lines

Open **All projects** at the top of Explorer to work across products. Select a product card to narrow the list, or choose **Shared** to see records used by more than one product. The first project shown for a record is its home. It supplies the permanent ID and custom fields. Sharing changes which registers and reports use a record. All workspace members already have read access across projects.

| When you need | Choose | What happens |
| --- | --- | --- |
| Identical wording across products | **Reuse → Share original** | Each selected project uses one requirement ID, discussion, approval status and revision history. Changes apply everywhere. Verification is calculated separately for each project. |
| Similar wording with local differences | **Reuse → Adapt as draft** | Pick the destination and review the wording. The draft gets a new ID and a link to the source revision. Ownership, attributes, hierarchy and tests are independent. The draft indicates when the source advances. |
| A single end-to-end procedure | **New system test** or **Test cases → Edit** | Select participating projects and link their requirements. Selecting a requirement outside the current selection adds its home project. One execution records one outcome against the complete set of linked revisions. |

**Try the example.** Open **All projects → Shared → BLM-T003**. The test checks that Bloom stops irrigation on schedule and Harbor reports the metered volume. Under **Results**, see the four revisions exercised together. Open **HBR-001** to compare verification in the two products. **BLM-007** shows a separate draft adapted from **HBR-002**. Earlier demos with local edits keep those edits and may lack the new examples.

A project-specific procedure contributes only to that project's verification. Use separate procedures when products need independent outcomes. Sharing or unsharing a record creates a revision and makes earlier results stale. Remove or update incompatible test links before withdrawing a requirement from a project. Existing runs and reports keep their original revision references. Each participating project can report the runs performed while it was included on the procedure.

Project baselines freeze shared records and the additional requirements needed to assess system tests. The workbook includes sharing history and linked requirements from other projects when applicable. CSV includes project membership and draft origins. Workspace JSON preserves the complete relationships.

## Write and review two levels

Each project represents one product line. Start with a **Level 1** requirement describing an outcome the product must provide. Give each independently verifiable part of that outcome a **Level 2** requirement. Every child has one Level 1 parent in its home project. Sharing a child alone shows its home parent for context in the receiving traceability matrix. Add a child in **Traceability** to preselect the parent, or choose a level in **New requirement**. IDs stay fixed when a child moves between parents. The new revision records the change. Move the children first if a parent needs to become a child.

**Requirements** is the searchable module. Use **Filter → Level** to review one tier at a time. Enable the **Parent** column to see the link. Both the module and **Traceability** start with **Full text** on. Select and copy complete statements directly, or turn off **Full text** to scan the titles. **Columns** remembers each project and view separately in this browser when storage is available.

**Traceability** shows each Level 1 requirement once on the left, with its children to the right. On small screens the children follow their parent. Collapse a group to scan the next parent. Searching for a parent shows the whole group. Searching for a child keeps its parent in view. Filter by status, verification, priority, type or owner at either level. Use **No children** to find parents that still need decomposition.

A parent's own tests appear beneath its statement. Each child's tests and verification appear on its row. The Level 2 coverage percentage counts children with at least one linked test, regardless of the result. A passing parent test does not automatically verify its children. Use **L2 without tests** to find gaps. The workbook, CSV and printed specification follow the same parent-first order. JSON retains the original links and revisions.

## Customize requirement attributes

Open **Requirements → Attributes → New attribute**. A field belongs to one product line and is available on both levels of requirements created there. Manage shared records’ fields and bulk updates in their home project. Administrators and full users manage definitions and values. Light users can inspect them, choose columns, filter, export and comment. There are no private fields.

| Field type | Atlas example | What the author enters |
| --- | --- | --- |
| Link or S3 location | SharePoint memo or GitLab reference | An HTTP or HTTPS URL or an S3 object or folder path |
| Text | Source reference | A memo number and section, such as TM-014 §2.1 |
| Single choice | Subsystem | One option, such as Sensing |
| Multiple choice | Verification method | Any combination of Test, Analysis, Inspection and Demonstration |
| Bulleted list | Review checklist | One free-form entry per line |

**Try it in Atlas.** Open **ATL-001** and scroll to **Attributes**. The memo and source file also appear under **Links**. To display **SharePoint memo** and **Verification method** beside the wording, select them in **Columns**. Both are visible by default in the Atlas traceability matrix. Search for `TM-014` to locate other requirements based on that memo. Open **Filter** to select a choice, find unfilled fields or show populated fields. Traceability has separate column settings and displays enabled values under each parent and child. The sample destinations use fictional addresses under `example.org`.

**Change values.** Edit one requirement or choose **Attributes → Set values** for a field. Select records by ID or wording, review their current values and confirm the proposed replacement or clear. Assignment replaces the whole value, including all selected choices or bullets. Only changed requirements get new revisions. As with a wording change, linked test results become stale. A conflict cancels the entire batch.

**Change definitions.** Rename an attribute, add choices, or use the arrows to reorder choices. Each choice has a permanent ID, so renaming it updates all current displays. Choices in use must be reassigned before removal. Archive a field to hide it and keep its values, then restore it from **Archived** if needed. For a different field type, create a new attribute. **Attributes → History** records definition changes separately from requirement edits. Earlier revisions and baselines retain their original labels and values.

**References and portability.** Prefer a SharePoint link that requires normal document access or a GitLab file link pinned to a commit. Use the text field for the document identifier as a fallback. RMS stores URLs and opens them on request. It does not fetch or synchronize the files. Anyone with workspace access can read exported links, including archived fields, so keep credentials and access tokens out of URLs. CSV and Excel include labeled attribute columns. Print includes populated values. JSON preserves the definitions, IDs and assignments.

A project supports up to 64 active attributes per record type. Text and link values allow up to 4,000 characters. Choice fields support up to 100 options. Free lists allow up to 100 distinct entries of 300 characters each.

## Test cases and result evidence

In the Atlas demo, open **Test cases → ATL-T003 → Results**. Choose **Test cases → Attributes** to customize two independent groups of fields. Each supports the same five types as requirements.

| Group | Included fields | When to use them |
| --- | --- | --- |
| Test cases | Procedure link, Automation ID | Identify the maintained procedure or the test name in an automation framework. Assign values in **Edit** or use **Set values** across several tests. A procedure change creates a revision and makes its prior result stale. |
| Test results | Evidence link, Execution ID | In **Record result**, record the output location and job or lab execution identifier alongside the outcome and notes. Each execution starts with blank fields. Earlier entries keep their values and field labels. |

In Atlas, ATL-T003 shows an S3 folder, ATL-T004 a SharePoint document, and ATL-T008 separate GitLab artifacts for a failure and a passing retry. The test list shows the latest evidence by default. Use **Columns** for more fields and **Filter** for missing evidence. Search all projects for `gitlab-job-8514` to find the earlier failure. The permanent RMS run ID is independent of the execution ID you enter.

Open HTTP or HTTPS links in a new tab. Copy an `s3://bucket/path/` location into your existing tools. Use durable, access-controlled references. Keep credentials, access tokens and presigned URLs out of saved fields. RMS never uploads, retrieves or backs up the remote contents of a link. The [integration plan](docs/integrations.md#test-execution-import) describes future automated imports.

## Write a test report

Open **Test reports** in the Atlas demo. **ATL-R001** covers a 321-hour battery test against a 336-hour minimum. It includes a comparison plot and an original lab PDF. Existing edited demos retain their work and may have no sample report.

1. Select **Test reports → New report** or **Test cases → Results → Create report** on a specific execution. Select the runs to include. For a review of a retry, select both the failed and passing attempts. **Add latest per test** adds each matching test's latest result only.
2. RMS fills in the requirement IDs, statements, test procedures, notes and result fields from the revisions that were tested. Use **Insert reference** to cite these in the summary, environment or conclusion. Check warnings about IDs that do not match the selected runs. The warning is advisory and covers IDs that use a workspace project prefix.
3. Paste screenshots, drop files or choose PNG, JPEG and PDF files. Add a caption for each. Use **Create report** to save and preview. Subsequent edits create numbered revisions. Select any revision to view or export it, including its original files. The **Links** tab of a requirement or test shows related reports.
4. Choose **Word**, **PDF** or **Evidence ZIP**. On a hosted server, **Copy report link** returns to the displayed revision after sign-in. Test and requirement links open the current records, while the report retains the exact earlier wording.

| Output | Contents |
| --- | --- |
| Word | Editable DOCX with a linked results index, a procedure and requirement breakdown, evidence references and inline figures. Offline citations jump to the matching execution. Changes made in Word stay in the downloaded copy. |
| PDF | A print layout with traceability, figures and an inventory of supporting files. Choose **Save as PDF** in the print dialog. Disable browser headers and footers to omit local paths and URLs. |
| Evidence ZIP | The Word report plus the original images and PDFs. Extract the whole ZIP before following relative file links. External evidence URLs stay links. |

RMS lists supporting PDFs in the report and keeps their original files separate. The pilot allows 12 attachments and 4 MiB combined per revision, with up to 32 MiB of stored files across the workspace including history. Offline browser storage can fill sooner. Use evidence links for larger files. Reports and files are visible to every workspace member and included in workspace JSON and SQLite backups. Only full users and administrators can create and revise reports.

## Run the demo locally

To serve the standalone file over HTTP, run `npm run demo` from the repository root with Node.js installed. Once the terminal shows “Demo ready”, open [the local demo](http://127.0.0.1:4312/). Stop it with Ctrl+C. This preview uses the same fictional data as the live demo and requires no database.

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
| Full and light users | Full users create projects, edit content, record test outcomes, author reports and capture baselines. Light users can read, export and comment. Administrators also manage accounts and backups. |
| Traceability | Link parents and children in one project. A test may verify multiple requirements and vice versa. A link counts toward test coverage even if the test has never run. |
| Verification | Each result captures a procedure revision and all linked requirement revisions. Any new revision makes that evidence stale. A requirement passes only when all its linked tests have current passing results. |
| History | Edits create full snapshots with author and time. Comments and results are append-only. Baselines freeze requirements, tests and the latest result per test. The activity view is project-specific. |
| Export | CSV lists requirements. XLSX contains eight worksheets. Print or save a PDF specification in the browser. Test reports also export to Word, PDF and ZIP. JSON includes every project's content, revisions, discussions, runs, baselines, test reports, attachments and member directory. |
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

The [GitHub Pages workflow](.github/workflows/demo.yml) publishes the original demo at the site root and the module demo under `doors-ish-test/`. Each directory includes its own notices and offline ZIP. The public `main` branch builds the combined site after changes to the original demo or a successful [preview check](.github/workflows/preview.yml) on `doors-ish-test`. Self-hosting, Docker, GitLab CI/CD and the offline file work independently of Pages.

| Directory | Responsibility |
| --- | --- |
| `client/` | React components, styles, export formats and separate server and offline data adapters |
| `shared/` | Domain rules shared by the API and demo, plus fictional fixtures |
| `server/` | HTTP server, sessions, roles, SQLite transactions, audit events and recovery CLI |
| `deploy/` | Container registry authentication, release and rollback scripts, simulated release tests |
| `tests/` | UI rendering, export, domain, authentication, conflict and recovery checks |

The first pilot should measure concurrent editing, recovery time and how easily reviewers can spot an untested change. Before broader rollout, evaluate project-specific access controls, SSO and MFA, formal approvals, independent audit retention and a per-record database design. Approval status is an editable field. It does not capture a signed approval or enforce separation of duties.
