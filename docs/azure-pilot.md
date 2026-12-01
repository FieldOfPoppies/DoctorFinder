# Azure deployment pilot

The pilot runs a single Node/Express container on Azure. The GitHub Actions [container smoke check](../.github/workflows/container-smoke.yml) needs no Azure credentials and does not deploy anything. See the [production rollout plan](azure-production-plan.md) for follow-up work.

## 1. Verify the image

With Docker running, execute these commands in the repository root in two terminals:

```sh
docker build -t doctorfinder:azure-pilot .
docker run --rm -p 127.0.0.1:3100:3000 doctorfinder:azure-pilot
```

```sh
node scripts/smoke-production.mjs http://127.0.0.1:3100
```

The smoke check verifies the production page, its JavaScript, and the API's validation response. To check the same server directly without Docker, use `npm run build && PORT=3100 npm start` instead of the Docker commands (Bash).

## 2. Create an isolated Azure app

Prerequisites: permission to create resources and configure a registry pull identity in the subscription, and permission to register an Entra app and assign users to its enterprise application. Use a dedicated resource group, for example `rg-doctorfinder-pilot`, in an EU region such as Germany West Central if available. Create a Consumption Container Apps environment and a private image registry in that group, or use an existing authorized registry.

1. Build a pilot-only image tagged with the branch commit. With Azure Container Registry (ACR), use `az acr build --registry "$ACR_NAME" --image "doctorfinder:pilot-$(git rev-parse --short HEAD)" .` from a clean checkout of the commit. This builds in Azure without local Docker; it uses the current directory as build context. In a dedicated registry, grant the pilot app's managed identity pull access and leave the registry admin user disabled.
2. Use a single-revision Consumption app with 0.25 vCPU, 0.5 GiB, zero minimum and one maximum replica. Use the Azure-provided hostname, outbound HTTPS to KVS, and minimal log retention. The pilot already has a budget and alert; verify their scope when adding resources. Registry and logs can incur charges even if the app scales to zero.
3. Configure [Microsoft Entra authentication](https://learn.microsoft.com/en-us/azure/container-apps/authentication-azure-active-directory) with a single-tenant app registration and the pilot HTTPS callback `https://<pilot-host>/.auth/login/aad/callback`. In **Entra ID → Enterprise applications → your pilot app → Properties**, set **Assignment required?** to **Yes**. Assign one test account explicitly under **Users and groups**. A guest must first be invited to the tenant. Store the app client secret in Azure's app secrets, never in the repository.
4. Set Container Apps authentication to **Require authentication**, with the Microsoft sign-in redirect for anonymous requests. For a portal setup that requires external ingress to configure sign-in, start with Azure's Hello World image on port `80` and only deploy DoctorFinder after sign-in is configured. For DoctorFinder, use **HTTPS ingress target port `3000`** and explicitly set the **Startup, Readiness, and Liveness TCP probe ports to `3000`** in the new revision. Do not share the URL until anonymous and unassigned access tests pass.

**Pilot troubleshooting:** Updating ingress alone did not update probes inherited from Hello World. Azure reported `ActivationFailed` while the prior revision stayed ready. In **Revision management → Create new revision → Edit a container → Health probes**, update all three TCP ports, then check that the latest revision is also the latest ready revision. No image rebuild or auth change is needed for a probe-only fix. Inspect those settings and the failed revision details before changing sign-in; use the application URL or `/.auth/login/aad` to start sign-in, not the callback URL.

## 3. Verify on the pilot hostname

1. In a private browser session, visit `/` and `/api/doctors?plz=invalid`. Both should require sign-in; the API must not return DoctorFinder's validation JSON. Try again with an ordinary Entra account in the tenant that has not been assigned access. It must not get in.
2. Sign in with the assigned test account and confirm the dashboard loads. Visit `/api/doctors?plz=invalid` in that session and confirm DoctorFinder now returns its JSON `400` validation response.
3. Search for `01187` with `3 km`. Confirm progress appears before the final results, then run another search and cancel it while details are loading. Confirm it stops updating and the UI can search again. Run the search once from cold, and record whether it completes within the [standard ingress timeout](https://learn.microsoft.com/en-us/azure/container-apps/ingress-overview).
4. Write a dummy note, reload in the same browser profile, then open the app in a fresh browser profile. The original retains the note; the fresh browser profile and `localhost` do not see it. Sign-in does not isolate notes if people share a browser profile.

Keep the pilot for release rehearsals. If it is retired, remove the test assignments and registration, delete the dedicated resource group only if it has no resources still in use, and remove pilot images from any shared registry. Keep test notes synthetic; they may remain in browser storage after the Azure app is gone.
