import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms",
  description: "The terms for using Curio.",
};

/** The terms of use. Public, and linked from the connector directories. */
export default function TermsPage() {
  return (
    <main className="mx-auto w-full max-w-[42rem] px-6 py-20">
      <h1 className="type-title">Terms</h1>
      <p className="type-caption mt-3 text-muted-foreground">Last updated 4 December 2026.</p>

      <div className="mt-10 flex flex-col gap-6 leading-relaxed">
        <section>
          <h2 className="type-heading">Using Curio</h2>
          <p className="mt-2 text-muted-foreground">
            Use Curio for reading you are allowed to keep. Do not use it to break the law,
            to attack the service, or to store content that harms other people.
          </p>
        </section>

        <section>
          <h2 className="type-heading">Your content</h2>
          <p className="mt-2 text-muted-foreground">
            What you save stays yours. You are responsible for having the right to save it,
            and for what you do with it.
          </p>
        </section>

        <section>
          <h2 className="type-heading">The service</h2>
          <p className="mt-2 text-muted-foreground">
            Curio is provided as is, without warranty. Features may change, and the service
            may be unavailable at times. Local-first means your reading keeps working even
            when our servers do not.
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
