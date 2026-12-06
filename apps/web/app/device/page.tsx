import { headers } from "next/headers";
import { auth } from "@curio/core/auth/index";
import { DeviceForm } from "./DeviceForm";

/**
 * The device-flow approval page.
 *
 * `curio login` shows a short code and points here. The reader signs in if they
 * are not already, types (or lands with) the code, and approves. The CLI polls
 * and picks up a session token. See `packages/cli`.
 */
export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

export default async function DevicePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const userCode = typeof params.user_code === "string" ? params.user_code : "";
  const session = await auth.api.getSession({ headers: await headers() });

  return (
    <main className="grid min-h-dvh place-items-center bg-background px-6 py-16">
      <DeviceForm userCode={userCode} email={session?.user.email ?? null} />
    </main>
  );
}
