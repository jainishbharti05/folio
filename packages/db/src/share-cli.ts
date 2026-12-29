import { createDatabase, createPool } from './database';
import { setPageRole } from './page-members';

/** Until the Share dialog exists: `pnpm share <address of the page> [email]`. */
const [address = '', email = 'ben@example.com'] = process.argv.slice(2);
const pageId = /[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}/.exec(address)?.[0];
const databaseUrl = process.env['DATABASE_URL'];
if (!pageId || !databaseUrl) {
  console.error('Usage: pnpm share <address of the page> [email]. It needs the .env file.');
  process.exit(1);
}

const pool = createPool(databaseUrl, (error) => console.error(error));
const db = createDatabase(pool);
const page = await db
  .selectFrom('pages')
  .select('title')
  .where('id', '=', pageId)
  .executeTakeFirst();
const person = await db
  .selectFrom('user')
  .select(['id', 'name'])
  .where('email', '=', email)
  .executeTakeFirst();
if (page && person) {
  await setPageRole(db, pageId, person.id, 'editor');
  console.log(`${person.name} can now edit "${page.title || 'Untitled'}".`);
} else {
  console.error(page ? `${email} has not signed in yet.` : 'The server has no page like that.');
  process.exitCode = 1;
}
await pool.end();
