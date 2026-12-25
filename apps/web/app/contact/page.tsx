import type { Metadata } from "next";
import { auth } from "@asafarim/auth";
import { prisma } from "@asafarim/db";
import { Card, Kicker, PageHeader } from "@asafarim/ui";
import { person } from "../../content/profile";
import { site } from "../../content/site";
import { ContactForm } from "./ContactForm";
import { ContactWorkspace } from "./ContactWorkspace";
import type { InboxMessage } from "./types";
import { pageMetadata } from "../../lib/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "Contact",
  description:
    "Contact Ali Safari about roles in research, IT and software engineering, research collaboration, or a software project.",
  path: "/contact",
});

// Signed-in users get a live inbox, so the page must never be statically cached.
export const dynamic = "force-dynamic";

function DirectContact() {
  return (
    <div>
      <Card title="Direct contact">
        <p>
          <a href={`mailto:${site.contact.email}`}>{site.contact.email}</a>
        </p>
        <p>{site.contact.location}</p>
        <p>{site.contact.availability}</p>
        <p>
          <a href={person.links.linkedin} target="_blank" rel="noreferrer">LinkedIn</a>
        </p>
        <span className="u-mono">{site.contact.responseTime.toLowerCase()}</span>
      </Card>
      <div style={{ marginTop: "var(--space-5)" }}>
        <Kicker>What to write about</Kicker>
        <ul style={{ margin: 0, paddingLeft: "1.2rem", lineHeight: 2 }}>
          {site.contact.topics.map((type) => (
            <li key={type}>{type}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export default async function ContactPage() {
  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    // Anonymous visitors — the plain email form is enough.
    return (
      <>
        <PageHeader
          title="Get in touch"
          description="Have a vacancy, a research question or a project? Describe it briefly and I'll reply within 24–48 hours. Sign in to attach files and keep a copy of your message."
        />
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(19rem, 1fr))",
            gap: "var(--space-5)",
            alignItems: "start",
          }}
        >
          <Card variant="studio" title="Send a message">
            <ContactForm />
          </Card>
          <DirectContact />
        </div>
      </>
    );
  }

  const rows = await prisma.contactMessage.findMany({
    where: { userId },
    include: { attachments: { orderBy: { createdAt: "asc" } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  const messages: InboxMessage[] = rows.map((m) => ({
    id: m.id,
    subject: m.subject,
    bodyHtml: m.bodyHtml,
    bodyText: m.bodyText,
    status: m.status,
    emailSent: m.emailSent,
    createdAt: m.createdAt.toISOString(),
    attachments: m.attachments.map((a) => ({
      id: a.id,
      fileName: a.fileName,
      contentType: a.contentType,
      sizeBytes: a.sizeBytes,
    })),
  }));

  return (
    <>
      <PageHeader
        kicker="Your inbox"
        kickerIndex="04"
        title="Messages & contact"
        description="Compose a message with rich HTML and attachments, keep a tracked copy here, and download your files any time."
      />
      <div style={{ display: "grid", gap: "var(--space-5)" }}>
        <Card variant="studio" title="Contact inbox">
          <ContactWorkspace
            initialMessages={messages}
            userName={session.user.name?.trim() || session.user.email || "you"}
            userEmail={session.user.email ?? ""}
          />
        </Card>
        <DirectContact />
      </div>
    </>
  );
}
