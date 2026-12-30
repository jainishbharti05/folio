# 23. Notes are shared with people by address, and with everyone by one public link

**Status:** accepted, 2026-12-30. Replaces invite links to single notes. Links to teams stay.

## Context

Until now an owner made a link with a role, sent it, and the other person signed in and accepted. Jainish asked for something closer to what people know: search for a person with suggestions from Google, choose if they can read or write, and have one link that opens without signing in.

## Decision

- **People are added by email address.** With an account they get in at once. Without one the address waits, and the first sign-in with it lets them in. Only verified addresses count.
- **Suggestions come from Folio and from Google contacts.** The People API searches the saved contacts (`contacts.readonly`) and the people someone wrote emails to (`contacts.other.readonly`). The permission is asked for when someone presses the button, not at sign-in.
- **The server asks Google, not the browser.** So the token stays on the server, encrypted.
- **One public link per note, off by default, for reading.** It renders the current note on each request with the renderer of posts ([ADR 22](0022-own-post-renderer.md)).

## Alternatives

- **Search all Google accounts.** Google offers no such search. Contacts are the closest.
- **Ask for contacts at sign-in.** Everyone would see a request that most don't need yet, and may refuse to sign in.
- **A public link that allows editing.** Every edit has an author, for cursors, tasks and refused edits. It would also let anyone who finds the link destroy the note.
- **Publish instead of a public link.** A post is a copy that stays as it is, with an address made to be found. A link is for a note that goes on changing, and stays out of search engines.
- **Send an email to people without an account.** That needs a mail service. The dialog shows the address to send instead.

## Consequences

- An owner who types an address learns whether it has an account. Google's own sharing shows the same.
- The migration ends the invite links to single notes that were still open. Whoever had joined with one keeps the access.
- Google contacts need the People API and two more permissions in the Google project. Without them the search works with people from Folio and whole addresses.
- Google can't be reached from the tests, so they use a stand-in for its answers.
