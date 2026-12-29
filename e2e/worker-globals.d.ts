/** What the tests use inside the service worker. TypeScript can't load its types beside the DOM. */
declare class PushEvent extends Event {
  constructor(type: 'push', init: { data: string });
}
