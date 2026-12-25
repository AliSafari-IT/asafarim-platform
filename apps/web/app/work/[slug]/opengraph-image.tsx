import { getCaseStudy } from "../../../content/case-studies";
import { cardSize, socialCard } from "../../_portfolio/social-card";

export const alt = "Case study by Ali Safari, PhD";
export const size = cardSize;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const study = getCaseStudy(slug);
  return socialCard({
    title: study?.name ?? "Projects",
    subtitle: study?.demonstrates ?? "",
    path: `asafarim.com/work/${slug}`,
  });
}
