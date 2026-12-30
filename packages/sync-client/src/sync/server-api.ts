import type { ImageFile, ImageKey } from '../image-rows';
import type { CommandResult, PageCommand, PageListing } from '@folio/protocol';

/** The part of the server that answers over HTTP. A failure means "try again later". */
export interface ServerApi {
  /** Every page this person can open, and the workspaces they are in. */
  readList: () => Promise<PageListing>;
  sendCommand: (command: PageCommand) => Promise<CommandResult>;
  /** `refused` is final: not an image, too large, or no right to change the page. */
  uploadImage: (key: ImageKey, file: ImageFile) => Promise<'stored' | 'refused'>;
  /** Null if the server doesn't have it, or not yet. */
  downloadImage: (key: ImageKey) => Promise<ImageFile | null>;
}

/** The server no longer accepts this session. Trying again doesn't help. */
export class SignedOut extends Error {
  override name = 'SignedOut';
}
