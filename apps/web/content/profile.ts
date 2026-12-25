/**
 * Ali Safari's professional profile: the single source for the home page,
 * /about, /expertise, /experience, /research, /publications, /career and /cv.
 *
 * Every claim here comes from the approved CV. Don't add a qualification,
 * number or skill that isn't on it, and don't add private contact details
 * (phone, personal email): everything in this file is public.
 */

export const person = {
  name: "Ali Safari, PhD",
  shortName: "Ali Safari",
  /** Name used on the publications. */
  publishedName: "Alireza Safari",
  title: "Research Software Engineer & Full-Stack AI Developer",
  summary:
    "I combine a PhD in Engineering Hydrology with modern software engineering, scientific computing and artificial intelligence to build reliable digital systems, research software and data-driven applications.",
  location: "Hasselt, Belgium",
  links: {
    linkedin: "https://www.linkedin.com/in/ali-safari-m",
    github: "https://github.com/AliSafari-IT",
    npm: "https://www.npmjs.com/~asafarim.be",
  },
} as const;

export interface Achievement {
  value: string;
  /** Dictionary key of the label under the number. */
  key: "phd" | "issues" | "resolution" | "publications";
}

export type CompetencyId =
  | "research-data"
  | "hydrology"
  | "statistics"
  | "frontend"
  | "backend"
  | "databases"
  | "ai"
  | "quality"
  | "devops"
  | "open-source";

export interface Competency {
  id: CompetencyId;
  title: string;
  skills: string[];
  /** Where the skills were used, in one sentence. */
  evidence: string;
}

export const competencies: Competency[] = [
  {
    id: "research-data",
    title: "Research data & scientific computing",
    skills: ["Python", "R", "FORTRAN", "Scientific programming", "Research software engineering", "Data validation", "Scientific data visualisation"],
    evidence: "Doctoral research at VUB, WetSpa development at the Flanders Environment Agency, and ongoing work on RFFM.",
  },
  {
    id: "hydrology",
    title: "Hydrological & environmental modelling",
    skills: ["WetSpa", "Distributed hydrological modelling", "Rainfall-runoff modelling", "Streamflow simulation", "Flood modelling", "GIS", "Digital elevation models", "ESRI ASCII Grid", "Hydrometeorological datasets"],
    evidence: "Four journal publications, including the Distributed Model Intercomparison Project (DMIP2).",
  },
  {
    id: "statistics",
    title: "Statistical analysis & numerical optimisation",
    skills: ["Model calibration", "Model validation", "Sensitivity analysis", "Uncertainty quantification", "Gauss–Marquardt–Levenberg", "Box–Cox transformation", "ARIMA time-series modelling"],
    evidence: "Calibration and residual-transformation research published in the Journal of Hydrologic Engineering.",
  },
  {
    id: "frontend",
    title: "Frontend engineering",
    skills: ["React", "Next.js", "TypeScript", "Component design"],
    evidence: "Interfaces for XiTechniX, Probex and the ASafariM applications.",
  },
  {
    id: "backend",
    title: "Backend engineering & APIs",
    skills: ["C#", "ASP.NET Core", "Node.js", "RESTful APIs"],
    evidence: "ASP.NET Core services at XiTechniX; Node.js APIs across the ASafariM platform.",
  },
  {
    id: "databases",
    title: "Databases & data architecture",
    skills: ["PostgreSQL", "SQL Server", "MongoDB", "Schema design"],
    evidence: "SQL Server and MongoDB data stores at XiTechniX; PostgreSQL behind the ASafariM applications.",
  },
  {
    id: "ai",
    title: "Artificial intelligence & automation",
    skills: ["LLM API integration", "RAG-based workflows", "AI-powered automation"],
    evidence: "AI application development at Probex Belgium and in independent products.",
  },
  {
    id: "quality",
    title: "Software quality assurance",
    skills: ["End-to-end testing", "Playwright", "TestCafe", "Regression testing", "Mocked APIs"],
    evidence: "Leads QA for production AI applications at Probex; built Testora, a test automation platform.",
  },
  {
    id: "devops",
    title: "Cloud infrastructure & DevOps",
    skills: ["Docker", "Linux", "Git", "GitHub Actions", "Azure DevOps", "CI/CD", "Monitoring & logging"],
    evidence: "Deploys and operates the ASafariM applications, including the site you are reading.",
  },
  {
    id: "open-source",
    title: "Open source & technical documentation",
    skills: ["npm publishing", "Technical writing", "Mentoring", "Open-source development"],
    evidence: "Maintains the @asafarim npm packages, with live demos and documentation on asafarim.be.",
  },
];

