/**
 * The newest page shape this code understands. Raise it with every new kind of block.
 * Opening a page from a newer version would delete the blocks this one does not know,
 * so check `canOpen` before giving a document to the editor (docs/adr/0007).
 */
export const SCHEMA_VERSION = 6;

export function canOpen(pageSchemaVersion: number): boolean {
  return pageSchemaVersion <= SCHEMA_VERSION;
}
