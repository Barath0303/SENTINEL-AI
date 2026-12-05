# Where things run, and why

## What runs where

| Component | Runs on | Notes |
|---|---|---|
| shop-app (Blue/Green), shop-db, router | Docker, on the laptop | `docker-compose.yml` |
| Sentinel brain (`sentinel/brain.py`) | Plain Python process, on the laptop | Not containerized — it needs the Docker SDK to control the other containers, and keeping it outside Docker avoids mounting the Docker socket into a container, one of the more confusing parts of Docker for a first-time team |
| Public access to the laptop | Cloudflare Tunnel | Exposes the brain's API without port-forwarding or a cloud VM |
| React dashboard | Vercel | The only piece actually running on real cloud infrastructure |

## Why this shape

No VM was used anywhere in this stack — no credit card on hand to provision one, and the team's Docker/infra experience was limited enough that debugging a VM's networking live, under a 12-hour clock, was a worse risk than a tunnel. Cloudflare Tunnel + a static Vercel frontend gets a real public URL without either of those problems.

## Cost

**₹0.** Docker Desktop, Cloudflare Tunnel, and Vercel's free tier cover the entire deployment.

## The honest caveat

**The only component genuinely "in the cloud" is the static Vercel dashboard.** The Sentinel brain, the shop app, and the database all still run on a single laptop. The live demo depends on:

- that laptop staying awake for the whole judging window, and
- the Cloudflare Tunnel not being restarted after it's first stood up (a restart changes the public URL, which would need a fresh Vercel env var + redeploy to pick up).

This is a deliberate, documented trade-off, not an oversight — if a judge asks about reliability, this is the honest answer. A short demo video exists as a backup in case the laptop, tunnel, or venue WiFi fails during live judging.

## How this would change for real infrastructure

For anything beyond a demo, the brain would move off the laptop first — it's already a plain Python process with no special host dependencies beyond Docker control, so redeploying it to something like Render or a small managed VM is a redeploy, not a rewrite. The shop-app/shop-db containers would move to a real orchestrator (ECS, Cloud Run, or a managed Kubernetes) instead of `docker compose` on one machine, and the Docker-SDK container swaps the brain does directly would become calls to that orchestrator's API instead. The core loop (watch → diagnose → sandbox-test → approve → apply → verify) doesn't need to change — only who's running the containers underneath it.
