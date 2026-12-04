# DoctorFinder production rollout plan

**Goal:** Keep the portable Windows download and add an invite-only Azure release from `main`. An application-source merge should produce both outputs from the same commit: `DoctorFinder-Windows.zip` on GitHub Releases and a tested Linux image deployed by digest to Azure. One release must not depend on the other succeeding. Windows setup, the UI, and browser-local notes and profiles remain as they are today.

**Current baseline:** The pilot is working with a budget and alert, ingress and all three TCP probes on `3000`, single-revision mode, and `0–1` replicas. The repository includes a container smoke check and a manual-only pilot deployment workflow that mirrors the existing ACR build and app update. See the [pilot runbook](azure-pilot.md) for OIDC setup and the first workflow run. The Windows release workflow still publishes on its existing source paths.

## Tracker

Use the IDs in PRs and session handoffs. Mark an item done only after its acceptance checks pass; add the PR/run link or relevant output to the session log below. If a cloud or repository permission is missing, record the exact blocker and who can resolve it. Start each session by checking the next open item and its dependencies.

| Done | ID | Scope | Depends on | Who can do it |
| --- | --- | --- | --- | --- |
| [x] | AZP-00 | Prove the Azure pilot and record the working configuration | — | Azure operator |
| [ ] | AZP-01 | Merge and verify the container build foundation | AZP-00 | Repo maintainer |
| [ ] | AZP-02 | Decide production URL, registry, and owners | AZP-00 | App owner + Azure/Entra operator |
| [ ] | AZP-03 | Codify and provision the production environment | AZP-02 | Contributor + Azure/Entra operator |
| [ ] | AZP-04 | Configure GitHub-to-Azure identity and permissions | AZP-02, AZP-03 | GitHub + Azure administrators |
| [ ] | AZP-05 | Build the publish/deploy workflow and rehearse it against the pilot | AZP-01, AZP-04 | Contributor + Azure operator |
| [ ] | AZP-06 | Verify access, rollback, and both release outputs; enable production deployment | AZP-03, AZP-05 | App owner + release operator |
| [ ] | AZP-07 | Hand over operations and review the first week | AZP-06 | App owner |

## AZP-01 — Merge the build foundation

- Start with `Dockerfile`, `.dockerignore`, `scripts/smoke-production.mjs`, and `.github/workflows/container-smoke.yml`. Open a PR and check both the existing Windows `Test and build` and Linux `Build and smoke-test container` jobs. After the first successful run, add the Linux check to the `main` ruleset without removing the Windows check.
- Preserve the existing Windows packaging, release tag convention, and download path. Review the [Windows triggers](../.github/workflows/windows-package.yml) before the production launch: an app-source change already triggers both workflows. Decide in a separate PR whether shared dependency changes (`package.json`/lockfile) and the Windows packager should also trigger ZIP releases. Docker-only changes should not publish a ZIP.
- **Done when:** PR checks pass on GitHub, the first suitable source merge builds the container and produces the existing ZIP release, and the ZIP launches on Windows. The container job uses no Azure credentials and publishes no image at this stage.

## AZP-02 — Decide production boundaries

- Use a separate production Container App and resource group. Keep the existing pilot available for rehearsals. Choose a stable production URL (Azure hostname or custom domain) before users start collecting notes; name the person responsible for DNS if applicable.
- Decide if production should use a shared ACR or a separate one. If shared, choose a production repository or a clear tagging strategy and document which digests are retained for rollback. Confirm the existing budget/alert scope also covers production and the registry, or extend coverage. A budget alert does not cap spend.
- Confirm the five allowed users and who can invite Entra guests or revoke access. Record environment names, owners, and non-secret settings; keep credentials out of Git and run logs.
- **Done when:** URL, region, resource boundaries, image retention approach, and repo/Azure/Entra owners are recorded here or in the linked provisioning PR.

## AZP-03 — Define and provision production

- Add parameterized Bicep under `infra/azure/`. Declare HTTPS ingress on `3000`, all three TCP probes on `3000`, single-revision mode, starting resources of `0.25` vCPU and `0.5 GiB`, `0–1` replicas, pull identity, and limited log retention. Keep normal code releases limited to changing the image digest, so they cannot overwrite authentication or networking.
- Configure single-tenant Entra authentication and the HTTPS callback for the production hostname. Require authentication on both UI and API and require enterprise-app assignment. Set up secret storage and note the rotation owner and expiry. Follow the [pilot runbook](azure-pilot.md) if portal setup needs a starter image; keep DoctorFinder closed until auth is configured.
- **Done when:** Bicep builds and `what-if` shows only intended changes; production settings can be reproduced without guessing portal values; an assigned tester can sign in and an unassigned user cannot access the app.

## AZP-04 — Give GitHub scoped Azure access

- Use GitHub OIDC with Azure federated credentials scoped to this repo and the intended GitHub environments or `main` ref. Provide `id-token: write` only to deployment jobs. Neither PR builds nor the Windows job should be able to deploy.
- Use a release identity with only the required registry push and target app update permissions. The app wakes with its own pull-only identity. Keep bootstrap (role assignments, Entra registration, infrastructure creation) outside the routine release job.
- **Done when:** the approved pilot workflow can sign in and access only its intended release resources, production access is configured for the production job, and there is no long-lived Azure deployment credential in GitHub.

