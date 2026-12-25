import type { Metadata } from "next";
import { getPlatformLinks } from "@asafarim/ui";
import { publications } from "../../content/profile";
import { publicationsJsonLd } from "../../lib/structured-data";
import { english } from "../../lib/locale";
import { JsonLd } from "../_portfolio/JsonLd";
import { OpportunityCta, Page, PageHead, PublicationList } from "../_portfolio/parts";
import s from "../_portfolio/portfolio.module.css";
import { pageMetadata } from "../../lib/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "Publications",
  description:
    "Peer-reviewed journal articles by Alireza Safari on the WetSpa hydrological model, DMIP2, model calibration and streamflow prediction.",
  path: "/publications",
});

export default function PublicationsPage() {
  return (
    <Page lang="en">
      <JsonLd data={publicationsJsonLd(getPlatformLinks().web)} />
      <PageHead title="Publications" lede="Peer-reviewed journal articles, published under the name Alireza Safari." />
      <div className={`${s.section} ${s.single}`}>
        <PublicationList items={publications} detailed level="h2" />
      </div>
      <OpportunityCta t={english} />
    </Page>
  );
}
