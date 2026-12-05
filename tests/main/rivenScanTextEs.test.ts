import { describe, expect, it } from "vitest";

import {
  looksLikeWholeStatLine,
  parseRivenStats,
  type RivenParseDiagnostics,
} from "../../ipc/overlay/rivenScanText";
import { statNameToTag } from "../../services/rivenData";

describe("parseRivenStats (Spanish Warframe OCR)", () => {
  it("parses the real Javlok Visi-acriada PaddleOCR dump with wrapped lines and noise", () => {
    const raw = [
      "Javlok Visi-acriada",
      "x1.49 de dano a los",
      "infestados",
      "+137.2% de dano critico",
      "+198.5% de dano",
      "-133.9% de probabilidad",
      "Mcritica",
    ].join("\n");

    const diag: RivenParseDiagnostics = { droppedLines: [] };
    const stats = parseRivenStats(raw, diag);

    expect(diag.titleSeen).toBe(true);
    expect(diag.droppedLines).toEqual([]);
    expect(stats).toEqual([
      { name: "Damage to Infested", positive: true, value: 1.49, multiplier: true },
      { name: "Critical Damage", positive: true, value: 137.2 },
      { name: "Damage", positive: true, value: 198.5 },
      { name: "Critical Chance", positive: false, value: 133.9 },
    ]);
  });

  it("parses all official dict.es.json riven stats and maps every one to a valid upgrade tag", () => {
    const cases: Array<[string, string, number, boolean, boolean?]> = [
      ["+120.5% de perforación", "Puncture", 120.5, true],
      ["+150.2% de probabilidad crítica", "Critical Chance", 150.2, true],
      ["+118.4% de daño crítico", "Critical Damage", 118.4, true],
      ["+92.3% de electricidad", "Electricity", 92.3, true],
      ["+91.1% de calor", "Heat", 91.1, true],
      ["+61.5% de cadencia de fuego (x2 para arcos)", "Fire Rate", 61.5, true],
      ["+58.2 % de cadencia de fuego", "Fire Rate", 58.2, true],
      ["+89.4% de frío", "Cold", 89.4, true],
      ["+114.8% de impacto", "Impact", 114.8, true],
      ["+99.6% de duración de estado", "Status Duration", 99.6, true],
      ["+119.0% de cortante", "Slash", 119, true],
      ["+94.7% de probabilidad de estado", "Status Chance", 94.7, true],
      ["+87.9% de toxina", "Toxin", 87.9, true],
      ["+49.5% de munición máxima", "Ammo Maximum", 49.5, true],
      ["+51.2% de capacidad de cargador", "Magazine Capacity", 51.2, true],
      ["+165.8% de daño", "Damage", 165.8, true],
      ["+95.4% de multidisparo", "Multishot", 95.4, true],
      ["+88.7% de velocidad de proyectil", "Projectile Speed", 88.7, true],
      ["+2.6 de atravesar", "Punch Through", 2.6, true],
      ["+50.3% de velocidad de recarga", "Reload Speed", 50.3, true],
      ["x1.45 de daño a los corpus", "Damage to Corpus", 1.45, true, true],
      ["x1.48 de daño a los grineer", "Damage to Grineer", 1.48, true, true],
      ["x0.78 de daño a los infestados", "Damage to Infested", 0.78, false, true],
      ["+64.2% de zoom", "Zoom", 64.2, true],
      ["+172.5 % de daño cuerpo a cuerpo", "Melee Damage", 172.5, true],
      ["+180.1% de probabilidad crítica (x2 para ataques pesados)", "Critical Chance", 180.1, true],
      ["+56.3% de velocidad de ataque", "Attack Speed", 56.3, true],
      ["+7.8s duración de combo", "Combo Duration", 7.8, true],
      [
        "+98.4% de probabilidad crítica en ataque deslizante",
        "Critical Chance for Slide Attack",
        98.4,
        true,
      ],
      ["+2.1 de alcance", "Range", 2.1, true],
      ["+122.7% de daño al rematar", "Finisher Damage", 122.7, true],
      ["+45.6 % de eficiencia de ataque pesado", "Heavy Attack Efficiency", 45.6, true],
      ["+24 de combo inicial", "Initial Combo", 24, true],
      [
        "+82.1% de probabilidad de ganar contador de combo",
        "Chance to Gain Combo Count",
        82.1,
        true,
      ],
      [
        "+74.9 % de probabilidad de contador de combo adicional",
        "Additional Combo Count Chance",
        74.9,
        true,
      ],
    ];

    for (const [line, expectedName, expectedValue, expectedPositive, expectedMult] of cases) {
      const stats = parseRivenStats(`Torid Crita-visitis\n${line}`);
      expect(stats, `failed on: ${line}`).toHaveLength(1);
      expect(stats[0]).toMatchObject({
        name: expectedName,
        value: expectedValue,
        positive: expectedPositive,
        ...(expectedMult ? { multiplier: true } : {}),
      });
      expect(statNameToTag(stats[0].name), `no tag for ${stats[0].name}`).not.toBeNull();
    }
  });

  it("inverts polarity for Spanish Weapon Recoil (retroceso)", () => {
    const buff = parseRivenStats("Phenmor Vexi-zeticon\n-45.2% retroceso");
    expect(buff).toEqual([
      { name: "Weapon Recoil", positive: true, displayPositive: false, value: 45.2 },
    ]);

    const curse = parseRivenStats("Phenmor Vexi-zeticon\n+38.6% retroceso");
    expect(curse).toEqual([
      { name: "Weapon Recoil", positive: false, displayPositive: true, value: 38.6 },
    ]);
  });

  it("joins multi-line wrapped Spanish stats and strips wrapped qualifiers", () => {
    const raw = [
      "Glaive Locti-croniata",
      "+190.4% de probabilidad",
      "critica (x2 para ataques",
      "pesados)",
      "+155.2 % de dano cuerpo",
      "a cuerpo",
      "+71.8 % de probabilidad de",
      "contador de combo",
      "adicional",
      "-48.1% de velocidad de",
      "ataque",
    ].join("\n");

    const diag: RivenParseDiagnostics = { droppedLines: [] };
    const stats = parseRivenStats(raw, diag);

    expect(diag.droppedLines).toEqual([]);
    expect(stats).toEqual([
      { name: "Critical Chance", positive: true, value: 190.4 },
      { name: "Melee Damage", positive: true, value: 155.2 },
      { name: "Additional Combo Count Chance", positive: true, value: 71.8 },
      { name: "Attack Speed", positive: false, value: 48.1 },
    ]);
  });

  it("handles elemental icon artifacts and orphan value lines in Spanish", () => {
    const raw = [
      "Ignis Vexi-ignican",
      "+90.5% de O calor",
      "+88.1% de Q toxina",
      "+105.0%",
      "de multidisparo",
      "-25.4% de capacidad del",
      "cargador",
    ].join("\n");

    const stats = parseRivenStats(raw);
    expect(stats).toEqual([
      { name: "Heat", positive: true, value: 90.5 },
      { name: "Toxin", positive: true, value: 88.1 },
      { name: "Multishot", positive: true, value: 105 },
      { name: "Magazine Capacity", positive: false, value: 25.4 },
    ]);
  });

  it("ignores clipped Spanish qualifiers in looksLikeWholeStatLine", () => {
    expect(looksLikeWholeStatLine("(x2 para arcos)")).toBe(false);
    expect(looksLikeWholeStatLine("x2 para ataques pesados)")).toBe(false);
  });
});
