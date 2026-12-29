# Images and drawings

Both are new or larger than in the brief, because pages and posts can now contain them.

## Images

**Adding one, online or offline**

1. Paste, drop or pick a file. The app reads its size, makes an id, stores the file in IndexedDB and inserts the block. It shows at once.
2. The block in the document holds `imageId`, width, height, alt text and caption. The file itself never goes into the document.
3. When online, the app uploads the file to `PUT /api/pages/:page/images/:id`. Repeating an upload is safe.
4. The server checks role and size, decodes the file with `sharp`, and writes new WebP versions at 800 and 1600 px. It does not keep the original.
5. The device keeps its own file until the upload is confirmed, then takes the server's version. From then on, every device shows the same picture without location data.

Other devices fetch an image when someone looks at it, not before. An image that nobody opened on a device can't be seen there offline.

| Point | Decision |
| --- | --- |
| Types | JPEG, PNG, WebP. No SVG, because it can carry scripts. No GIF. |
| Limits | 10 MB a file, 40 megapixels |
| Privacy | Re-encoding removes camera and GPS data. This matters because images can be published. |
| iPhone photos | Safari normally converts HEIC to JPEG when you pick a photo. Not checked on a device yet. A HEIC file that arrives as it is gets a message that says which types work. |
| Someone else sees the page before the upload ends | A box of the right size: "Waiting for Asha's device to upload this image" |
| Private images | Served through the server with a role check, never by a public address |
| Copies | An image belongs to a page. Pasted into another note, it is uploaded again for that note, so each note's access rules hold for its own images ([ADR 19](adr/0019-images-belong-to-a-page.md)). |
| Size on the page | From 10 to 100% of the width, by dragging or with the arrow keys on the handle |
| Alt text | The block asks for it. The publish check lists images without it, and does not block publishing. |
| Unused images | Deleted 30 days after no block uses them, so undo and old offline edits still work |

The page status counts images. "Synced" means text and files. Without the `S3_` settings the server refuses uploads, and images stay on the device that added them.

## Drawings: my recommendation

**Build a small canvas of our own.** I leaned towards Excalidraw before your answer. Images and drawings inside pages and posts changed that.

| | Excalidraw 0.18.1 | tldraw 5.7.0 | Our own |
| --- | --- | --- | --- |
| License | MIT | Its own license. Production needs a key. The free one is granted case by case and shows a watermark. | n/a |
| Yjs | `y-excalidraw` targets 0.17.6, last release December 2024. We would write our own binding. | Own sync system | Native |
| Merging | Whole element | Record | Per property group: one person moves a shape while another recolours it, and both changes stay |
| Several drawings in one page | A full editor each time | A full editor each time | A light SVG each, tools only on the active one |
| Publishing | [Client side only](https://plus.excalidraw.com/docs/sdk/excalidraw/integration), so the server cannot render the drawing itself without a browser | Not checked, ruled out by the license | One function makes the SVG, in the browser and on the server |
| Look | Excalidraw's | tldraw's | Ours |
| Work | About 1 week | About 1 week | About 2 weeks |
| Features | Many | Many | Rectangle, arrow, freehand, text |

The cost is real: a week more, and a plainer tool. The gain is that merging, storage and publishing follow one design, which is what the project should show.

**Way back:** the check at the end of week 10 is "two people move shapes on one canvas". If that is not working by then, we embed Excalidraw, and post images of drawings are made in the browser.

## Drawing model

One flat map for all drawings of a page ([ADR 18](adr/0018-drawing-elements-in-a-flat-map.md)). An element has these fields, each replaced as a whole:

| Key | Value |
| --- | --- |
| `type` | `rect`, `arrow`, `path`, `text` |
| `box` | `{ x, y, w, h }`, so position and size never mix from two people |
| `points` | For arrows and freehand, as parts of the box, so moving and resizing change only the box |
| `style` | Colour (a token name, so it works in both themes) and size, which is the thickness of lines and the size of text |
| `text` | A text, or the label of a rectangle. The last writer wins if two people edit one label at once. |
| `z` | Fractional index for stacking |

- A stroke in progress is shown to others through presence. It is written to the document once, when the pen lifts, and simplified first. Otherwise a stroke would be hundreds of updates.
- Dragging works the same way: live through presence, one write at the end.
- If one person deletes a shape while another moves it, it is deleted. Undo brings it back.
- Rendering is SVG with React. With 2,048 elements, dragging one and moving the canvas both stay at 60 frames a second in Chromium without a window (cloud machine, 30 December 2026). A real screen has more to paint. The app warns at 2,000.

**Tools:** select, rectangle, arrow, freehand, text, erase, pan, zoom. Select one or several, move, resize, recolour, duplicate, bring to front, send to back, undo.

**Not included:** arrows attached to shapes, rotation, groups, images on the canvas, more shapes.

**Keyboard and screen readers:** Tab moves between elements in stacking order and then on to the tools. Arrow keys move the selected one, Enter edits its text. With a tool picked, Enter puts a new rectangle, arrow or text in the middle. Each drawing has a text description, also used as its alt text when published.

**Phones:** all tools work with a finger. One finger on an empty place moves the canvas, two fingers zoom. Selecting an area needs a mouse.
