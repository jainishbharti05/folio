# 14. Better Auth with session cookies

Status: accepted 29 December 2026. Refines your decision.

## Context

You asked for a token checked at the WebSocket handshake.

## Decision

Better Auth 1.7 (MIT) with Google and GitHub, sessions in Postgres. The token is an `HttpOnly` cookie. The browser sends it with the upgrade request, and the server also checks `Origin`.

## Alternatives

- **JWT in the URL**: ends up in logs, and cannot be revoked early.
- **Token in the first message**: works, and opens a socket for strangers first.
- **Hosted sign-in service**: a cost and a dependency.

## Consequences

- App, API and socket must share one origin. The proxy does that.
- Opening the app offline does not need a valid session. Local pages open, and syncing waits for sign-in.
