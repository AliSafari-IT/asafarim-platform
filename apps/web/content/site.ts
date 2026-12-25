/**
 * Site-wide content for asafarim.com: page metadata, the studio and contact
 * details. The professional profile lives in content/profile.ts.
 */
import { person } from "./profile";

export const site = {
  name: person.name,
  title: `${person.name} | ${person.title}`,
  description:
    "Portfolio of Ali Safari, PhD in Engineering Hydrology (VUB): research software, scientific computing, full-stack development, AI applications and software quality. Based in Belgium.",

  /** The software brand; everything it makes is on /studio. */
  studio: {
    name: "ASafariM Digital",
    jobTitle: "Full-Stack & AI Application Studio",
    description:
      "ASafariM Digital is the software studio of Ali Safari in Belgium: every application, tool and open-source package, at its own address.",
  },

  contact: {
    email: "contact@asafarim.com",
    location: "Hasselt, Belgium",
    availability: "Open to professional opportunities",
    responseTime: "Replies within 24–48 hours",
    topics: [
      "Research data and scientific software roles",
      "Full-stack and platform engineering roles",
      "AI engineering and software quality roles",
      "Research collaboration around WetSpa or RFFM",
      "Projects for ASafariM Digital",
    ],
  },
} as const;
