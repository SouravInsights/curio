import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What Curio stores, where it goes, and what it never does.",
};

/**
 * The privacy policy. Public, and linked from the connector directories, so it
 * is deliberately plain prose with no app state.
 */
export default function PrivacyPage() {
  return (
    <main className="mx-auto w-full max-w-[42rem] px-6 py-20">
      <h1 className="type-title">Privacy</h1>
      <p className="type-caption mt-3 text-muted-foreground">Last updated 4 December 2026.</p>

      <div className="mt-10 flex flex-col gap-6 leading-relaxed">
        <section>
          <h2 className="type-heading">What Curio stores</h2>
          <p className="mt-2 text-muted-foreground">
            Curio is local-first. Everything you read, highlight and note lives in your
            browser first, and works without an account. If you create an account, we store
            your email and name, the pieces you save, your highlights and notes, your
            reading state, and your conversations with the agent, so your library can follow
            you to another device.
          </p>
        </section>

        <section>
          <h2 className="type-heading">Where it goes</h2>
          <p className="mt-2 text-muted-foreground">
            Sync and the agent run on our servers. We use OpenRouter to call a language
            model, Neon to store your library, Vercel and Google Cloud to host the app, and
            Resend and AgentMail to send and receive the mail you ask Curio to handle. Web
            search, when you use it, goes through Firecrawl. Those providers process the
            data needed for the request and nothing else.
          </p>
        </section>

        <section>
          <h2 className="type-heading">Connectors</h2>
          <p className="mt-2 text-muted-foreground">
            When you connect Claude, ChatGPT or another agent, you choose which permissions
            to grant. The agent can then read or change your library within those
            permissions. You can revoke access at any time in the client that holds the
            connection, and the permissions are listed on the consent screen before you
            grant them.
          </p>
        </section>

        <section>
          <h2 className="type-heading">What we never do</h2>
          <p className="mt-2 text-muted-foreground">
            We do not sell your data, and we do not train models on it. You can delete your
            account, and everything in it, from Settings.
          </p>
        </section>

        <section>
          <h2 className="type-heading">Contact</h2>
          <p className="mt-2 text-muted-foreground">
            Questions: <a className="underline underline-offset-4" href="mailto:hello@heycurio.app">hello@heycurio.app</a>.
          </p>
        </section>
      </div>
    </main>
  );
}
