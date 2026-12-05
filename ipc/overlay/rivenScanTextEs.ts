// Translates Spanish riven OCR text to canonical English stat phrases so the
// shared parser, grading and WFM lookup handle Spanish Warframe clients without
// touching the ONNX models.

const SPANISH_DIACRITIC_RE = /[\u00c0-\u024f]/;

// Official Spanish riven stat labels from Warframe's dict.es.json (diacritics
// folded, longest phrases first so compound stats match before base "dano").
const COMPOUND_ES_TO_EN: ReadonlyArray<[RegExp, string]> = Object.freeze([
  [
    /(?:\bde\s+)?probab[il1]{2,3}dad\s+de\s+contador\s+de\s+combo\s+adicional\b/gi,
    "Additional Combo Count Chance",
  ],
  [
    /(?:\bde\s+)?probab[il1]{2,3}dad\s+de\s+ganar\s+contador\s+de\s+combo\b/gi,
    "Chance to Gain Combo Count",
  ],
  [
    /(?:\bde\s+)?probab[il1]{2,3}dad\s+crit[il1]c[ao]\s+en\s+ataque\s+deslizante\b/gi,
    "Critical Chance for Slide Attack",
  ],
  [/(?:\bde\s+)?eficiencia\s+de\s+ataque\s+pesado\b/gi, "Heavy Attack Efficiency"],
  [/(?:\bde\s+)?dan[o0]\s+cuerpo\s+a\s+cuerpo\b/gi, "Melee Damage"],
  [/(?:\bde\s+)?capacidad\s+de(?:l)?\s+cargador\b/gi, "Magazine Capacity"],
  [/(?:\bde\s+)?veloc[il1]dad\s+de\s+proyect[il1]l\b/gi, "Projectile Speed"],
  [/(?:\bde\s+)?veloc[il1]dad\s+de\s+recarga\b/gi, "Reload Speed"],
  [/(?:\bde\s+)?veloc[il1]dad\s+de\s+ataque\b/gi, "Attack Speed"],
  [/(?:\bde\s+)?probab[il1]{2,3}dad\s+de\s+estado\b/gi, "Status Chance"],
  [/(?:\bde\s+)?probab[il1]{2,3}dad\s+crit[il1]c[ao]\b/gi, "Critical Chance"],
  [/(?:\bde\s+)?durac[il1]on\s+de\s+estado\b/gi, "Status Duration"],
  [/(?:\bde\s+)?durac[il1]on\s+de\s+combo\b/gi, "Combo Duration"],
  [/(?:\bde\s+)?cadencia\s+de\s+fuego\b/gi, "Fire Rate"],
  [/(?:\bde\s+)?dan[o0]\s+a\s+(?:los\s+)?infestad[o0]s\b/gi, "Damage to Infested"],
  [/(?:\bde\s+)?dan[o0]\s+a\s+(?:los\s+)?grineer\b/gi, "Damage to Grineer"],
  [/(?:\bde\s+)?dan[o0]\s+a\s+(?:los\s+)?corpus\b/gi, "Damage to Corpus"],
  [/(?:\bde\s+)?dan[o0]\s+(?:al\s+rematar|de\s+remate)\b/gi, "Finisher Damage"],
  [/(?:\bde\s+)?dan[o0]\s+crit[il1]c[ao]\b/gi, "Critical Damage"],
  [/(?:\bde\s+)?munic[il1]on\s+maxima\b/gi, "Ammo Maximum"],
  [/(?:\bde\s+)?combo\s+inicial\b/gi, "Initial Combo"],
  [/(?:\bde\s+)?retroceso(?:\s+de(?:l)?\s+arma)?\b/gi, "Weapon Recoil"],
]);

// Single-word stats require a leading value or Spanish "de " connector so riven
// titles are never rewritten. Elemental icons sit between "de " and the word.
const SINGLE_ES_TO_EN: ReadonlyArray<[string, string]> = Object.freeze([
  ["mult[il1]disparo", "Multishot"],
  ["electr[il1]cidad", "Electricity"],
  ["perforac[il1]on", "Puncture"],
  ["atravesar", "Punch Through"],
  ["cortante", "Slash"],
  ["impacto", "Impact"],
  ["alcance", "Range"],
  ["toxina", "Toxin"],
  ["calor", "Heat"],
  ["frio", "Cold"],
  ["dan[o0]", "Damage"],
  ["zoom", "Zoom"],
]);

