"use client";

import { useId, type ReactNode } from "react";
import { useTranslation } from "@asafarim/shared-i18n";
import { Badge, Button, Card } from "@asafarim/ui";
import {
  PUBLICATION_TYPES,
  RESEARCH_KINDS,
  publicationSchema,
  type PublicationEntry,
  type ResearchEntry,
} from "../../lib/profile/contract";
import { normalizeLinkUrl } from "../../lib/profile/links";
import { normalizeDoi } from "../../lib/profile/research";
import { BookIcon, CompassIcon, TrashIcon } from "./icons";

/**
 * Publications and research activities on the profile form. No reordering:
 * a CV lists publications by type, newest first (lib/profile/research.ts).
 */

type Invalid = "date" | "doi" | "url";

function isInvalid(kind: Invalid, value: string | null): boolean {
  if (!value?.trim()) return false;
  if (kind === "date") return !publicationSchema.shape.publishedOn.safeParse(value).success;
  if (kind === "doi") return !publicationSchema.shape.doi.safeParse(normalizeDoi(value)).success;
  return !publicationSchema.shape.url.safeParse(normalizeLinkUrl(value)).success;
}

/** One labelled text field; `check` shows what is wrong beside the field. */
function TextField({
  label,
  value,
  onChange,
  maxLength,
  placeholder,
  check,
  wide = false,
}: {
  label: string;
  value: string | null;
  onChange: (value: string | null) => void;
  maxLength: number;
  placeholder?: string;
  check?: Invalid;
  wide?: boolean;
}) {
  const { t } = useTranslation();
  const errorId = useId();
  const invalid = check ? isInvalid(check, value) : false;
  return (
    // The error stays outside the label: inside, it would become part of
    // the field's accessible name.
    <div className={wide ? "rm-research__field rm-research__wide" : "rm-research__field"}>
      <label>
        {label}
        <input
          type="text"
          value={value ?? ""}
          maxLength={maxLength}
          placeholder={placeholder}
          inputMode={check === "url" ? "url" : undefined}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? errorId : undefined}
          onChange={(event) => onChange(event.target.value || null)}
          onBlur={(event) => {
            const typed = event.target.value;
            const next =
              check === "doi"
                ? normalizeDoi(typed)
                : check === "url"
                  ? normalizeLinkUrl(typed)
                  : check === "date"
                    ? typed.trim()
                    : typed;
            if (next !== typed) onChange(next || null);
          }}
        />
      </label>
      {invalid ? (
        <small id={errorId} className="rm-links__error">
          {t(`resumatch.wb.research.invalid.${check}`)}
        </small>
      ) : null}
    </div>
  );
}

function Section({
  id,
  title,
  intro,
  none,
  badge,
  count,
  max,
  addLabel,
  onAdd,
  children,
}: {
  id: "publications" | "research";
  title: string;
  intro: string;
  none: string;
  badge: string | null;
  count: number;
  max: number;
  addLabel: string;
  onAdd: () => void;
  children: ReactNode;
}) {
  return (
    <div className={`rm-wb__section rm-wb__section--${id}`} id={`rm-sec-${id}`}>
      <Card title={title}>
        <p className="rm-wb__hint">{intro}</p>
        {badge ? (
          <p>
            <Badge tone="warning">{badge}</Badge>
          </p>
        ) : null}
        {count === 0 ? <p style={{ color: "var(--muted)" }}>{none}</p> : <ul className="jm-entity-list">{children}</ul>}
        <div className="jm-add-row">
          <Button type="button" size="sm" variant="ghost" disabled={count >= max} onClick={onAdd}>
            {addLabel}
          </Button>
        </div>
      </Card>
    </div>
  );
}

function EntryCard({
  icon,
  title,
  removeLabel,
  onRemove,
  children,
}: {
  icon: ReactNode;
  title: string;
  removeLabel: string;
  onRemove: () => void;
  children: ReactNode;
}) {
  return (
    <li className="jm-entity-card jm-entity-card--research jm-entity-card--stacked">
      <div className="jm-entity-card__head">
        <span className="jm-entity-card__icon">{icon}</span>
        <strong style={{ flex: 1 }}>{title}</strong>
        <button type="button" aria-label={removeLabel} className="jm-icon-button" onClick={onRemove}>
          <TrashIcon />
        </button>
      </div>
      <div className="jm-entity-card__fields">{children}</div>
    </li>
  );
}

