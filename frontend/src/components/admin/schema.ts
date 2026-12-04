import { api } from "../../api/client";
import type { AdminSchema } from "../../api/types";

let cached: Promise<AdminSchema> | null = null;

/** The admin schema never changes during a session, so fetch it once. */
export function loadAdminSchema(): Promise<AdminSchema> {
  if (!cached) {
    cached = api.admin.schema().catch((e: unknown) => {
      cached = null;
      throw e;
    });
  }
  return cached;
}
