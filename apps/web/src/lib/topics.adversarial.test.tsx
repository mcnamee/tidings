import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiGet } from '../api';
import { TOPICS_KEY, useTopics } from './topics';

// QA round 3, TID-078 AC8: "Chips and the setting use GET /api/topics names, cached 24 h." The engineer's
// tests check the row with and without names; nothing fixed the 24 hours, so this does.

vi.mock('../api', () => ({
  apiGet: vi.fn(async () => ({ items: [{ id: 'ai', name: 'AI' }], version: 1 })),
}));

const HOUR = 60 * 60 * 1000;
let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

beforeEach(() => {
  vi.mocked(apiGet).mockClear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-28T10:00:00Z'));
  client = new QueryClient();
});
afterEach(() => {
  vi.useRealTimers();
  client.clear();
});

describe('TID-078 AC8: the topic names are cached for 24 hours', () => {
  it('AC8: a second screen within 24 hours reads the cache and asks the server nothing; after 24 hours it asks again, keeping the old names meanwhile', async () => {
    const first = renderHook(() => useTopics(), { wrapper });
    await waitFor(() => expect(first.result.current.data).toEqual([{ id: 'ai', name: 'AI' }]));
    expect(apiGet).toHaveBeenCalledTimes(1);
    first.unmount();

    vi.setSystemTime(Date.now() + 23 * HOUR + 59 * 60 * 1000);
    const second = renderHook(() => useTopics(), { wrapper });
    expect(second.result.current.data).toEqual([{ id: 'ai', name: 'AI' }]);
    expect(second.result.current.isFetching).toBe(false);
    expect(apiGet).toHaveBeenCalledTimes(1);
    second.unmount();

    vi.setSystemTime(Date.now() + 2 * 60 * 1000); // 24 hours and 1 minute after the first load
    const third = renderHook(() => useTopics(), { wrapper });
    // Names show at once from the cache while it refreshes quietly.
    expect(third.result.current.data).toEqual([{ id: 'ai', name: 'AI' }]);
    await waitFor(() => expect(apiGet).toHaveBeenCalledTimes(2));
  });

  it('AC8: the cached names are kept in memory for more than 24 hours, so an offline person still gets the row', async () => {
    const hook = renderHook(() => useTopics(), { wrapper });
    await waitFor(() => expect(hook.result.current.isSuccess).toBe(true));
    const q = client.getQueryCache().find({ queryKey: TOPICS_KEY });
    expect(q?.observers[0]?.options.staleTime).toBe(24 * HOUR);
    expect(q?.options.gcTime).toBeGreaterThan(24 * HOUR);
    hook.unmount();
  });
});
