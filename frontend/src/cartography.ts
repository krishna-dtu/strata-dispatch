import type { Campus } from "./model";
// Orthographic site plan. Apply the same rotation to the base art, routes and each live position.
const angle = -10.5,
  rad = (angle * Math.PI) / 180;
export function point(x: number, y: number): [number, number] {
  const dx = x - 550,
    dy = y - 330;
  return [330 - Math.sin(rad) * dx - Math.cos(rad) * dy, 550 + Math.cos(rad) * dx - Math.sin(rad) * dy];
}
let cache = new Map<boolean, string>();
export function artwork(campus: Campus, dark: boolean) {
  if (cache.has(dark)) return cache.get(dark)!;
  const [
    paper,
    block,
    garden,
    lawn,
    park,
    field,
    tree,
    canopy,
    water,
    road,
    edge,
    foot,
    wall,
    roof,
    shade,
    sport,
  ] = dark
    ? [
        "#192928",
        "#213230",
        "#29453b",
        "#264035",
        "#31533f",
        "#40684e",
        "#42684d",
        "#375944",
        "#264f5e",
        "#394a49",
        "#1b2c2a",
        "#405449",
        "#1c2928",
        "#425351",
        "#142825",
        "#725a49",
      ]
    : [
        "#eeefe9",
        "#eaebe5",
        "#d8e8cf",
        "#dfead6",
        "#cee5c5",
        "#afd8ae",
        "#a8cea1",
        "#bedab1",
        "#b1dce6",
        "#fff",
        "#d5dbd3",
        "#f8f9f3",
        "#bdc7c0",
        "#d9dfdb",
        "#bac8be",
        "#e8baa4",
      ];
  const rect = (x: number, y: number, w: number, h: number, c: string, r = 3) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${c}"/>`;
  const path = (d: string, c: string, w: number, extras = "") =>
    `<path d="${d}" stroke="${c}" stroke-width="${w}" fill="none" stroke-linejoin="round" stroke-linecap="round" ${extras}/>`;
  let seed = 77;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const a = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-650 -870 2400 2400" width="3400" height="3400">`,
    rect(-650, -870, 2400, 2400, paper, 0),
    `<g transform="rotate(${angle} 550 330)">`,
  ];
  // Surrounding blocks and a meandering canal extend outside the navigable road network.
  for (let x = -820; x < 1960; x += 156)
    for (let y = -950; y < 1780; y += 126) {
      if (x < 1150 && x > -230 && y > -180 && y < 716) continue;
      const green = rand() > 0.76;
      a.push(rect(x, y, 145, 115, green ? garden : block, 7));
      if (!green)
        for (let j = 0; j < 3; j++)
          for (let k = 0; k < 2; k++)
            a.push(rect(x + 12 + 43 * j, y + 12 + 50 * k, 22 + rand() * 14, 21 + rand() * 16, roof, 2));
    }
  a.push(rect(-158, -172, 1380, 1000, garden, 50), rect(15, -22, 1035, 684, block, 45));
  a.push(
    `<path d="M-850 -358Q-290 -250 159 -398T685 -274Q916 -151 1311 -359V-164L-200 -102Z" fill="${park}"/><path d="M50 580L132 160Q243 10 255 54L483 145Q741 83 850 131L1022 405 941 584Z" fill="${lawn}"/>`,
  );
  const river = "M670 -951Q493 -552 807 -412T1167 64Q1163 269 1101 366Q1026 538 1133 828T1037 1560";
  a.push(path(river, park, 180), path(river, foot, 97), path(river, water, 79));
  a.push(`<path d="M-40 194Q32 235 27 317T-53 395Q-129 361 -87 307T-40 194Z" fill="${water}"/>`);
  const avenues =
    "M-630 310H-180Q-120 310 -120 250V-40Q-120 -123 -56 -123H958Q1030 -123 1127 -240L1430 -610M-120 255V622Q-120 753 6 753H1450M1300 -540V1120M-800 1100H1510M-630 -635H1460";
  const outside =
    "M-120 310H85M440 48V-123M25 -123V0L85 48M1010 462H1298M255 603V753M620 603V753M812 48V-123M1010 164H1298M25 753V1490M620 753V1490M1010 753V1490";
  a.push(
    path(avenues, edge, 32),
    path(avenues, road, 29),
    path(avenues, edge, 3),
    path(outside, edge, 18),
    path(outside, road, 15),
  );
  for (const [x, y, w, h] of [
    [270, 176, 153, 120],
    [446, 185, 162, 111],
    [831, 337, 163, 108],
    [274, 321, 147, 123],
    [635, 472, 162, 113],
    [453, 478, 152, 110],
    [98, 170, 145, 128],
  ])
    a.push(rect(x, y, w, h, park, 8));
  const walks =
    "M-45 15H1060M648 690H240Q28 690 28 551V465Q47 392 50 316T28 173V20M1050 48V601M65 104H1010M65 242H1010M65 386H1010M85 538H1010M163 32V637M350 30V646M526 31V650M720 15V640M916 34V320M916 464V637M258 309L440 163M440 310L620 164M440 164L620 310M620 310L812 165M440 460L620 604M80 600L255 462M812 462L1013 604";
  a.push(path(walks, foot, 6));
  let trees = "";
  const grove = (x: number, y: number, size: number) => {
    trees += `<circle cx="${Math.round(x)}" cy="${Math.round(y)}" r="${Math.round(size)}" fill="${rand() > 0.5 ? tree : canopy}"/>`;
  };
  for (let i = 0; i < 118; i++) {
    const x = rand() * 1550 - 245,
      y = rand() * 1020 - 213;
    if ((x > 35 && x < 1050 && y > 15 && y < 646) || (x > 1070 && x < 1210)) continue;
    for (let j = 0; j < 12; j++) grove(x + rand() * 50, y + rand() * 45, rand() * 8 + 3);
  }
  for (let x of [66, 106, 234, 275, 419, 460, 599, 640, 791, 833, 989, 1032])
    for (let y = 25; y < 635; y += 16) {
      if (![48, 164, 310, 462, 603].some((v) => Math.abs(v - y) < 24) && rand() > 0.33)
        grove(x + rand() * 4, y, rand() * 4 + 3);
    }
  for (let y of [27, 69, 143, 186, 289, 331, 441, 483, 583, 624])
    for (let x = 43; x < 1038; x += 16) {
      if (![85, 255, 440, 620, 812, 1010].some((v) => Math.abs(v - x) < 24) && rand() > 0.37)
        grove(x, y + rand() * 4, rand() * 4 + 3);
    }
  a.push(`<g opacity=".85">${trees}</g>`);
  const parking = (x: number, y: number, w: number, h: number) => {
    a.push(rect(x, y, w, h, roof));
    for (let i = x + 3; i < x + w - 3; i += 7)
      a.push(path(`M${i} ${y + 2}v11M${i} ${y + h - 2}v-11`, foot, 1.5));
  };
  parking(833, 71, 148, 47);
  parking(285, 80, 124, 55);
  parking(857, 516, 98, 41);
  parking(663, 664, 129, 47);
  const building = (x: number, y: number, w: number, h: number, shape = 0) => {
    const d =
      shape === 0
        ? `M0 0h${w}v${h}h-${w}Z`
        : shape === 1
          ? `M0 0h${w}v20H22V${h}H0Z`
          : shape === 2
            ? `M0 0h${w}v${h}h-21V20H21V${h}H0Z`
            : `M0 0h${w}v${h}H0Z M16 16v${h - 32}h${w - 32}V16Z`;
    a.push(
      `<g transform="translate(${x} ${y})"><path d="${d}" transform="translate(3 5)" fill="${shade}" opacity=".8"/><path d="${d}" fill="${roof}" stroke="${wall}" stroke-width="1.4" stroke-linejoin="round"/>${path(`M3 3h${w - 6}`, foot, 2, 'opacity=".8"')}</g>`,
    );
  };
  const buildings = [
    [111, 72, 95, 61, 1],
    [179, 102, 40, 27],
    [468, 75, 48, 51, 1],
    [536, 74, 54, 48],
    [642, 76, 66, 44],
    [735, 75, 44, 60],
    [116, 204, 102, 60, 2],
    [145, 279, 51, 17],
    [286, 191, 45, 77, 1],
    [355, 200, 54, 74, 3],
    [665, 202, 102, 65, 3],
    [841, 188, 66, 59, 1],
    [926, 199, 36, 37],
    [112, 347, 38, 73],
    [174, 345, 45, 78, 2],
    [285, 345, 124, 31],
    [288, 395, 38, 38],
    [364, 394, 48, 35],
    [470, 342, 112, 70, 2],
    [504, 376, 47, 28],
    [650, 341, 56, 36],
    [753, 399, 36, 26],
    [112, 489, 121, 42, 1],
    [171, 551, 47, 25],
    [286, 489, 58, 50, 1],
    [372, 553, 36, 18],
    [472, 490, 37, 69],
    [536, 501, 48, 68, 2],
    [652, 498, 121, 21],
    [660, 546, 42, 28],
    [730, 543, 51, 29],
    [118, -74, 122, 35],
    [279, -91, 112, 53, 2],
    [519, -91, 48, 65],
    [652, -83, 65, 51, 1],
    [878, -83, 84, 41],
    [57, 664, 73, 44, 1],
    [323, 671, 71, 43],
    [416, 673, 110, 42, 1],
    [873, 667, 56, 51],
    [945, 682, 60, 31],
  ];
  buildings.forEach(([x, y, w, h, k]) => building(x, y, w, h, k));
  a.push(rect(837, 333, 146, 105, sport, 49), rect(845, 341, 130, 89, field, 44));
  for (let i = 1; i < 4; i++)
    a.push(
      `<rect x="${837 + i * 2}" y="${333 + i * 2}" width="${146 - i * 4}" height="${105 - i * 4}" rx="${49 - i * 2}" fill="none" stroke="${road}" stroke-width=".7" opacity=".65"/>`,
    );
  a.push(
    path("M863 355H957V416H863ZM910 355V416M863 370H880V402H863M957 370H940V402H957", foot, 1.6),
    `<circle cx="910" cy="385" r="12" fill="none" stroke="${foot}" stroke-width="1.5"/>`,
  );
  a.push(
    `<circle cx="531" cy="237" r="38" fill="${foot}"/><circle cx="531" cy="237" r="31" fill="${garden}"/><circle cx="531" cy="237" r="16" fill="${water}"/>`,
  );
  const roads = campus.edges
    .map(([u, v]) => `M${campus.nodes[u].x} ${campus.nodes[u].y}L${campus.nodes[v].x} ${campus.nodes[v].y}`)
    .join("");
  a.push(path(roads, edge, 22), path(roads, road, 19));
  for (const [x, y, t, r] of [
    [530, -28, "NORTH QUAD", 0],
    [525, 699, "RESIDENCE HALLS", 0],
    [724, 184, "FACULTY WALK", 0],
    [165, 302, "WEST ROAD", 0],
    [907, 453, "SPORTS GROUND", 0],
    [341, 158, "UNIVERSITY AVENUE", 0],
    [537, 318, "CENTRAL WALK", 0],
    [1018, 231, "EAST ROAD", 90],
    [84, 387, "SERVICE LANE", -90],
  ] as const) {
    a.push(
      `<text transform="translate(${x} ${y}) rotate(${r})" text-anchor="middle" font-family="Arial,sans-serif" font-weight="600" letter-spacing="1.2" fill="${dark ? "#879c95" : "#8b968f"}" font-size="${y < 0 || y > 660 ? 15 : 10}">${t}</text>`,
    );
  }
  a.push("</g></svg>");
  const result = "data:image/svg+xml," + encodeURIComponent(a.join(""));
  cache.set(dark, result);
  return result;
}
