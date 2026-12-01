"use client";

import { useEffect } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { toast } from "@curio/ui/components/toast";
import { useLocal } from "@/lib/local/provider";
import { MIGRATION_PROGRESS_TOAST, readMigrationState } from "@/lib/local/migrate";
import { MigrationCard } from "./MigrationCard";

/**
 * Drives the running-migration toast from the persisted record.
 *
 * A component that renders nothing: its only job is to keep the custom toast in
 * step with `meta`, for whichever identity is current, and to take it away when
 * the run ends. Sonner owns the stack, so this sits with every other toast
 * instead of a second fixed element fighting for the same spot.
 */
export function MigrationProgress() {
  const { db } = useLocal();
  const state =
    useLiveQuery(() => (db ? readMigrationState(db) : Promise.resolve(null)), [db?.name]) ?? null;

  useEffect(() => {
    if (state?.status === "running") {
      toast.custom(() => <MigrationCard done={state.done} total={state.total} />, {
        id: MIGRATION_PROGRESS_TOAST,
        icon: null,
        duration: Infinity,
      });
      return;
    }
    toast.dismiss(MIGRATION_PROGRESS_TOAST);
  }, [state]);

  return null;
}
