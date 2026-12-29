import type { CommandResult, ListedPage, PageCommand } from '@folio/protocol';

/** The part of the server that answers over HTTP. A failure means "try again later". */
export interface ServerApi {
  listPages: () => Promise<ListedPage[]>;
  sendCommand: (command: PageCommand) => Promise<CommandResult>;
}

/** The server no longer accepts this session. Trying again doesn't help. */
export class SignedOut extends Error {
  override name = 'SignedOut';
}