export interface Experience {
  id: "probex" | "asafarim" | "xitechnix" | "irc" | "vmm";
  period: string;
  role: string;
  organisation: string;
  points: string[];
}

/** Newest first, by start date. */
export const experience: Experience[] = [
  {
    id: "probex",
    period: "Jan 2026 – present",
    role: "AI Application Developer",
    organisation: "Probex Belgium",
    points: [
      "Lead QA for production AI applications: 1,200+ issues reported with a 98% resolution rate, through structured scenario, regression and re-testing.",
      "Develop automated Playwright end-to-end tests, including mocked APIs and validation cases, with AI-assisted browser testing and automated QA reporting.",
      "Contribute front-end improvements and test multilingual, role-based workflows, with attention to access control, privacy and reliability.",
    ],
  },
  {
    id: "asafarim",
    period: "2023 – present",
    role: "Founder & Full-Stack/AI Developer",
    organisation: "ASafariM Digital",
    points: [
      "Design and operate full-stack and AI applications with APIs, databases, identity, deployment and observability, using React, TypeScript, Node.js, PostgreSQL and Docker.",
      "Develop RFFM, an ongoing scientific software project that connects hydrological modelling and calibration workflows with web-based tools and visualisation.",
      "Maintain open-source software and publish npm packages, supported by automated tests and documentation.",
    ],
  },
  {
    id: "xitechnix",
    period: "Dec 2020 – Dec 2023",
    role: "Full-Stack Scientific Application Developer",
    organisation: "XiTechniX (Unlimit-IT), Geel",
    points: [
      "Developed and maintained ASP.NET Core and React applications with scalable back-end services and interactive interfaces.",
      "Designed and managed SQL Server and MongoDB data stores.",
      "Delivered TypeScript components and automated tests with TestCafe and Azure DevOps.",
    ],
  },
  {
    id: "irc",
    period: "2020",
    role: ".NET Developer (internship)",
    organisation: "IRC Engineering",
    points: [
      "Developed energy-consumption visualisation features with C# and R.Net, applying scientific programming to engineering data.",
    ],
  },
  {
    id: "vmm",
    period: "2018 – 2019",
    role: "Scientific Application Developer (research internship)",
    organisation: "Flanders Environment Agency (VMM)",
    points: [
      "Adapted and enhanced the FORTRAN-based WetSpa distributed hydrological model for river-flow simulation.",
      "Processed environmental datasets and supported model accuracy and reliability in a scientific research setting.",
    ],
  },
];

export const education = [
  { year: "2020", degree: "Applied Information Technology – Programming", school: "Thomas More University of Applied Sciences" },
  { year: "2012", degree: "PhD in Engineering Hydrology", school: "Vrije Universiteit Brussel (VUB)" },
  { year: "2001", degree: "MSc & BSc in Natural Resources Engineering", school: "University of Tehran" },
] as const;

export const languages = [
  { name: "English", level: "Professional" },
  { name: "Dutch", level: "Conversational" },
  { name: "Persian", level: "Native" },
] as const;

export interface Publication {
  id: string;
  title: string;
  authors: string[];
  /** Set when the author list above is not the full one. */
  etAl?: string;
  year: number;
  journal: string;
  volume: string;
  issue?: string;
  pages?: string;
  /** Only when confirmed; otherwise the publisher link stands alone. */
  doi?: string;
  url: string;
  /** What the paper is about, in one sentence. */
  about: string;
}

