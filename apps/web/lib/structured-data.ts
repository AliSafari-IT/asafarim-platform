import { education, languages, person, publications, type Publication } from "../content/profile";
import { site } from "../content/site";

const personId = (origin: string) => `${origin}/#person`;

/** schema.org Person. Only what the public pages show. */
export function personJsonLd(origin: string) {
  return {
    "@type": "Person",
    "@id": personId(origin),
    name: person.shortName,
    alternateName: person.publishedName,
    honorificSuffix: "PhD",
    jobTitle: person.title,
    description: person.summary,
    url: origin,
    email: `mailto:${site.contact.email}`,
    address: { "@type": "PostalAddress", addressLocality: "Hasselt", addressCountry: "BE" },
    alumniOf: education.map((e) => ({ "@type": "CollegeOrUniversity", name: e.school })),
    knowsLanguage: languages.map((l) => l.name),
    worksFor: { "@type": "Organization", name: "Probex Belgium" },
    sameAs: Object.values(person.links),
  };
}

export function profilePageJsonLd(origin: string) {
  return {
    "@context": "https://schema.org",
    "@type": "ProfilePage",
    url: origin,
    mainEntity: personJsonLd(origin),
  };
}

function articleJsonLd(p: Publication, origin: string) {
  return {
    "@type": "ScholarlyArticle",
    headline: p.title,
    name: p.title,
    datePublished: String(p.year),
    url: p.url,
    ...(p.doi ? { identifier: { "@type": "PropertyValue", propertyID: "DOI", value: p.doi } } : {}),
    ...(p.pages ? { pagination: p.pages } : {}),
    author: p.authors.map((name) =>
      name === person.publishedName ? { "@type": "Person", "@id": personId(origin), name } : { "@type": "Person", name }
    ),
    isPartOf: {
      "@type": "PublicationVolume",
      volumeNumber: p.volume,
      isPartOf: { "@type": "Periodical", name: p.journal },
    },
  };
}

export function publicationsJsonLd(origin: string) {
  return { "@context": "https://schema.org", "@graph": publications.map((p) => articleJsonLd(p, origin)) };
}
