# GitLab and ClickUp integration plan

RMS has no running webhook receiver, polling worker, API tokens or external account connections. The release pipeline operates independently of application data. Today the **Copy link** button in a self-hosted record gives a stable address that a developer can paste into an issue. Opening it still requires sign-in.

## Manual references available now

Create a **Link or S3 location** field under **Requirements → Attributes**. Store a SharePoint memo, an issue URL or a GitLab file permalink in that field. The Links tab lists populated references. Prefer a commit-specific link when reviewers need the original source revision. RMS does not follow file moves, check permissions at the destination or receive changes from those services. An RMS baseline stores the URL and its label. It does not capture the linked file.

## Suggested convention

Start with one approved GitLab project and a single requirement ID line in the issue or merge request description.

```text
Requirements: ATL-001, ATL-007
```

A later version could recognize an equivalent label such as `requirement::ATL-001` and a ClickUp custom field with the same values. Make IDs exact matches against the project registry. Make unknown references visible to a maintainer instead of creating requirements automatically.

## Implementation outline

1. Give each connector an allowlisted service origin and repository mapping. Enforce the intersection of permissions on both sides before displaying external metadata. A private issue title can itself be sensitive.
2. Receive create, edit, close, reopen and merge events. Authenticate delivery, reject replays, limit payload size and reconcile missed events on a schedule. Keep credentials in the host secret store. Never let a submitted URL choose a service endpoint.
3. Store the provider, repository, native record ID, entity kind, requirement ID, validated destination URL, event ID and synchronization time. Deduplicate events and record link additions and removals. Avoid storing raw external bodies.
4. Show links under **Links** with last sync time and failure state. Removing a reference should retire the link and preserve its history. Include the link table in exports, baselines and backups.
5. Keep these links informational. A merged change alone cannot establish a passing test result. Model CI evidence separately with exact requirement and procedure revisions.

Before enabling the connector, test out-of-order deliveries, private repositories, credential rotation, duplicate labels, changed descriptions, unavailable services and permission revocation.

## Test execution import

RMS already ties each manual result to one test ID and its exact procedure and requirement revisions. A report selects those recorded runs by their internal IDs. The release pipeline deploys RMS itself. It does not submit outcomes for product tests.

A future GitLab or test framework adapter could produce the same domain action as **Record result**. The example uses the Atlas demo's field IDs and test revision. This is a data mapping example, not a public ingestion endpoint.

```json
{
  "type": "run",
  "testId": "ATL-T003",
  "testRevision": 1,
  "requirementRevisions": { "ATL-003": 1 },
  "result": "Failed",
  "notes": "The station recorded 321 of the required 336 hours.",
  "attributes": {
    "ATL-RA001": "s3://rms-example-evidence/atlas/ATL-T003/LAB-0321/",
    "ATL-RA002": "LAB-0321"
  }
}
```

1. Bind each test to its RMS test ID. An optional Automation ID such as `test_battery_reserve` can help resolve a framework's test name. Reject missing or ambiguous mappings. The free-text identifier has no uniqueness constraint.
2. At job start, retain the test revision and all linked requirement revisions alongside the build SHA. Read the project's result field IDs and types. Use field IDs for writes so renaming a field is harmless.
3. Map outcomes explicitly to Passed, Failed or Blocked. Preserve job identity and a permanent evidence reference. Avoid presigned URLs and job tokens. Authenticate the adapter separately and scope it to permitted projects. Deduplicate by provider, project, job, attempt and test ID before recording. Treat a retry as a new execution.
4. If the procedure or requirement revisions change during the run, RMS rejects the stale submission. Route the mismatch for review instead of silently relabeling the evidence. Keep the internal run ID for each accepted result. A future report generator can select those IDs, which already resolve to the right requirements.

A future adapter needs its own authenticated API and replay protection. The current browser API uses a signed-in session, CSRF checks and the workspace version. Do not copy a user's session or credentials into CI variables.
