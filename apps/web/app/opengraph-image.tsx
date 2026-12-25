import { person } from "../content/profile";
import { cardSize, socialCard } from "./_portfolio/social-card";

export const alt = `${person.name}, ${person.title}`;
export const size = cardSize;
export const contentType = "image/png";

export default async function OgImage() {
  return socialCard({
    title: "From scientific research to intelligent software.",
    subtitle: person.roles.join(" · "),
    path: "asafarim.com",
  });
}
