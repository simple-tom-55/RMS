# Automatic releases from a private GitLab project

Use one Linux host for a pilot. The host can be a lab VM or a private AWS instance with persistent storage. This approach replaces one container at a time, so plan for a brief interruption. No AWS API key, SSH deploy key, inbound webhook or connection from the running app to GitLab is required.

## How the pipeline works

| Stage | Trigger | Work |
| --- | --- | --- |
| Verify | Branch and merge request pipelines | Clean npm install, compare both clients with fresh builds, run Node tests and simulate release failures |
| Publish | Successful push to the protected default branch | Rootless BuildKit pushes a commit-tagged image to this project's GitLab registry and saves the digest in the job's release.json artifact |
| Deploy | Same protected push with the protected variable `RMS_DEPLOY=true` | The target host pulls that exact digest, checks the branch tip, takes a database backup, replaces the container and checks its health |

GitLab serializes deployments using a resource group. A file lock prevents simultaneous local rollbacks. The script checks the current host image against the running container, rejects a different registry or unreviewed Compose changes, and skips redeploying an already healthy digest. It saves the previous image reference and attempts recovery on a failed rollout.

## One-time preparation

1. Import the repository into a private project. Enable its container registry and protect the default branch. Require review for changes to the pipeline, deployment scripts, Compose file, Dockerfile and code that will execute on the host. Restrict direct pushes. A push to the default branch includes a merge commit.
2. Provide an isolated runner for untagged verify and publish jobs with the Docker executor, network access to approved package and image sources, and rootless BuildKit support. Match the build architecture to the target host. The images default to `node:24-alpine` and `moby/buildkit:rootless`. For restricted networks, use reviewed internal mirrors and immutable base image digests. Install internal CA trust on the runners, build environment and host as needed. Run GitLab CI Lint on the target instance.
3. Leave `RMS_DEPLOY` unset. Merge a reviewed change to run verify and publish. Obtain the digest from the publish artifact's `containerimage.digest` field. Use the full GitLab registry repository path and digest, such as `registry.example.org/engineering/rms@sha256:…`. Keep the deployed and previous digests available in registry retention rules.
4. Set up a project-specific **protected shell runner** on a dedicated Linux deployment host. Tag it `rms-deploy`, disable untagged jobs and prevent untrusted refs and merge requests from using it. Restrict production environment access to maintainers authorized to release. A shell runner with Docker access can control the host. If your organization cannot isolate and trust that runner, leave automatic deployment off. Review the runner policy with your administrator.
5. Install Docker with Compose v2 supporting `up --wait --wait-timeout`, Git, `jq`, `flock`, `curl` and standard Linux shell utilities. The runner needs access to Docker, the GitLab project, registry and a persistent operator-owned directory at `/srv/rms`. Make that directory writable only by the trusted deployment account. The runner checkout must retain access to `git ls-remote origin` for the latest-commit check. Never place the database in the job checkout.
6. Configure an internal HTTPS endpoint that preserves the browser's Host and Origin headers and forwards to 127.0.0.1 port 4310. See [operations](operations.md) for access boundaries, storage and recovery.

## Bootstrap the host

Run these commands once as the authorized deployment account in Bash. Start in a reviewed checkout of the initial release. Use an empty `/srv/rms` directory and a fresh Compose project named `rms`. Do not reuse a pilot volume by accident. Authenticate the initial pull with a read-only registry credential in an approved credential helper. The automated jobs use temporary registry credentials provided by GitLab.

```bash
umask 077
cp compose.yaml /srv/rms/compose.yaml
cd /srv/rms
# Replace the examples with your internal origin, image repository and actual 64-digit digest.
printf '%s\n' 'PUBLIC_ORIGIN=https://requirements.example.org' \
  'RMS_IMAGE=registry.example.org/engineering/rms@sha256:REPLACE_WITH_DIGEST' > .env
docker compose -p rms config -q
docker compose -p rms pull app
(
  set -e
  export ADMIN_EMAIL=admin@example.org
  read -rs -p "Initial administrator password " ADMIN_PASSWORD
  echo
  export ADMIN_PASSWORD
  docker compose -p rms run --rm -e ADMIN_EMAIL -e ADMIN_PASSWORD app init
)
docker compose -p rms up -d --wait --wait-timeout 90
curl -fsS http://127.0.0.1:4310/healthz
```

Use the actual email and a unique password of at least 14 characters. Keep one unquoted assignment per line in the host's `.env`. Keep application passwords out of that file and GitLab variables. Initialization is only for a new volume. If you choose a different directory, set `RMS_HOME` consistently for the runner and any rollback shell.

Sign in at the HTTPS endpoint, create fictional records, take a backup, and rehearse recovery. Then set the protected project variable **RMS_DEPLOY** to **true**. Use a reviewed merge to test the automatic path with disposable data first. Verify a pre-existing record, a new revision, the deployed digest, external sign-in, and a backup after the release. The pipeline health check only confirms local HTTP and database availability.

## Pause or recover

Disable the protected variable or create `/srv/rms/.paused` to block subsequent automatic rollouts. Coordinate this with any running job. To return to the previous locally cached image, run the command below from a trusted checkout on the deployment host.

```sh
sh deploy/release.sh rollback
```

Rollback also takes a backup. It leaves updates paused. A failed rollout attempts to restart the prior image and also leaves automatic releases paused. Compare `.env`, `.previous-image`, the actual running digest and logs, then check the HTTPS app. If the service cannot start or a schema change is incompatible, preserve the volume and rehearse [database recovery](operations.md#rehearse-a-restore) separately. An image rollback never automatically restores database contents. Plan explicit migration and downgrade steps before introducing a schema change.

After resolving the cause and validating the running release, remove only the `.paused` marker, ensure the protected variable is enabled and retry the deployment for the current branch tip or merge a reviewed correction. For a Compose change, first review the host-specific impact and install the reviewed file on the host. Do not delete or rename the data volume during an update.

### Reference documentation

- [GitLab rootless BuildKit](https://docs.gitlab.com/ci/docker/using_buildkit/)
- [GitLab resource groups](https://docs.gitlab.com/ci/resource_groups/)
- [Self-managed runner security](https://docs.gitlab.com/runner/security/)
- [Docker Compose service startup](https://docs.docker.com/reference/cli/docker/compose/up/)