## AZP-05 — Implement and rehearse releases

- The first manual pilot workflow mirrors the existing ACR quick build. The separate container smoke check does not test the exact ACR-produced image; testing the deployed artifact and rehearsing deployment and rollback in Azure are still open.
- Extend the manual workflow to smoke-test the exact image before deploying it by digest. Record commit, new digest, previous digest, and resulting revision in the workflow summary. Keep Windows packaging in its own workflow.
- Serialize deployments per environment. Wait with a timeout for the **new** revision to become ready; do not treat an older healthy revision as success. Check that unauthenticated requests to `/` and `/api/doctors?plz=invalid` are blocked or redirected by the auth layer. Report revision state and useful logs on failure; avoid treating a KVS outage as a build failure.
- Test rollback by redeploying a known-good retained digest. Document the command or manual workflow, its expected output, and where operators find previous digests. Prevent an older queued commit from replacing a newer production deployment.
- **Done when:** a successful pilot run promotes the exact tested digest, a non-ready revision is reported as failed, and rollback to the previous image is demonstrated without changing sign-in settings or the app URL.

## AZP-06 — Enable production deployment from `main`

- Make the tested publish/deploy path run on relevant pushes to `main` (including merges). Document which changes trigger one or both outputs; ensure shared app changes publish both from the same commit and that each output reports success independently. Add a manual rollback entry point that takes a retained digest, not a mutable tag.
- At the production URL, verify anonymous and unassigned access is denied and an assigned user gets the real app and expected API response. Run a signed-in KVS search, watch for intermediate progress, cancel a second search, and retry once after scale-to-zero. Verify a dummy note survives reload in the same browser profile and stays absent in a new one. Use the [test plan](test-plan.md#container-and-azure-pilot) as the checklist.
- Validate the Windows ZIP by downloading the GitHub Release from that commit, unpacking it, and starting it on Windows without installing Node. If users have pilot edits they want to bring over, use the existing CSV export/import for each relevant list; sign-in does not migrate browser data.
- **Done when:** a merged app change yields a running authenticated Azure revision and a downloadable, tested Windows ZIP for the same commit; release and rollback evidence is recorded. Then invite the other production users.

## AZP-07 — Hand over operations

- Update the README and runbook with the Windows download link, production access request path, how to find release/revision logs, rollback steps, and who handles access, budgets, or failed deployments. Explain that notes do not sync across devices and CSV is the local backup.
- After the first week, review spend, failed revisions, KVS errors and search duration, and cold starts. Adjust resources or logging only if the measurements justify it. File follow-ups separately for any KVS timeout/concurrency issues or requested cross-device sync.
- **Done when:** someone who did not set up Azure can locate both release outputs, diagnose a failed deploy, and follow the rollback runbook using the documented permissions.

## Session log

| Date | Item | Result / evidence | Next action |
| --- | --- | --- | --- |
| 2026-12-01 | AZP-00 | Owner confirmed working pilot and budget alert. Azure showed `--002` ready and ingress plus all three probes on `3000`. | AZP-01: run the container PR check on GitHub. AZP-02 can proceed in parallel. |
| 2026-12-01 | AZP-01 | Foundation prepared on `spike/azure-deployment`. Locally: 234 tests passed, the production server smoke passed, and the Windows packager produced its ZIP. Workflow YAML parsed and the container trigger covers every existing Windows release path. | The actual Docker/GitHub run and Windows launcher check are still open. |
| 2026-12-01 | Manual pilot update | Responsive layout from `0824613` built in ACR run `dn3`. Revision `doctorfinder-pilot--responsive-0824613` became healthy and served 100% of traffic. Anonymous requests to both the page and API returned HTTP 401. Previous revision `doctorfinder-pilot--002` remained healthy at 0% traffic. Local verification: 236 tests, production smoke, and Chromium checks at phone and desktop widths. | Check signed-in live search on an iPhone. The manual update does not complete the automated deployment or rollback rehearsal in AZP-05. |
| 2026-12-02 | AZP-04 / AZP-05 | The [manual-only pilot workflow](../.github/workflows/deploy-azure-pilot.yml) and docs are implemented on local branch `feat/manual-azure-pilot-deploy`. `actionlint`, mocked build/digest, readiness and anonymous access checks, `npm test` (237 tests), `npm run build`, production server smoke and `git diff --check` passed. No live workflow run yet. | Resume using the checklist below. |

### Resume the manual pilot rollout

1. Review and land the manual deployment workflow on `main`.
2. The operator reported setting up the `azure-pilot` GitHub environment, its six variables, and Azure OIDC federation and scoped roles. Verify that configuration in the first workflow run; refer to [the runbook](azure-pilot.md#4-deploy-an-update-from-github-actions) for setup details.
3. Confirm the container smoke check passed for the `main` commit, then manually dispatch **Actions → Deploy Azure pilot → Run workflow** on `main`. Record the run link, new digest/revision, previous image and readiness outcome here. Verify Entra access and signed-in live search using AZ-T2; rehearse rollback to the retained previous image and record the result.
4. Keep AZP-04 and AZP-05 open until their acceptance criteria pass. The independent container smoke check does not exercise the exact ACR-produced image; closing that gap and enabling production deploy-on-merge are later work.

For new entries record the date, item, result and PR/run link (if available), and next action or blocker. Do not copy secrets, auth callback query strings, or real notes into this log.
