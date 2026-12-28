import { matchPath } from 'react-router';

// Route table for spec 11.1 and the chrome contract in docs/ux/FLOWS.md 1.3.
export type RouteKind = 'auth' | 'list' | 'article' | 'search' | 'story' | 'top' | 'sub';

export interface RouteMeta {
  path: string;
  title: string;
  kind: RouteKind;
  /** Where the header Back button goes when there is no history to return to. */
  parent?: string;
}

export const ROUTES: RouteMeta[] = [
  { path: '/setup', title: 'Set up Tidings', kind: 'auth' },
  { path: '/login', title: 'Sign in', kind: 'auth' },
  { path: '/login/email', title: 'Sign in', kind: 'auth' },
  { path: '/recover', title: 'Use a recovery code', kind: 'auth' },
  { path: '/all', title: 'All articles', kind: 'list' },
  { path: '/folders/:folderId', title: 'Folder', kind: 'list' },
  { path: '/feeds/:subscriptionId', title: 'Feed', kind: 'list' },
  // TID-080: the search layer above a list, and an article opened from its results.
  { path: '/all/search', title: 'All articles', kind: 'search' },
  { path: '/folders/:folderId/search', title: 'Folder', kind: 'search' },
  { path: '/feeds/:subscriptionId/search', title: 'Feed', kind: 'search' },
  { path: '/all/search/a/:entryId', title: 'All articles', kind: 'article' },
  { path: '/folders/:folderId/search/a/:entryId', title: 'Folder', kind: 'article' },
  { path: '/feeds/:subscriptionId/search/a/:entryId', title: 'Feed', kind: 'article' },
  // TID-089: the developing-story screen above All articles or a folder, and an article opened from it.
  { path: '/all/d/:eventId', title: 'All articles', kind: 'story' },
  { path: '/folders/:folderId/d/:eventId', title: 'Folder', kind: 'story' },
  { path: '/all/d/:eventId/a/:entryId', title: 'All articles', kind: 'article' },
  { path: '/folders/:folderId/d/:eventId/a/:entryId', title: 'Folder', kind: 'article' },
  { path: '/all/a/:entryId', title: 'All articles', kind: 'article' },
  { path: '/folders/:folderId/a/:entryId', title: 'Folder', kind: 'article' },
  { path: '/feeds/:subscriptionId/a/:entryId', title: 'Feed', kind: 'article' },
  { path: '/manage', title: 'Manage feeds', kind: 'top' },
  { path: '/manage/add', title: 'Add a feed', kind: 'sub', parent: '/manage' },
  { path: '/manage/import', title: 'Import from OPML', kind: 'sub', parent: '/manage' },
  { path: '/settings', title: 'Settings', kind: 'top' },
  { path: '/settings/topics', title: 'Topics', kind: 'sub', parent: '/settings' },
  { path: '/settings/filters', title: 'Filters', kind: 'sub', parent: '/settings' },
];

export const NOT_FOUND: RouteMeta = { path: '*', title: 'Page not found', kind: 'top' };

export function findRoute(pathname: string): RouteMeta {
  for (const r of ROUTES) {
    if (!matchPath({ path: r.path, end: true }, pathname)) continue;
    // The parent of an article is its list (or the search layer it was opened from): the path without the
    // /a/:entryId tail. The parent of a search layer is the list: the path without /search.
    if (r.kind === 'article') return { ...r, parent: pathname.replace(/\/a\/[^/]+$/, '') };
    if (r.kind === 'search') return { ...r, parent: pathname.replace(/\/search$/, '') };
    if (r.kind === 'story') return { ...r, parent: pathname.replace(/\/d\/[^/]+$/, '') };
    return r;
  }
  return NOT_FOUND;
}
