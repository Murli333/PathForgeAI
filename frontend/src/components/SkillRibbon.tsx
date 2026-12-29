// Two ribbons of the skills employers ask for most, gliding in opposite directions.
// Real data: GET /skills/trending (technical skills ranked by how many postings ask for them).
// Hover or focus pauses them; with reduced motion they sit still and wrap.

import { useEffect, useState } from 'react';

import { Tag, toneFor } from './ui';
import { api, TrendingSkill } from '../services/api';

export function SkillRibbon() {
  const [skills, setSkills] = useState<TrendingSkill[]>([]);

  useEffect(() => {
    api.skills.trending(24).then(setSkills).catch(() => setSkills([]));
  }, []);

  if (skills.length === 0) return null;
  const rows = [skills.filter((_, i) => i % 2 === 0), skills.filter((_, i) => i % 2 === 1)];

  return (
    <section aria-labelledby="ribbon-title" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 id="ribbon-title" className="text-xl font-bold tracking-tight text-ink sm:text-2xl">
          Skills employers ask for most
        </h2>
        <p className="text-sm text-muted">Ranked across 6,520 tech job postings</p>
      </div>
      <div className="-mx-4 space-y-3 sm:mx-0">
        {rows.map((row, r) => (
          <div key={r} className="marquee" data-dir={r ? 'rev' : 'fwd'}>
            <ul className="marquee-track py-1">
              {[...row, ...row].map((s, i) => (
                <li
                  key={`${s.skill}-${i}`}
                  aria-hidden={i >= row.length}
                  title={s.ai_label ?? undefined}
                  className="mr-3 inline-flex shrink-0 items-center gap-2 rounded-full border border-line bg-surface/80 py-1.5 pl-4 pr-1.5 text-sm font-medium text-ink backdrop-blur"
                >
                  {s.name}
                  {s.outlook_label ? <Tag tone={toneFor(s.outlook_label)}>{s.outlook_label}</Tag> : <span className="pr-2" />}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
