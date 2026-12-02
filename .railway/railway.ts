// Railway settings for the backend service. Replaces railway.toml, which
// Railway stops reading on 2026-12-01 (.claude/CHANGE_REQUEST_019.md).
//
// Railway does NOT read this file during deploys. `railway config apply`
// writes these settings onto the service, where they persist. A change made
// in the dashboard is therefore drift from this file; detect it with
// `railway config plan --detailed-exit-code`: 0 = matches (the only pass),
// 2 = drift, anything else = the check didn't run (DEPLOYMENT.md).
import { defineRailway, github, project, service, volume } from "railway/iac";

// This repository manages only its own resources in the environment (the
// postgres service and its volume are not declared, so not touched).
export const partial = "backend";

export default defineRailway(() => {
  // The EXISTING 5 GB volume: Vault and Composer files, and the app's
  // database backups (CR-014). Size and region are the live values; change
  // neither here. What removing lines would do (CR-019 §4.2b):
  //  - Drop only the `volumeMounts` line: DETACH. The plan shows a service
  //    update (mountPath -> null); the volume and its data stay in the
  //    project, unmounted. The app then writes to the container's
  //    throwaway disk, so new uploads and backups vanish on the next restart.
  //  - Drop this `volume(...)` declaration too: this partial owns the volume,
  //    so expect a DELETE. Railway docs: deleted volumes are permanently gone
  //    after 48 h (restore link by email), and wiping a volume deletes all
  //    its Railway backups. Never apply a plan that shows either.
  const data = volume("backend-volume", { region: "sfo", sizeMB: 5000 });

  const backend = service("backend", {
    source: github("PerAspera-dotcom/Tenderizer", { branch: "master", checkSuites: false }),
    // Explicit on purpose: before CR-019 the service's stored builder was
    // RAILPACK (Python 3.13, no requirements.lock, no pg_dump, no migrations).
    // Applied 2026-11-29, the environment config now holds DOCKERFILE.
    // No `start`: the Dockerfile CMD migrates, then serves.
    build: { buildEnvironment: "V3", builder: "DOCKERFILE", dockerfilePath: "Dockerfile" },
    // Railway switches traffic only once this answers 200. The endpoint
    // doesn't touch the database, so it measures "imported and serving" —
    // what failed on 2026-11-23 (docs/INCIDENT_2026-11-23_BACKEND_DEPLOY.md).
    healthcheck: "/api/health-check",
    healthcheckTimeout: 300,
    preDeploy: "alembic upgrade head",
    // NO restart policy here, on purpose. The live policy is ON_FAILURE with
    // 10 retries, which is Railway's default, and Railway doesn't store a
    // value equal to its default: declared, it never converges and the plan
    // reports drift (exit 2) forever (applied 2026-11-29, CR-019 §4.2a).
    // Insurance against Railway changing that default: the post-deploy
    // read-back checks the deployment record shows ON_FAILURE/10.
    replicas: { sfo: 1 },
    volumeMounts: { "/app/data": data },
  });

  return project("tenderizer", {
    variables: { managed: false },
    resources: [backend, data],
  });
});
