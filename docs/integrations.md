# Future issue and merge request links

RMS has no running webhook receiver, polling worker, API tokens or external account connections. The release pipeline operates independently of application data. Today the **Copy link** button in a self-hosted record gives a stable address that a developer can paste into an issue. Opening it still requires sign-in.

## Manual references available now

Create a **Web link** field under **Requirements → Attributes**. Store a SharePoint memo, an issue URL or a GitLab file permalink in that field. The Links tab lists populated references. Prefer a commit-specific link when reviewers need the original source revision. RMS does not follow file moves, check permissions at the destination or receive changes from those services. An RMS baseline stores the URL and its label. It does not capture the linked file.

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
