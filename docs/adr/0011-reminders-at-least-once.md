# 11. Reminders are sent at least once

Status: accepted 29 December 2026. Corrects your decision.

## Context

You asked for "sent once" and "one per device". One row cannot record several devices. And a worker can die between sending and recording it.

## Decision

One delivery row per device. Claim with a lease, send, then mark. A repeat has the same tag and replaces the first notification.

## Alternatives

- **Mark before sending**: never repeats, and loses reminders in a crash.
- **A queue such as BullMQ**: adds Redis as required, and has the same gap.
- **pg-boss**: good, and hides the part you want to show.

## Consequences

- In rare cases a reminder sounds twice.
