# Publishing

**Blog** in the sidebar lists your posts and those of your teams: drafts, published posts, and published posts with newer changes. There are two ways to a post:

- **New post** on the Blog page starts one there. It has the same editor as a note, works offline, and is listed only in the blog. In the database it is a page of kind `post`. It is a draft until you publish it.
- **Publish a note** makes a copy of a note you already have. The note stays among your notes.

A post is a copy of a page at one moment. Editing the page never changes the post. The reader sees the new text only after **Republish**.

## Publish

1. A note owner, or an owner of its team, opens the dialog from the note, from **Share** or from **Blog**. It shows the address, a preview and a check list: images still uploading, missing alt text, an empty title. The preview is the same page that readers will get, in a frame without scripts.
2. While edits or images of that note are only on the device, the dialog says "Waiting for your last edits to sync" and continues by itself. The server publishes its own copy, so it has to be complete.
3. The server builds the post:
   - reads the document from Postgres, and counts the edits in it
   - turns the body into HTML with a small renderer of its own ([ADR 22](adr/0022-own-post-renderer.md)). Only known block types and safe links get through.
   - draws the cover and turns each drawing into inline SVG
   - writes a row for the new revision, with the names of its files
   - copies the images used into the revision's folder
   - writes `index.html`, with its CSS inline
4. Only when all files are written does one transaction point the post at the revision. It checks again that the person owns the note and that nobody deleted it. A failure before that leaves the old post in place, and the worker deletes the files after an hour.

**Save as draft** gives the note its address and lists it under Drafts. Nothing is public yet.

Publishing needs a connection.

```
objects/
  images/<pageId>/<imageId>/small.webp, large.webp        the notes' own
  public/<publicId>/<revisionId>/index.html
  public/<publicId>/<revisionId>/<n>-small.webp, <n>-large.webp
```

Files are never overwritten. A new version gets a new folder. Nothing in the store can be reached without the server, which looks up first whether the revision may be read.

## Address

`/p/<slug>-<publicId>`, for example `/p/notes-on-sync-k3f9x2m7qa`.

- `publicId` is random and finds the post. The slug is only for people.
- Changing the slug keeps old links working. They redirect to the new address. No table of old slugs is needed.
- Two people can use the same slug.
- The author writes a post at `/blog/<pageId>` in the app and may send that address by mistake. For everyone who can't edit it, also without an account, it leads on to the published page. `GET /api/posts/<pageId>` answers with the path, and with 404 for a draft, so the page id gives nothing else away.

## Republish and unpublish

- **Republish** runs the same steps. The dialog says whether the page changed since the last time. The previous revision's folder is deleted after an hour. Until then, someone who has the old page open still gets its images. After that, images you removed from the page are not public any more.
- **Unpublish** clears the pointer. The address answers 410 at once, and so do its images with 404. The worker deletes the files within a minute. Publishing again brings back the same address.
- **Deleting the page or its team** unpublishes it in the same transaction. Undo brings the page back, but not the post.
- Someone may have saved or cached a copy. The unpublish dialog says so.

## The public page

- Plain HTML and CSS. No JavaScript, and `Content-Security-Policy` forbids scripts.
- `srcset` for images, with width and height so nothing jumps. The first image loads at once, the rest when near.
- Light and dark follow the reader's system.
- Tasks appear as a plain list with ticks. Assignees, due dates and reminders are **not** published.
- The author's display name and the publish date are shown. The email never is.
- Title, description and first image for link previews.
- Target: HTML and CSS under 100 KB. The two fonts add about 160 KB, load after the text shows, and are cached. Readable with styles off. A post of 5,000 words is 68 KB, or 17 KB compressed.

The server answers `/p/...` with `Cache-Control: public, max-age=60` and an `ETag` of the revision id. A shared cache could show an old version for up to a minute. Image files can be cached for a year because their address changes with each revision; after unpublishing, a CDN would also need a purge. This only matters once the site is online.

## Snapshot or live link

| | Snapshot (chosen) | Live link |
| --- | --- | --- |
| Drafts stay private | Yes | No, readers see every keystroke |
| Readers see the newest text | Only after republishing | Always |
| Load on the sync server | None | Every reader |
| Works if the database is slow | From cache | No |

The risk of a snapshot is forgetting to republish. The Blog list and the note show "Published, with newer changes" when the page has more edits than the revision had. The count survives compaction, because the snapshot remembers how many edits it was made of.
