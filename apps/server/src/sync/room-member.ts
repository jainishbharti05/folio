import type { ServerMessage } from '@folio/protocol';

/** One connection with the page open. */
export interface RoomMember {
  readonly schemaVersion: number;
  send: (message: ServerMessage) => void;
  /** Storing an edit failed. The device still has it and sends it again when it reconnects. */
  reconnect: () => void;
  /** The page now has content this member's app doesn't know. It has left the room. */
  leftBehind: (pageId: string) => void;
}
