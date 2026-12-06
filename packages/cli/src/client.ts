import { createCurioApi } from "@curio/api-client";
import { apiUrl, token } from "./config";

/**
 * The API client, preloaded with the stored token.
 *
 * The client is shared with the web app and the native apps, so the CLI speaks
 * the same routes with the same shapes. The token is read per call, so a
 * `curio login` mid-process is picked up.
 */
export function api() {
  return createCurioApi({
    baseUrl: apiUrl(),
    headers: (): Record<string, string> => {
      const value = token();
      return value ? { Authorization: `Bearer ${value}` } : {};
    },
  });
}