const SINGLE_ES_RULES: ReadonlyArray<[RegExp, string]> = Object.freeze(
  SINGLE_ES_TO_EN.flatMap(
    ([pattern, english]): Array<[RegExp, string]> => [
      [
        new RegExp(
          String.raw`((?:[+\-\u2013]\s*|\bx\s*|[<\u2039]\s*)\d[\d.,]*\s*%?\s*)(?:de\s+)?(?:(?:[^\w\s%+\-\u2013]{1,2}|[A-Za-z0-9])\s+)?(?:${pattern})\b`,
          "gi",
        ),
        `$1${english}`,
      ],
      // Also catch orphan stat lines whose value sits on the line above ("+90%\nde calor").
      [
        new RegExp(
          String.raw`(^|\n)\s*de\s+(?:(?:[^\w\s%+\-\u2013]{1,2}|[A-Za-z0-9])\s+)?(?:${pattern})\b`,
          "gi",
        ),
        `$1${english}`,
      ],
    ],
  ),
);

// Wrapped Spanish stat lines split frequently; allow 1-2 leading noise chars on
// the continuation line (e.g. PaddleOCR reading "critica" as "Mcritica").
const SPANISH_WRAP_JOINS: ReadonlyArray<[RegExp, string]> = Object.freeze([
  [/\b(dan[o0]\s+a\s+los)\s*\n+\s*[^a-z\n]{0,2}(infestad[o0]s|grineer|corpus)\b/gi, "$1 $2"],
  [
    /\b(dan[o0])\s*\n+\s*[^a-z\n]{0,2}(a\s+(?:los\s+)?(?:infestad[o0]s|grineer|corpus)|crit[il1]c[ao]|cuerpo\s+a\s+cuerpo|al\s+rematar|de\s+remate)\b/gi,
    "$1 $2",
  ],
  [
    /\b(dan[o0]\s+a)\s*\n+\s*[^a-z\n]{0,2}(los\s+(?:infestad[o0]s|grineer|corpus)|infestad[o0]s|grineer|corpus)\b/gi,
    "$1 $2",
  ],
  [/\b(dan[o0]\s+cuerpo)\s*\n+\s*[^a-z\n]{0,2}(a\s+cuerpo)\b/gi, "$1 $2"],
  [/\b(cuerpo\s+a)\s*\n+\s*[^a-z\n]{0,2}(cuerpo)\b/gi, "$1 $2"],
  [/\b(dan[o0]\s+al)\s*\n+\s*[^a-z\n]{0,2}(rematar)\b/gi, "$1 $2"],
  [
    /\b(probab[il1]{2,3}dad)\s*\n+\s*(?:[^a-z\n]{0,2}|[A-Z])?(crit[il1]c[ao](?:\s+en\s+ataque\s+deslizante)?|de\s+(?:estado|ganar|contador))\b/gi,
    "$1 $2",
  ],
  [
    /\b(probab[il1]{2,3}dad\s+de)\s*\n+\s*[^a-z\n]{0,2}(estado|ganar\s+contador\s+de\s+combo|ganar|contador\s+de\s+combo\s+adicional|contador)\b/gi,
    "$1 $2",
  ],
  [
    /\b(probab[il1]{2,3}dad\s+crit[il1]c[ao])\s*\n+\s*[^a-z\n]{0,2}(en\s+ataque\s+deslizante|en\s+ataque)\b/gi,
    "$1 $2",
  ],
  [/\b(en\s+ataque)\s*\n+\s*[^a-z\n]{0,2}(deslizante)\b/gi, "$1 $2"],
  [/\b(veloc[il1]dad)\s*\n+\s*[^a-z\n]{0,2}(de\s+(?:recarga|ataque|proyect[il1]l))\b/gi, "$1 $2"],
  [/\b(veloc[il1]dad\s+de)\s*\n+\s*[^a-z\n]{0,2}(recarga|ataque|proyect[il1]l)\b/gi, "$1 $2"],
  [/\b(cadencia)\s*\n+\s*[^a-z\n]{0,2}(de\s+fuego)\b/gi, "$1 $2"],
  [/\b(cadencia\s+de)\s*\n+\s*[^a-z\n]{0,2}(fuego)\b/gi, "$1 $2"],
  [/\b(capacidad)\s*\n+\s*[^a-z\n]{0,2}(de(?:l)?\s+cargador)\b/gi, "$1 $2"],
  [/\b(capacidad\s+de(?:l)?)\s*\n+\s*[^a-z\n]{0,2}(cargador)\b/gi, "$1 $2"],
  [/\b(durac[il1]on)\s*\n+\s*[^a-z\n]{0,2}(de\s+(?:estado|combo))\b/gi, "$1 $2"],
  [/\b(durac[il1]on\s+de)\s*\n+\s*[^a-z\n]{0,2}(estado|combo)\b/gi, "$1 $2"],
  [/\b(munic[il1]on)\s*\n+\s*[^a-z\n]{0,2}(maxima)\b/gi, "$1 $2"],
  [/\b(combo)\s*\n+\s*[^a-z\n]{0,2}(inicial)\b/gi, "$1 $2"],
  [/\b(eficiencia)\s*\n+\s*[^a-z\n]{0,2}(de\s+ataque\s+pesado|de\s+ataque)\b/gi, "$1 $2"],
  [/\b(eficiencia\s+de)\s*\n+\s*[^a-z\n]{0,2}(ataque\s+pesado|ataque)\b/gi, "$1 $2"],
  [/\b(ataque)\s*\n+\s*[^a-z\n]{0,2}(pesado)\b/gi, "$1 $2"],
  [/\b(de\s+ganar)\s*\n+\s*[^a-z\n]{0,2}(contador\s+de\s+combo|contador)\b/gi, "$1 $2"],
  [/\b(ganar\s+contador)\s*\n+\s*[^a-z\n]{0,2}(de\s+combo)\b/gi, "$1 $2"],
  [/\b(contador\s+de)\s*\n+\s*[^a-z\n]{0,2}(combo(?:\s+adicional)?)\b/gi, "$1 $2"],
  [/\b(contador\s+de\s+combo)\s*\n+\s*[^a-z\n]{0,2}(adicional)\b/gi, "$1 $2"],
  [
    /\b(de)\s*\n+\s*[^a-z\n]{0,2}(mult[il1]disparo|electr[il1]cidad|perforac[il1]on|atravesar|cortante|impacto|alcance|toxina|calor|frio|dan[o0]|zoom)\b/gi,
    "$1 $2",
  ],
]);

