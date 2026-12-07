import Link from "next/link";
import { LinkSimple } from "@phosphor-icons/react/ssr";
import styles from "./BringReading.module.css";

type Source = {
  name: string;
  detail: string;
  logos: { src: string; name: string; darkSrc?: string; mono?: boolean }[];
};

const SOURCES: Source[] = [
  {
    name: "Browser bookmarks",
    detail: "Chrome, Safari, Firefox, and more",
    logos: [
      { src: "/logos/sources/chrome.svg", name: "Chrome" },
      { src: "/logos/sources/safari.svg", name: "Safari" },
      { src: "/logos/sources/firefox.svg", name: "Firefox" },
    ],
  },
  {
    name: "Readwise",
    detail: "Saved articles, books, and highlights",
    logos: [{ src: "/logos/sources/readwise.png", name: "Readwise" }],
  },
  {
    name: "Kindle clippings",
    detail: "Highlights from your Kindle",
    logos: [{ src: "/logos/sources/amazon.svg", name: "Amazon Kindle", mono: true }],
  },
  {
    name: "Notes and documents",
    detail: "Markdown and plain text",
    logos: [
      {
        src: "/logos/sources/markdown-light.svg",
        darkSrc: "/logos/sources/markdown-dark.svg",
        name: "Markdown",
      },
    ],
  },
  {
    name: "Any article",
    detail: "Save a link from the web",
    logos: [],
  },
];

function SourceLogo({
  src,
  darkSrc,
  mono = false,
}: {
  src: string;
  darkSrc?: string;
  mono?: boolean;
}) {
  const themeClass = darkSrc ? styles.sourceLogoLight : "";
  const monoClass = mono ? styles.sourceLogoMono : "";
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className={`${styles.sourceLogo} ${themeClass} ${monoClass}`}
        src={src}
        alt=""
        width={28}
        height={28}
        loading="lazy"
        decoding="async"
      />
      {darkSrc ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className={`${styles.sourceLogo} ${styles.sourceLogoDark}`}
          src={darkSrc}
          alt=""
          width={28}
          height={28}
          loading="lazy"
          decoding="async"
        />
      ) : null}
    </>
  );
}

/** The practical reason to switch, without pretending a new library is free. */
export function BringReading() {
  return (
    <section className={styles.bring} aria-labelledby="bring-title">
      <div className={styles.inner}>
        <div className={styles.heading}>
          <h2 id="bring-title">Your reading doesn&apos;t start over.</h2>
        </div>

        <p className={styles.lead}>
          Moving to Curio should not mean leaving your reading behind. Bring your bookmarks,
          Readwise exports, Kindle clippings, and notes into one library you can read and search.
        </p>

        <ul className={styles.sources} aria-label="Supported import sources">
          {SOURCES.map((source) => (
            <li key={source.name}>
              <span className={styles.sourceMarks} aria-hidden="true">
                {source.logos.map((logo) => (
                  <SourceLogo
                    key={logo.name}
                    src={logo.src}
                    darkSrc={logo.darkSrc}
                    mono={logo.mono}
                  />
                ))}
                {source.logos.length === 0 ? (
                  <LinkSimple className={styles.sourceLinkIcon} size={28} />
                ) : null}
              </span>
              <span className={styles.sourceCopy}>
                <span className={styles.sourceName}>{source.name}</span>
                <span className={styles.sourceDetail}>{source.detail}</span>
              </span>
            </li>
          ))}
        </ul>

        <div className={styles.outro}>
          <p>
            Need a copy later? Download your whole library, including the text, notes, and
            highlights, whenever you want.
          </p>
          <Link href="/docs/reference/cli">Read the import guide</Link>
        </div>
      </div>
    </section>
  );
}