export const publications: Publication[] = [
  {
    id: "residual-transformation-2015",
    title: "Improving the Confidence in Hydrologic Model Calibration and Prediction by Transformation of Model Residuals",
    authors: ["Alireza Safari", "Florimond De Smedt"],
    year: 2015,
    journal: "Journal of Hydrologic Engineering",
    volume: "20",
    issue: "9",
    doi: "10.1061/(ASCE)HE.1943-5584.0001141",
    url: "https://doi.org/10.1061/(ASCE)HE.1943-5584.0001141",
    about: "Box–Cox and ARIMA transformations of correlated, nonstationary residuals, to give more confidence in calibrated parameters and predictions.",
  },
  {
    id: "wetspa-ungaged-2014",
    title: "Improving WetSpa model to predict streamflows for gaged and ungaged catchments",
    authors: ["Alireza Safari", "Florimond De Smedt"],
    year: 2014,
    journal: "Journal of Hydroinformatics",
    volume: "16",
    issue: "4",
    pages: "758–771",
    doi: "10.2166/hydro.2013.216",
    url: "https://iwaponline.com/jh/article-abstract/16/4/758/3363",
    about: "Changes to the WetSpa model, tested on parent basins with measurements and nested subbasins treated as ungauged.",
  },
  {
    id: "wetspa-dmip2-2012",
    title: "WetSpa model application in the Distributed Model Intercomparison Project (DMIP2)",
    authors: ["Alireza Safari", "Florimond De Smedt", "Fekadu Moreda"],
    year: 2012,
    journal: "Journal of Hydrology",
    volume: "418–419",
    pages: "78–89",
    doi: "10.1016/j.jhydrol.2009.04.001",
    url: "https://www.sciencedirect.com/science/article/pii/S0022169409002091",
    about: "WetSpa implemented, calibrated and evaluated for basins in Oklahoma, USA, driven by radar precipitation.",
  },
  {
    id: "dmip2-results-2012",
    title: "Results of the DMIP 2 Oklahoma experiments",
    authors: ["Michael B. Smith"],
    etAl: "et al., with the DMIP2 participants",
    year: 2012,
    journal: "Journal of Hydrology",
    volume: "418–419",
    pages: "17–48",
    url: "https://www.sciencedirect.com/science/article/pii/S0022169411006123",
    about: "The overall results of the intercomparison, to which I contributed as a participant.",
  },
];

export interface ResearchProject {
  id: string;
  title: string;
  context: string;
  body: string;
  /** Publications that report it. */
  publicationIds: string[];
  href?: string;
  linkLabel?: string;
}

/** Oldest first: the page tells one line from the doctorate to today. */
export const researchProjects: ResearchProject[] = [
  {
    id: "dmip2",
    title: "Distributed Model Intercomparison Project (DMIP2)",
    context: "Doctoral research, Vrije Universiteit Brussel · published 2012",
    body: "Contribution to an international intercomparison of distributed hydrological models. I implemented, calibrated and evaluated WetSpa for rainfall–runoff simulation in Oklahoma, USA, using radar precipitation and spatial catchment data, and assessed streamflow predictions in gauged and ungauged subbasins.",
    publicationIds: ["wetspa-dmip2-2012", "dmip2-results-2012", "wetspa-ungaged-2014"],
  },
  {
    id: "calibration",
    title: "Model calibration, sensitivity and uncertainty analysis",
    context: "Published 2015",
    body: "Automatic parameter optimisation and the uncertainty of hydrological predictions. Residuals of a distributed model are correlated and nonstationary, which undermines ordinary least-squares calibration; Box–Cox transformation and ARIMA modelling address that.",
    publicationIds: ["residual-transformation-2015"],
  },
  {
    id: "wetspa-vmm",
    title: "Development of the WetSpa hydrological model",
    context: "Flanders Environment Agency (VMM) · 2018–2019",
    body: "Adapted and enhanced the FORTRAN-based WetSpa model for river-flow simulation, and processed the environmental data behind it, building on the earlier academic work on gauged and ungauged catchments.",
    publicationIds: [],
  },
  {
    id: "rffm",
    title: "River Flow & Flood Modelling (RFFM)",
    context: "Independent research software · ongoing",
    body: "A research software platform for hydrological modelling and flood analysis. It supports model runs, parameter calibration, scenario exploration, mapping and analysis of simulation results, in a browser instead of a command line.",
    publicationIds: [],
    href: "/work/rffm",
    linkLabel: "Read the RFFM case study",
  },
];

export const achievements: Achievement[] = [
  { value: "PhD", key: "phd" },
  { value: "1,200+", key: "issues" },
  { value: "98%", key: "resolution" },
  { value: String(publications.length), key: "publications" },
];
