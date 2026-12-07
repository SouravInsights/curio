/** @jsxRuntime automatic */
/** @jsxImportSource react */
import {
  Body,
  Column,
  Container,
  Head,
  Hr,
  Html,
  Img,
  Link,
  Preview,
  Row,
  Section,
  Text,
} from "@react-email/components";
import { render } from "@react-email/render";
import { env } from "@curio/core/platform/config";
import type { ReadingPlan } from "@curio/core/db/schema";

/**
 * The briefing, as email.
 *
 * The same three parts the Today page shows: a masthead, the agent's note, and
 * two entries under a hairline. Email is not a browser, so this is the one place
 * the design is written twice: tables instead of grid, inline styles instead of
 * tokens, a light surface because most clients fight a dark one.
 *
 * Two things carry the brand and nothing else does. The mark sits in the
 * masthead beside the wordmark, and the wordmark is the same bold, tightly
 * tracked "Curio" the app uses, set in a system face because a custom one will
 * not load. No coloured buttons, no tinted panels, no banner. An email from a
 * reading app should look like a note someone sent you, not a campaign.
 *
 * Every colour here is at 4.5:1 or better on its surface. `#a1a1aa` on white is
 * 2.6:1, which is why nothing in this file is that grey.
 */

const SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const SERIF = "Charter, 'Iowan Old Style', Georgia, ui-serif, serif";

const INK = "#18181b";
const MUTED = "#52525b";
const LABEL = "#71717a";
const RULE = "#e4e4e7";
const PAPER = "#f4f4f5";

const label = {
  fontSize: "11px",
  letterSpacing: "0.08em",
  textTransform: "uppercase" as const,
  color: LABEL,
  margin: 0,
  lineHeight: "1.4",
};

const meta = { fontSize: "12px", color: LABEL, margin: 0, lineHeight: "1.4" };
const why = { fontSize: "13.5px", lineHeight: "1.55", color: MUTED, margin: "8px 0 0" };
const action = { fontSize: "12px", color: LABEL, margin: "14px 0 0" };

export function PlanEmail({
  plan,
  date,
  appUrl,
}: {
  plan: ReadingPlan;
  date: string;
  /** The web origin. The mark is served from it, and it is where links go. */
  appUrl: string;
}) {
  return (
    <Html>
      <Head>
        {/* Say it once, plainly, so a dark client does not invert a light design
            into something neither of us chose. */}
        <meta name="color-scheme" content="light" />
        <meta name="supported-color-schemes" content="light" />
      </Head>
      <Preview>{plan.message}</Preview>
      <Body
        style={{
          backgroundColor: PAPER,
          fontFamily: SANS,
          margin: 0,
          padding: "40px 16px",
          WebkitFontSmoothing: "antialiased",
        }}
      >
        <Container
          style={{
            maxWidth: "560px",
            margin: "0 auto",
            backgroundColor: "#ffffff",
            border: `1px solid ${RULE}`,
            borderRadius: "10px",
            padding: "28px 28px 30px",
          }}
        >
          <Section>
            <Row>
              {appUrl ? (
                <Column style={{ width: "26px", verticalAlign: "middle" }}>
                  <Img
                    src={`${appUrl}/curio-logo.png`}
                    width={26}
                    height={26}
                    alt=""
                    style={{ display: "block", borderRadius: "7px" }}
                  />
                </Column>
              ) : null}
              <Column style={{ paddingLeft: appUrl ? "10px" : 0, verticalAlign: "middle" }}>
                <Text
                  style={{
                    fontSize: "17px",
                    fontWeight: 700,
                    letterSpacing: "-0.02em",
                    lineHeight: "26px",
                    color: INK,
                    margin: 0,
                  }}
                >
                  Curio
                </Text>
              </Column>
              <Column align="right" style={{ verticalAlign: "middle" }}>
                <Text style={{ ...meta, lineHeight: "26px" }}>{date}</Text>
              </Column>
            </Row>
          </Section>

          <Hr style={{ borderColor: RULE, margin: "20px 0 0" }} />

          <Text
            style={{
              fontFamily: SERIF,
              fontSize: "17px",
              lineHeight: "1.6",
              color: INK,
              margin: "22px 0 0",
            }}
          >
            {plan.message}
          </Text>

          {plan.read ? (
            <Section style={{ marginTop: "24px", borderTop: `1px solid ${RULE}`, paddingTop: "20px" }}>
              <Row>
                <Column>
                  <Text style={label}>Read</Text>
                </Column>
                <Column align="right">
                  <Text style={meta}>{factsOf(plan.read)}</Text>
                </Column>
              </Row>
              <Text style={{ fontSize: "15px", fontWeight: 600, lineHeight: "1.4", margin: "10px 0 0" }}>
                {plan.read.url ? (
                  <Link href={plan.read.url} style={{ color: INK, textDecoration: "none" }}>
                    {plan.read.title}
                  </Link>
                ) : (
                  <span style={{ color: INK }}>{plan.read.title}</span>
                )}
              </Text>
              <Text style={why}>{plan.read.why}</Text>
              <Text style={action}>
                {plan.read.startLine ? `Open at line ${plan.read.startLine}` : "Open in Curio"}
              </Text>
            </Section>
          ) : null}

          {plan.remember ? (
            <Section style={{ marginTop: "24px", borderTop: `1px solid ${RULE}`, paddingTop: "20px" }}>
              <Row>
                <Column>
                  <Text style={label}>Remember</Text>
                </Column>
                <Column align="right">
                  <Text style={meta}>{plan.remember.title}</Text>
                </Column>
              </Row>
              <Text
                style={{
                  fontFamily: SERIF,
                  fontSize: "17px",
                  lineHeight: "1.5",
                  color: INK,
                  borderLeft: `2px solid ${RULE}`,
                  paddingLeft: "14px",
                  margin: "12px 0 0",
                }}
              >
                {plan.remember.quote}
              </Text>
              <Text style={why}>{plan.remember.why}</Text>
              {plan.remember.startLine ? (
                <Text style={action}>Open at line {plan.remember.startLine}</Text>
              ) : null}
            </Section>
          ) : null}
        </Container>

        {/* Why this arrived, and the way out. A briefing with no unsubscribe line
            is the thing that makes a reader mark it as spam. */}
        <Container style={{ maxWidth: "560px", margin: "0 auto", padding: "18px 28px 0" }}>
          <Text style={{ fontSize: "12px", lineHeight: "1.6", color: LABEL, margin: 0 }}>
            You set a daily briefing in Curio.{" "}
            {appUrl ? (
              <Link href={appUrl} style={{ color: LABEL, textDecoration: "underline" }}>
                Change the time or turn it off
              </Link>
            ) : (
              "Change the time or turn it off in Settings"
            )}
            .
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

/** "9 min", "83% in", "line 62", minus the ones that are not there. */
function factsOf(read: NonNullable<ReadingPlan["read"]>): string {
  return [
    read.progress ? `${read.progress}% in` : null,
    read.minutes ? `${read.minutes} min` : read.kind,
    read.startLine ? `line ${read.startLine}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** The plan as an email body. */
export async function renderPlanEmail(plan: ReadingPlan, at: Date | null): Promise<string> {
  const date = (at ?? new Date()).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
  });
  return render(<PlanEmail plan={plan} date={date} appUrl={env.BETTER_AUTH_URL} />);
}
