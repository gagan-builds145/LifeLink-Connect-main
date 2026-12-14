# ML service: container deployment

The Python service in `ml_service/` serves all six trained models. This page is
the deployment runbook: build, verify, host, wire to Convex, rotate the token.

> Status discipline: the image has **not** been built in this workspace (there is
> no Docker daemon available, and no provider credentials). Everything up to the
> provider login is implemented and tested; the hosting step is the remaining
> manual action. See "What is still blocked" at the end.

## 1. Why the base image is Python 3.12

`tensorflow-cpu==2.17.1` publishes no `cp313` wheel, and the checked-in LSTM,
ANN and Autoencoder artifacts deserialize only under `keras==3.5.0` (Keras 3.16
raises `Could not deserialize 'keras.initializers.OrthogonalInitializer'`). The
`Dockerfile` therefore uses `python:3.12-slim` and installs **both**
`requirements.txt` and `requirements-deep.txt`. Do not "upgrade" Keras without
retraining and re-verifying all three deep artifacts.

## 2. Build and verify

```bash
cd ml_service
./scripts/container_verify.sh          # builds, runs, probes, restarts
```

`container_verify.sh` fails fast on:

1. image build;
2. `/livez` readiness (the image health check uses the same endpoint);
3. `GET /health` without a token → **401**;
4. `GET /health` with a wrong token → **401**;
5. `python scripts/verify_runtime.py` inside the container: real deserialization
   plus one inference through each of the six routes, asserting finite outputs;
6. Docker health status;
7. restart and recovery, then `GET /ai/models` again.

The Dockerfile also runs `scripts/verify_runtime.py` **at build time** with
authentication disabled, so a broken image cannot be published and no token ever
enters a layer. Metadata-only readiness is never accepted.

Manual equivalent:

```bash
docker build -t lifelink-ml ml_service
docker run --rm -p 8000:8000 \
  -e ML_REQUIRE_AUTH=true \
  -e ML_SERVICE_TOKEN="<value from the Convex deployment>" \
  lifelink-ml
```

## 3. Hosting

Requirements: stable HTTPS hostname, always-on process with automatic restart,
env-var support, a health check, and **≥2 GB RAM** (TensorFlow 2.17 plus three
Keras models; a 512 MB instance cannot load them).

### Railway

1. New Project → Deploy from GitHub repo → `gagan-builds145/LifeLink-Connect-main`.
2. Settings → **Root Directory** = `ml_service` (this picks up `railway.json`:
   Dockerfile builder, `healthcheckPath: /livez`, `ON_FAILURE` restarts).
3. Variables: `ML_REQUIRE_AUTH=true`, `ML_SERVICE_TOKEN=<same value as Convex>`,
   `ML_RATE_LIMIT_PER_MINUTE=120`, `ML_REQUEST_TIMEOUT_SECONDS=20`,
   `TF_CPP_MIN_LOG_LEVEL=2`.
4. Settings → Networking → **Generate Domain**. That `https://…up.railway.app`
   hostname is the permanent URL.

### Render

`deploy/ml-service/render.yaml` is the blueprint (Docker runtime, root dir
`ml_service`, health check `/livez`, `standard` 2 GB plan). Render looks for
`render.yaml` at the repository root, so copy the file there to use Blueprints,
or create the service in the dashboard with the same settings.

Do **not** use a Cloudflare Quick Tunnel (`trycloudflare.com`): those hostnames
are temporary, unauthenticated at the edge and unsuitable for a production
credential.

## 4. Environment variables

| Variable | Value | Notes |
| --- | --- | --- |
| `ML_REQUIRE_AUTH` | `true` | The image already sets it; startup fails without a token. |
| `ML_SERVICE_TOKEN` | same as the Convex deployment | Never commit, never put in `VITE_*`. |
| `ML_RATE_LIMIT_PER_MINUTE` | `120` | Per client and path. |
| `ML_REQUEST_TIMEOUT_SECONDS` | `20` | Longer requests return 504. |
| `ML_CORS_ORIGINS` | unused | The browser never calls this service. |
| `TF_CPP_MIN_LOG_LEVEL` | `2` | Quiets TensorFlow startup noise. |

Model artifacts are baked into the image (`ml_service/artifacts`), so no bucket
or volume is required for inference.

## 5. Wire Convex to the host

The token in the Convex deployment is the single source of truth; read it from
the Convex dashboard (Settings → Environment Variables) and paste the same value
into the host's variables. Then:

```bash
npx convex env set ML_SERVICE_URL "https://<your-host>"
# unchanged, do not re-set: ML_SERVICE_TOKEN (already rotated)
npx convex env list | sed 's/=.*/=<redacted>/'
```

Verify from the backend (admin identity required for the action):

```bash
npx convex run ml:mlServiceStatus --identity '{"subject":"<adminUserId>"}'
npx convex run ml:aiModelCatalog  --identity '{"subject":"<adminUserId>"}'
```

Expected: `{ configured: true, reachable: true, status: "ok", auth_required: true }`
and seven catalog entries with six `ready: true` and `cnn_research` untrained.

Then in the app: Admin Console → ML → **Check service**, and run a forecast from
the supply page, an anomaly scan, and a donor ranking. Each real call writes an
`mlInferenceLog` row (`okCount` / `errorCount` / latent samples) that the admin
telemetry panel shows.

## 6. Rotating the service token

The previous token must be treated as compromised.

```bash
# 1. new value, never echoed
python3 -c 'import secrets; print(secrets.token_urlsafe(48))' > /tmp/ml-token.txt
# 2. host: set ML_SERVICE_TOKEN to the file contents and redeploy/restart
# 3. Convex: same value
npx convex env set ML_SERVICE_TOKEN "$(cat /tmp/ml-token.txt)"
# 4. prove the old value is dead: it must now return 401
curl -s -o /dev/null -w '%{http_code}\n' -H 'Authorization: Bearer <old value>' https://<host>/health
```

Restarting the host with the new token invalidates the old one immediately,
because the service compares the bearer header to its own environment value.
After rotation, any process still holding the old token receives
`401 {"detail":"Invalid ML service token."}`.

## 7. Failure behaviour

* `/livez` stays public and minimal (service + version only).
* Everything else requires the bearer token.
* Deep endpoints return **503** when an artifact or TensorFlow is missing; they
  never substitute another model.
* A timeout returns 504, an oversized body 413, an abusive client 429.
* When the service is unreachable, Convex records a failed inference and the app
  falls back to deterministic behaviour (distance ordering for donors, no
  forecast row, no anomaly alerts). Blood-request and ambulance flows never wait
  on the ML service.

## 8. What is still blocked

Building and hosting the image needs a Docker daemon and a Railway/Render
account. Neither exists in the agent workspace, so the provider sign-in and any
payment approval remain manual. Everything else — Dockerfile, build-time model
verification, deployment configuration, token rotation, Convex variables and the
backend call path — is in place.
