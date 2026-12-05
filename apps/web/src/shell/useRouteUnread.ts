import { matchPath } from 'react-router';
import type { RouteMeta } from '../routes/table';
import { useCounts } from '../lib/queries';

/**
 * The unread count of the list a list route shows (All articles, a folder, a feed), for the header's
 * second line (TID-085). It reads the counts the shell already keeps warm: no extra request. Null
 * when there is nothing to say (another screen, counts not loaded, or nothing unread).
 */
export function useRouteUnread(route: RouteMeta, pathname: string): number | null {
  const counts = useCounts().data;
  if (route.kind !== 'list' || !counts) return null;
  const folderId = matchPath('/folders/:id', pathname)?.params.id;
  const feedId = matchPath('/feeds/:id', pathname)?.params.id;
  const n = folderId
    ? counts.folders[folderId]
    : feedId
      ? counts.subscriptions[feedId]
      : pathname === '/all'
        ? counts.total
        : undefined;
  return n && n > 0 ? n : null;
}
