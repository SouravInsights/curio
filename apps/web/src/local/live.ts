"use client";

import { useLiveQuery } from "dexie-react-hooks";

/**
 * `useLiveQuery`, with a memory of its last answer per key.
 *
 * A destination pane unmounts when the reader leaves it and mounts again when
 * they come back. `useLiveQuery` begins every mount from its default, so a pane
 * whose data is still on disk paints a skeleton for a frame. That frame is the
 * flash on a tab switch. Keeping the last result per key means a remount paints
 * what it had already, and the live query corrects it when it resolves.
 *
 * The key must name one query precisely: same db, same filter, same scope.
 */
const remembered = new Map<string, unknown>();

export function useCachedLiveQuery<T>(
  key: string,
  querier: () => Promise<T>,
  deps: unknown[],
): T | undefined {
  return useLiveQuery(
    async () => {
      const result = await querier();
      remembered.set(key, result);
      return result;
    },
    deps,
    remembered.get(key) as T | undefined,
  );
}
