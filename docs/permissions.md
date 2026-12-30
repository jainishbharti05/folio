# Permissions

## Workspaces, notes and roles

- **My notes** is your personal workspace. It has one member, you.
- **A team workspace** has members. Every member can open every note in it. Notes you want to keep private belong in My notes.
- **A single note** can also be shared with someone, from My notes or from a team. They see that note only, under Shared with me. Its subnotes are not included.

You have one role per note: the stronger of your workspace role and your role on that note. One database function, `effective_role`, answers this. So a team viewer can be made editor of one note. Taking rights away for a single note inside a team is not possible, and the dialog says so.

| Action | Viewer | Editor | Owner |
| --- | --- | --- | --- |
| Read, see who is here, show own cursor | yes | yes | yes |
| Change text, tasks, drawings, images, cover | no | yes | yes |
| Be assigned a task | no | yes | yes |
| Create, move and delete notes in the workspace | no | team editors | team owners |
| Share a note, turn its public link on or off, change roles, remove people | no | no | yes |
| Publish, republish, unpublish | no | no | yes |
| Rename the team, invite members | no | no | team owners |
| Delete the team | no | no | team owners, after typing its name |

"Team editor" means the role in the workspace. Someone who is only an editor of one shared note cannot move or delete it.

**Moving a note** from My notes to a team, or back, needs a connection. You must be an owner of the workspace the note is in, which for My notes is always you, and be able to create notes in the destination. So a team editor can't take the team's notes away ([ADR 21](adr/0021-moving-a-note-between-workspaces.md)). The dialog lists who will gain and who will lose access. Subnotes move with it, and so do the people a note is shared with.


## Where each check happens

| Entry point | Check |
| --- | --- |
| WebSocket upgrade | Valid session, allowed `Origin` |
| `OPEN` | Any role on the page. No access and no such page give the same answer. |
| Every `UPDATE` | Role is editor or owner, from the role cached on the connection |
| Every `AWARENESS` | Any role. Name and user id are replaced by the server's. |
| HTTP routes | One guard for pages, `requirePageRole`, and one for teams, `requireTeamRole`. A test lists all routes and fails if one has neither a guard nor an explicit "public" mark. |
| Image download | Any role on the image's page |
| Notes with a public link, `/s/<token>` | The token. No session. Read only. |
| Page lists | Only workspaces and notes you can open. A guest never learns the names of other notes in the team. |
| Worker | Rechecks that a reminder's user can still see the page before sending |
| Client UI | Hides what you cannot do. This is a courtesy, not a check. |

**Role changes take effect at once.** The server works out the new role for each open page of that person, updates the cached roles and sends `ROLE`. With two servers the change also goes over Redis. As a backstop, cached roles are reread from Postgres every 30 s. So the worst case after a lost message is 30 s of old access.

**Viewers who send edits** get `REJECT(role)`. The brief says "drop the update". Dropping it silently would leave the viewer's device showing text nobody else has.

## Losing access with unsent edits

You edited offline. Meanwhile an owner made you a viewer, or removed you from the note or team. On reconnect:

1. The server refuses the update.
2. A refused edit cannot be taken out of a Yjs document. So the client sets its whole local copy aside and fetches a clean one if you are still a viewer.
3. The app shows: "Your access to *Launch notes* changed while you were offline. Your 3 edited blocks weren't added." The buttons are **Save as my own note** and **Discard**.
4. Saving makes a new note in My notes with new ids. Images are uploaded again from the device. Images that are not on the device are listed as missing.

If you were removed and had nothing unsent, the notes and their local copies are deleted the next time the app connects. A server cannot erase a device that stays offline, and the README will say so.

When someone leaves a team, their notes in it stay. Tasks assigned to them stay, under "No longer in the team" on the overview, so someone can reassign them. A reminder for such a task is not sent.

## Sharing with a person

An owner types a name or an address, picks a person, picks **Can view** or **Can edit**, and presses **Share** ([ADR 23](adr/0023-sharing-with-people.md)). It works the same for one note and for a team.

- **They have an account:** the note or team appears in their list at once.
- **They have none yet:** the address waits in `awaited_people`, and shows in the list as "Hasn't signed in to Folio yet". When someone signs in with that address, they get in and the row goes. An owner can change the role or remove it before.
- **Only a verified address counts**, both ways. Google and GitHub say if an address is verified.
- The role is viewer or editor. To make someone an owner, promote them once they are in.
- Adding someone again never lowers their role.
- Folio sends no emails. For someone without an account, the dialog shows the address of the note to send them. It leads to the sign-in screen, and back to the note after it.

### Suggestions

While you type, the server looks in two places:

1. **Folio.** First people in the teams you own and guests of your notes. Then, from two letters on, everyone else with a verified address ([ADR 24](adr/0024-suggest-everyone-with-an-account.md)). The text can be in the name or in the address before the @.
2. **Your Google contacts**, after you press **Connect Google contacts** and allow it. That covers saved contacts and people you only wrote emails to. Google has no way to search all Google accounts.

Folio asks for read access to both lists, looks up what you type, and stores nothing of the answers. Better Auth keeps the token, encrypted, and it never reaches the browser. If Google doesn't answer within 4 seconds, the suggestions from Folio still appear.

## The public link of a note

- Form: `/s/<token>`, with 16 random bytes. **Off by default.** Each note has at most one.
- Anyone who has it reads the note without an account. It shows the note as it is at that moment, on a page without scripts, in the look of a post.
- **It is for reading only.** Every edit in Folio has an author, and someone without an account has no name.
- Turning it off ends it at once. Turning it on again makes a new address, so the old one never comes back.
- The token is stored as it is, so that an owner can look at the address again. A leak of the database would show the notes themselves, so hiding the token would protect nothing.
- Search engines are told not to list it, linked sites don't learn the address, and the server's log leaves the token out.
- It covers this one note, not its subnotes. Teams have no public link.

## Invite links to a team

- Form: `/invite/<token>`. The token is 32 random bytes. The database stores only its SHA-256 hash, so a database leak does not leak working links.
- Role is viewer or editor. A leaked link can never give away ownership.
- Valid for 7 days, for any number of people, until revoked.
- The page shows who invited you, the name of the team, and the role, with a sign-in button and an **Accept** button. Opening the link does not join you on its own, so a link preview bot cannot use it.
- Accepting adds the signed-in account. **That access is permanent**: it does not end when the link expires or is revoked. An owner can remove the person.
- Accepting a second link never lowers a role.
- Attempts are limited to 20 a minute per IP address.

## Sign-in

Better Auth with Google and GitHub. If a person uses both, they are joined into one account only when both providers say the email is verified. Better Auth 1.7 requires that by default; I read this in its source.

If one of them doesn't, the sign-in is refused and the screen says why. Two different addresses are two accounts.

You need to create the two OAuth apps, both free, and put the ids and secrets in `.env`. The steps are in the [README](../README.md#sign-in-with-google-and-github). The tests can't reach Google or GitHub, so the server talks to stand-ins there (`apps/server/src/testing`). Tests and first runs use a **development sign-in** with fixed users. The server refuses to start if it is enabled together with `NODE_ENV=production`.
