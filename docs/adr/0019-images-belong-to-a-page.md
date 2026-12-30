# 19. Images belong to a page

**Status:** accepted, 2026-12-30. It fills in what the plan left open about image files.

## Context

The plan gave each image an id of its own and one row in the database. But a block with an image can be copied into another note, and a whole note can be copied. Who may see the file then? If two notes shared one file, its access would depend on every note that uses it, and deleting one note could take the picture out of another.

## Decision

- An image is known by its page and its id together. The role on that page decides who can see it.
- An image pasted into another note keeps its id and is uploaded again for that note, from the copy on the device.
- The server draws each image anew and does not keep the uploaded file. It remembers the file's hash, so that sending it twice is safe and a different file under the same id is refused.
- After the upload, the device replaces its own file with the server's version.
- An image is unused from the moment it is stored until the worker finds a block that uses it. So a file whose block never arrived is cleaned up like any other, 30 days later.
- The server speaks the S3 API through `aws4fetch`, which only signs requests. Folio needs three of them: put, get and delete.

## Alternatives

- **One file shared by all notes that use it.** It saves space, but access and deletion would depend on a list of notes that has to be right at every moment.
- **Direct uploads to the object store with signed addresses.** The server would do less work, but the original with its location data would be stored first.
- **The AWS SDK.** It is much larger, and nothing else in it is needed.

## Consequences

- The same picture in five notes is stored five times.
- An image can be pasted into another note only when its file can be had. Otherwise the app says so, and the empty block can be deleted.
- Pages with images need page schema version 6. Older versions of the app ask for an update.