export function PublicationsSection({
  entries,
  onChange,
  badge,
}: {
  entries: PublicationEntry[];
  onChange: (entries: PublicationEntry[]) => void;
  badge: string | null;
}) {
  const { t } = useTranslation();
  return (
    <Section
      id="publications"
      title={t("resumatch.wb.nav.publications")}
      intro={t("resumatch.wb.pub.intro")}
      none={t("resumatch.wb.pub.none")}
      badge={badge}
      count={entries.length}
      max={150}
      addLabel={t("resumatch.wb.pub.add")}
      onAdd={() =>
        onChange([
          ...entries,
          {
            type: "journal_article",
            title: "",
            authors: null,
            venue: null,
            publishedOn: null,
            doi: null,
            url: null,
            peerReviewed: false,
          },
        ])
      }
    >
      {entries.map((entry, index) => {
        const set = (patch: Partial<PublicationEntry>) =>
          onChange(entries.map((existing, i) => (i === index ? { ...existing, ...patch } : existing)));
        return (
          <EntryCard
            key={index}
            icon={<BookIcon />}
            title={t("resumatch.wb.pub.item", { n: index + 1 })}
            removeLabel={t("resumatch.wb.remove", { name: entry.title || t("resumatch.wb.pub.fallback") })}
            onRemove={() => onChange(entries.filter((_, i) => i !== index))}
          >
            <label>
              {t("resumatch.wb.pub.type")}
              <select value={entry.type} onChange={(event) => set({ type: event.target.value as PublicationEntry["type"] })}>
                {PUBLICATION_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {t(`resumatch.wb.pub.type.${type}`)}
                  </option>
                ))}
              </select>
            </label>
            <TextField
              label={t("resumatch.wb.pub.published")}
              value={entry.publishedOn}
              maxLength={7}
              placeholder="2021-03"
              check="date"
              onChange={(publishedOn) => set({ publishedOn })}
            />
            <TextField
              wide
              label={t("resumatch.wb.pub.title")}
              value={entry.title}
              maxLength={400}
              onChange={(title) => set({ title: title ?? "" })}
            />
            <TextField
              wide
              label={t("resumatch.wb.pub.authors")}
              value={entry.authors}
              maxLength={1000}
              placeholder="Doe, J., & Roe, R."
              onChange={(authors) => set({ authors })}
            />
            <TextField
              wide
              label={t("resumatch.wb.pub.venue")}
              value={entry.venue}
              maxLength={300}
              onChange={(venue) => set({ venue })}
            />
            <TextField
              label={t("resumatch.wb.pub.doi")}
              value={entry.doi}
              maxLength={200}
              placeholder="10.1000/xyz123"
              check="doi"
              onChange={(doi) => set({ doi })}
            />
            <TextField
              label={t("resumatch.wb.pub.url")}
              value={entry.url}
              maxLength={300}
              placeholder="https://"
              check="url"
              onChange={(url) => set({ url })}
            />
            <label className="rm-research__wide rm-research__check">
              <input
                type="checkbox"
                checked={entry.peerReviewed}
                onChange={(event) => set({ peerReviewed: event.target.checked })}
              />
              {t("resumatch.wb.pub.peerReviewed")}
            </label>
          </EntryCard>
        );
      })}
    </Section>
  );
}

export function ResearchSection({
  entries,
  onChange,
  badge,
}: {
  entries: ResearchEntry[];
  onChange: (entries: ResearchEntry[]) => void;
  badge: string | null;
}) {
  const { t } = useTranslation();
  return (
    <Section
      id="research"
      title={t("resumatch.wb.nav.research")}
      intro={t("resumatch.wb.research.intro")}
      none={t("resumatch.wb.research.none")}
      badge={badge}
      count={entries.length}
      max={60}
      addLabel={t("resumatch.wb.research.add")}
      onAdd={() =>
        onChange([
          ...entries,
          { kind: "project", title: "", organization: null, startedOn: null, endedOn: null, description: null, url: null },
        ])
      }
    >
      {entries.map((entry, index) => {
        const set = (patch: Partial<ResearchEntry>) =>
          onChange(entries.map((existing, i) => (i === index ? { ...existing, ...patch } : existing)));
        return (
          <EntryCard
            key={index}
            icon={<CompassIcon />}
            title={t("resumatch.wb.research.item", { n: index + 1 })}
            removeLabel={t("resumatch.wb.remove", { name: entry.title || t("resumatch.wb.research.fallback") })}
            onRemove={() => onChange(entries.filter((_, i) => i !== index))}
          >
            <label className="rm-research__wide">
              {t("resumatch.wb.research.kind")}
              <select value={entry.kind} onChange={(event) => set({ kind: event.target.value as ResearchEntry["kind"] })}>
                {RESEARCH_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {t(`resumatch.wb.research.kind.${kind}`)}
                  </option>
                ))}
              </select>
            </label>
            <TextField
              wide
              label={t("resumatch.wb.research.title")}
              value={entry.title}
              maxLength={300}
              onChange={(title) => set({ title: title ?? "" })}
            />
            <TextField
              wide
              label={t("resumatch.wb.research.organization")}
              value={entry.organization}
              maxLength={200}
              onChange={(organization) => set({ organization })}
            />
            <TextField
              label={t("resumatch.wb.research.started")}
              value={entry.startedOn}
              maxLength={7}
              placeholder="2019-10"
              check="date"
              onChange={(startedOn) => set({ startedOn })}
            />
            <TextField
              label={t("resumatch.wb.research.ended")}
              value={entry.endedOn}
              maxLength={7}
              placeholder="2023"
              check="date"
              onChange={(endedOn) => set({ endedOn })}
            />
            <label className="rm-research__wide">
              {t("resumatch.wb.research.description")}
              <textarea
                rows={3}
                value={entry.description ?? ""}
                maxLength={1000}
                onChange={(event) => set({ description: event.target.value || null })}
              />
            </label>
            <TextField
              wide
              label={t("resumatch.wb.research.url")}
              value={entry.url}
              maxLength={300}
              placeholder="https://"
              check="url"
              onChange={(url) => set({ url })}
            />
          </EntryCard>
        );
      })}
    </Section>
  );
}