// Spanish qualifier parentheticals: "(x2 para arcos)", "(x2 para ataques pesados)".
const SPANISH_QUALIFIER_PATTERNS: ReadonlyArray<RegExp> = Object.freeze([
  /\(\s*x\d+\s*p[a-z]{0,4}\s*(?:\n+\s*)?ataques?\s*(?:\n+\s*)?pesad[a-z]*\s*\)?/gi,
  /\(\s*x\d+\s*p[a-z]{0,4}\s*(?:\n+\s*)?arc[a-z]*\s*\)?/gi,
  /\(\s*x\d+\s*para\s*$/gim,
  /\bx\d+\s*para\s+(?:arcos?|ataques?\s+pesados?)\b/gi,
]);

// Quick gate so purely English cards skip all Spanish regex passes.
const SPANISH_HINT_RE =
  /\b(?:dan[o0]|probab[il1]{2,3}dad|veloc[il1]dad|cadencia|capacidad|durac[il1]on|munic[il1]on|mult[il1]disparo|electr[il1]cidad|perforac[il1]on|atravesar|cortante|impacto|alcance|toxina|calor|frio|eficiencia|rematar|deslizante|retroceso|infestad[o0]s|de\s+zoom|de\s+combo|para\s+(?:arcos|ataques))\b/i;

function foldSpanishDiacritics(text: string): string {
  if (!SPANISH_DIACRITIC_RE.test(text)) return text;
  return text.normalize("NFD").replace(/\p{M}/gu, "");
}

/** True when a line is a clipped Spanish qualifier like "(x2 para arcos)". */
export function isSpanishQualifierLine(line: string): boolean {
  return /\bx\d+\s*para\b/i.test(line) && !/[+\-\u2013]\s*\d/.test(line);
}

/** Translates Spanish riven OCR text into canonical English stat phrases. */
export function translateSpanishRivenText(raw: string): string {
  const folded = foldSpanishDiacritics(raw);
  if (!SPANISH_HINT_RE.test(folded)) return raw;

  let text = folded;

  for (const pattern of SPANISH_QUALIFIER_PATTERNS) {
    text = text.replace(pattern, "");
  }

  // Multiple passes let 3-line splits collapse step by step.
  for (let pass = 0; pass < 3; pass += 1) {
    let changed = false;
    for (const [pattern, replacement] of SPANISH_WRAP_JOINS) {
      const next = text.replace(pattern, replacement);
      if (next !== text) {
        text = next;
        changed = true;
      }
    }
    if (!changed) break;
  }

  for (const [pattern, replacement] of COMPOUND_ES_TO_EN) {
    text = text.replace(pattern, replacement);
  }

  for (const [pattern, replacement] of SINGLE_ES_RULES) {
    text = text.replace(pattern, replacement);
  }

  // Recover faction-only tail when the leading "de dano a los" was garbled.
  text = text.replace(/\b(a\s+los\s+)?infestad[o0]s\b/gi, "Infested");

  return text;
}
