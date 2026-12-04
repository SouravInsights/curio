import { headers } from "next/headers";
import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import { auth } from "@curio/core/auth/index";
import { ConsentForm } from "./ConsentForm";

/**
 * The consent screen.
 *
 * A web connector sends the browser here from `/oauth2/authorize`, with a signed
 * copy of the request. The signature is verified on the server before anything
 * is rendered, so the page only ever shows a request the provider issued. See
 * `docs/connectors.md`.
 */
export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

export default async function ConsentPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (Array.isArray(value)) value.forEach((item) => query.append(key, item));
    else if (typeof value === "string") query.append(key, value);
  }

  // Keep only the parameters the provider signed, so the page's own parameters
  // cannot break the signature.
  const signedNames = new Set(["sig", "ba_param", ...query.getAll("ba_param")]);
  const signedQuery = new URLSearchParams([...query].filter(([key]) => signedNames.has(key))).toString();

  const { secret } = await auth.$context;
  const valid = await verifyOAuthQueryParams(signedQuery, secret);
  if (!valid) {
    return (
      <main className="grid min-h-dvh place-items-center bg-background px-6 text-center">
        <p className="type-caption max-w-sm text-muted-foreground">
          This connection request is invalid or has expired. Start again from your agent.
        </p>
      </main>
    );
  }

  const requestHeaders = await headers();
  const clientId = query.get("client_id") ?? "";
  const [session, client] = await Promise.all([
    auth.api.getSession({ headers: requestHeaders }),
    clientId
      ? auth.api
          .getOAuthClientPublic({ query: { client_id: clientId }, headers: requestHeaders })
          .catch(() => null)
      : Promise.resolve(null),
  ]);

  return (
    <main className="grid min-h-dvh place-items-center bg-background px-6 py-16">
      <ConsentForm
        clientName={client?.client_name ?? clientId}
        scopes={(query.get("scope") ?? "").split(/\s+/).filter(Boolean)}
        oauthQuery={signedQuery}
        email={session?.user.email ?? null}
      />
    </main>
  );
}
