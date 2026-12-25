"use client";

import { useState } from "react";
import type { Project, ProjectGroup } from "../../content/projects";
import { ArrowUpRight } from "../_home/icons";
import s from "../_studio/studio.module.css";

const ALL = "All";

const STATUS_LABEL: Record<Project["status"], string> = {
  live: "Production",
  beta: "Beta",
  experimental: "Experimental",
  planned: "Planned",
  archived: "Archived",
};

/** The project wall with one filter chip per group. Without JS it shows everything. */
export function ProjectWall({ groups }: { groups: ProjectGroup[] }) {
  const [active, setActive] = useState(ALL);
  const filters = [ALL, ...groups.map((g) => g.title)];
  const shown = groups.flatMap((g) =>
    active === ALL || active === g.title ? g.projects.map((p) => ({ ...p, group: g.title })) : []
  );

  return (
    <>
      <div className={s.filters} role="group" aria-label="Filter projects">
        {filters.map((f) => (
          <button
            key={f}
            type="button"
            className={s.filter}
            aria-pressed={active === f}
            onClick={() => setActive(f)}
          >
            {f}
            <span className={s.filterCount}>
              {f === ALL
                ? groups.reduce((n, g) => n + g.projects.length, 0)
                : groups.find((g) => g.title === f)?.projects.length}
            </span>
          </button>
        ))}
      </div>

      <ul className={s.wall}>
        {shown.map((project) => {
          const body = (
            <>
              <div className={s.wallTop}>
                <span className={s.wallGroup}>{project.group}</span>
                <span className={`${s.status} ${s[`status_${project.status}`] ?? ""}`}>
                  {STATUS_LABEL[project.status]}
                </span>
              </div>
              <h2 className={s.wallName}>
                {project.name}
                {project.href ? <ArrowUpRight size={16} /> : null}
              </h2>
              <p className={s.wallDesc}>{project.description}</p>
              <span className={s.toolChips}>
                {project.tech.map((t) => (
                  <span key={t} className={s.toolChip}>
                    {t}
                  </span>
                ))}
              </span>
            </>
          );
          return (
            <li key={project.name} className={s.wallItem}>
              {project.href ? (
                <a href={project.href} target="_blank" rel="noreferrer" className={s.wallCard}>
                  {body}
                </a>
              ) : (
                <div className={s.wallCard}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
