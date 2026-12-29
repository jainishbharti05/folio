# Publishing

**Blog** in the sidebar lists your posts and those of your teams: drafts you started to publish, published posts, and published posts with newer changes. A post is an ordinary note, written with the same tools.

A post is a copy of a page at one moment. Editing the page never changes the post. The reader sees the new text only after **Republish**.

## Publish

1. A note owner, or an owner of its team, opens the dialog from the note or from **Blog**. It shows the address, a preview and a check list: images still uploading, missing alt text, an empty title.
2. The client sends its state vector. If the server does not have everything the owner sees, or other edits are still on the device, the dialog says "Waiting for your last edits to sync" and continues by itself.
3. The server builds the post:
   - reads the document from Postgres
   - turns the body into HTML with Tiptap's static renderer. Only known block types and safe links get through.
   - draws the cover and turns each drawing into inline SVG
   - copies the images used into the new revision's folder
   - writes `index.html`, with its CSS inline
4. Only when all files are written does one transaction add the revision and point the post at it. A failure before that leaves the old post in place.

Publishing needs a connection.

```
objects/
  private/images/<imageId>/800.webp, 1600.webp
  public/<publicId>/<revisionId>/index.html
  public/<publicId>/<revisionId>/<n>-800.webp ...
```

Files are never overwritten. A new version gets a new folder.

## Address

`/p/<slug>-<publicId>`, for example `/p/notes-on-sync-k3f9x2m7qa`.

- `publicId` is random and finds the post. The slug is only for people.
- Changing the slug keeps old links working. They redirect to the new address. No table of old slugs is needed.
- Two people can use the same slug.

## Republish and unpublish

- **Republish** runs the same steps. The dialog says whether the page changed since the last time. The previous revision's folder is deleted after an hour, so images you removed from the page do not stay public.
- **Unpublish** clears the pointer. The address answers 410 at once and the files are deleted. Publishing again brings back the same address.
- **Deleting the page** unpublishes it first.
- Someone may have saved or cached a copy. The unpublish dialog says so.

## The public page

- Plain HTML and CSS. No JavaScript, and `Content-Security-Policy` forbids scripts.
- `srcset` for images, with width and height so nothing jumps. The first image loads at once, the rest when near.
- Light and dark follow the reader's system.
- Tasks appear as a plain list with ticks. Assignees, due dates and reminders are **not** published.
- The author's display name and the publish date are shown. The email never is.
- Title, description and first image for link previews.
- Target: HTML and CSS under 100 KB. The two fonts add about 160 KB, load after the text shows, and are cached. Readable with styles off.

The server answers `/p/...` with `Cache-Control: public, max-age=60` and an `ETag` of the revision id. A shared cache could show an old version for up to a minute. Image files can be cached for a year because their address changes with each revision; after unpublishing, a CDN would also need a purge. This only matters once the site is online.

## Snapshot or live link

| | Snapshot (chosen) | Live link |
| --- | --- | --- |
| Drafts stay private | Yes | No, readers see every keystroke |
| Readers see the newest text | Only after republishing | Always |
| Load on the sync server | None | Every reader |
| Works if the database is slow | From cache | No |

The risk of a snapshot is forgetting to republish. The Blog list and the note show "Published, with newer changes" when the two differ.
