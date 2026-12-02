#!/usr/bin/env node
// Imports the TimeZero Reborn perk table from the client files.
//
// The Reborn client ships `import/temp/perks.xml`: one <O>/ row per perk RANK
// (a perk with 5 ranks is 5 rows sharing `name`). Requirements are readable
// (`min="level=9,pve_points=25000"`), costs and UI sections are there, but the
// actual effects are opaque ids (`s2`, `s3`, `shot`, `type`) that only the
// client logic understands. This script keeps every raw attribute so nothing is
// lost, and parses the parts that are self-describing:
//
//   node scripts/import-reborn-perks.mjs [source] [output]
//
// Defaults: source import/temp/perks.xml, output import/reborn_perks.json.
// The output stays in import/ (human-supplied assets, gitignored).

import fs from 'node:fs';
import path from 'node:path';

const source = process.argv[2] ?? path.join('import', 'temp', 'perks.xml');
const output = process.argv[3] ?? path.join('import', 'reborn_perks.json');

const xml = fs.readFileSync(source, 'utf8');

/** Reads `<O k="v" .../>` rows into plain objects. */
function parseRows(text) {
  const rows = [];
  for (const match of text.matchAll(/<O\s([^>]*?)\/>/g)) {
    const attrs = {};
    for (const attr of match[1].matchAll(/(\w+)="([^"]*)"/g)) {
      attrs[attr[1]] = attr[2];
    }
    rows.push(attrs);
  }
  return rows;
}

function splitList(value) {
  return typeof value === 'string' && value.length > 0 ? value.split('|') : [];
}

/**
 * Parses a `min` string into a structured requirement. Unknown tokens are kept
 * in `raw` so a future decoder can pick them up without re-parsing the XML.
 */
function parseRequirement(min) {
  const requirement = {
    level: null,
    stats: {},
    pvePoints: null,
    rankPoints: null,
    money: null,
    professions: null,
    morphs: null,
    raw: min ?? '',
  };
  for (const token of (min ?? '').split(',')) {
    if (!token) continue;
    // Profession/morph gates are written without `=`: `pro!1|2`, `pro^5|8`,
    // `morph!3`. `!` is a whitelist, `^` a blacklist.
    const profession = /^pro([!^])(.+)$/.exec(token);
    if (profession) {
      requirement.professions = {
        mode: profession[1] === '!' ? 'include' : 'exclude',
        ids: splitList(profession[2]).filter(Boolean),
      };
      continue;
    }
    const morph = /^morph!(.+)$/.exec(token);
    if (morph) {
      requirement.morphs = splitList(morph[1]).filter(Boolean);
      continue;
    }
    const [key, rawValue = ''] = token.split('=');
    const value = Number(rawValue);
    if (key === 'level' && Number.isFinite(value)) requirement.level = value;
    else if (key === 'pve_points' && Number.isFinite(value)) requirement.pvePoints = value;
    else if (key === 'rank_points' && Number.isFinite(value)) requirement.rankPoints = value;
    else if (key === 'money' && Number.isFinite(value)) requirement.money = value;
    else if (/^(str|agi|int|end|per|intel)$/.test(key) && Number.isFinite(value)) {
      requirement.stats[key] = value;
    }
  }
  return requirement;
}

const rows = parseRows(xml);
const byName = new Map();
for (const row of rows) {
  const list = byName.get(row.name) ?? [];
  list.push(row);
  byName.set(row.name, list);
}

const perks = [...byName.entries()].map(([id, rankRows]) => {
  // A rank row either names its rank explicitly (`count`) or is the only row.
  const ranks = rankRows
    .map((row, index) => ({
      rank: Number(row.count ?? index + 1),
      cost: row.cost !== undefined ? Number(row.cost) : null,
      requirement: parseRequirement(row.min),
      sections: (row.s4 ?? '').split(',').filter(Boolean).map(Number),
      // Effects stay raw: the client decodes them, we do not guess.
      raw: row,
    }))
    .sort((a, b) => a.rank - b.rank);
  const first = rankRows[0];
  return {
    id,
    name: first.txt ?? id,
    // Most perks carry identical sections on every rank; keep the union.
    sections: [...new Set(ranks.flatMap((rank) => rank.sections))].sort((a, b) => a - b),
    rankCount: ranks.length,
    ranks,
  };
});

const result = {
  source: path.relative(process.cwd(), source).replaceAll('\\', '/'),
  generatedAt: new Date().toISOString(),
  rowCount: rows.length,
  perkCount: perks.length,
  perks: perks.sort((a, b) => a.name.localeCompare(b.name)),
};

fs.writeFileSync(output, `${JSON.stringify(result, null, 2)}\n`, 'utf8');

const professionGated = perks.filter((perk) =>
  perk.ranks.some((rank) => rank.requirement.professions),
).length;
const pveGated = perks.filter((perk) =>
  perk.ranks.some((rank) => rank.requirement.pvePoints !== null),
).length;
console.log(
  `Imported ${perks.length} perks (${rows.length} rank rows) → ${output}\n` +
    `profession-gated: ${professionGated}, pve-points-gated: ${pveGated}`,
);
