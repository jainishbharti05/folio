# 24. The share dialog suggests everyone with an account

**Status:** accepted, 2026-12-30. Changes a part of [ADR 23](0023-sharing-with-people.md).

## Context

Folio suggested only people someone shared with before. For everyone else the whole address had to be typed. Jainish asked for suggestions from all available names and addresses, so that nobody has to remember an address.

## Decision

- The search covers everyone with an account and a verified address, by name or by the address before the @.
- People you share with already come first. Everyone else needs at least two letters, and an answer has at most eight people.
- Only signed-in people can search.

## Alternatives

- **Only people you know.** Private, and what Folio did before. It doesn't help with the first note you share with someone.
- **Hide a part of the address.** The name alone doesn't tell two people with one name apart, and the search by address would give the hidden part away letter by letter.

## Consequences

- Anyone with an account can find the names and addresses of the others. That fits a team or a group of friends on one server. It fits a public site less, where strangers sign up. Jainish decided on 30 December 2026 to keep it for the online demo. If Folio gets many users, suggesting only people from the same teams would be the next step.
