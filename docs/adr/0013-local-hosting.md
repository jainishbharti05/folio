# 13. Everything runs locally in Docker, no AWS

Status: accepted 29 December 2026. Follows your answer. Since 30 December 2026 there is also an online demo, see [ADR 26](0026-demo-on-vercel.md), and a setup for one server, see [ADR 27](0027-one-server-at-oracle.md).

## Context

You do not want any cost. AWS with a load balancer and Fargate starts at about 43 dollars a month.

## Decision

Docker Compose is the only target. Each outside service sits behind a small interface: object store (S3 API), message bus, push sender. No AWS-only service. The object store is SeaweedFS (Apache 2.0), used through the S3 API.

## Alternatives

- **MinIO**: the usual choice, but [its community version is no longer maintained](https://dev.to/rosgluk/minio-ce-in-2026-retired-upstream-source-only-and-what-to-use-1k02).
- **Files on disk**: simplest, and gives up the S3 design you chose.

## Consequences

- The AWS design is not proven by this project. The README must not suggest it is.
- SeaweedFS's S3 behavior is checked in the first week of phase 3. The interface makes a swap cheap.
- **Going online for free, to discuss after development:** (a) your Mac with a Cloudflare Tunnel, online only while the Mac is. (b) [Oracle's Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/resourceref.htm) machine, now 2 cores and 12 GB, which is enough for this, but Oracle may reclaim idle ones. (c) Separate free plans for app, database and files, where sleeping servers and connection limits suit WebSockets poorly. I lean towards (b). Free plans change, so I would check again then.
