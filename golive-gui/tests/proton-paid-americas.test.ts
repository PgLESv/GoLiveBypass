import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { automaticCountries, disabledRegions, PAID_AUTO_COUNTRIES, planOrLastConfirmed, PROTON_REGIONS, savedDisabledRegions } from "../electron/proton";
import { automaticCountries as pluginAutomaticCountries, PAID_AUTO_COUNTRIES as PLUGIN_PAID_AUTO_COUNTRIES } from "../../goLiveBypass/vpn-proton";

describe("busca automática de conta paga restrita às Américas", () => {
  it("conta paga sem país mede só as Américas, sem Brasil", () => {
    expect(automaticCountries({ freeOnly: false })).toBe(PAID_AUTO_COUNTRIES);
    expect(PAID_AUTO_COUNTRIES.split(",")).toContain("US");
    expect(PAID_AUTO_COUNTRIES.split(",")).not.toContain("BR");
  });

  it("país escolhido e conta grátis não mudam", () => {
    expect(automaticCountries({ freeOnly: false, countries: " NL " })).toBe("NL");
    expect(automaticCountries({ freeOnly: true })).toBe("");
    expect(automaticCountries({})).toBe("");
  });

  it("plugin usa a mesma regra e lista", () => {
    expect(PLUGIN_PAID_AUTO_COUNTRIES).toBe(PAID_AUTO_COUNTRIES);
    expect(pluginAutomaticCountries({ freeOnly: false })).toBe(PAID_AUTO_COUNTRIES);
    expect(pluginAutomaticCountries({ freeOnly: false, country: "DE" })).toBe("DE");
  });
});

describe("regiões desligadas pelo usuário", () => {
  const semAsia = ["asia-oceania"];

  it("valem para conta grátis, paga e com plano não confirmado", () => {
    for (const freeOnly of [true, false, undefined]) {
      const countries = automaticCountries({ freeOnly, disabledRegions: semAsia }).split(",");
      expect(countries).not.toContain("JP");
      expect(countries).toEqual(expect.arrayContaining(["US", "AR", "NL"]));
    }
  });

  it("todas ligadas libera o mundo e país escolhido prevalece", () => {
    expect(automaticCountries({ freeOnly: false, disabledRegions: [] })).toBe("");
    expect(automaticCountries({ freeOnly: false, disabledRegions: semAsia, countries: "JP" })).toBe("JP");
  });

  it("valor inválido ou todas desligadas não vira escolha salva", () => {
    expect(savedDisabledRegions("europe")).toBeUndefined();
    expect(savedDisabledRegions(Object.keys(PROTON_REGIONS))).toBeUndefined();
    expect(savedDisabledRegions(["europe", "marte"])).toEqual(["europe"]);
    expect(disabledRegions(undefined, true)).toEqual(["europe", "asia-oceania", "africa-middle-east"]);
    expect(disabledRegions(undefined, false)).toEqual([]);
  });

  it("cada país da Proton está em exatamente uma região", () => {
    const mapped = Object.values(PROTON_REGIONS).join(",").split(",");
    expect(new Set(mapped).size).toBe(mapped.length);
    const source = fs.readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
    const all = source.split("PROTON_ALL_COUNTRIES: string[] = [")[1].split("]")[0].match(/[A-Z]{2}/g)!;
    expect(all.filter((code) => !mapped.includes(code))).toEqual([]);
    expect(PAID_AUTO_COUNTRIES.split(",").filter((code) => !mapped.includes(code))).toEqual([]);
  });

  it("a tela tem uma chave por região", () => {
    const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
    expect([...html.matchAll(/data-region="([^"]+)"/g)].map((match) => match[1])).toEqual(Object.keys(PROTON_REGIONS));
  });
});

describe("consulta de plano que falha", () => {
  const unknown = { success: false, status: "unknown" as const };
  const saved = { protonUsername: "User", protonIsPaid: true, protonTier: 2, protonPlanTitle: "Proton Family" };

  it("mantém a conta paga já confirmada", () => {
    expect(planOrLastConfirmed(unknown, "user", saved)).toMatchObject({ status: "premium", maxTier: 2 });
  });

  it("não promove conta grátis, outra conta nem resposta confirmada", () => {
    expect(planOrLastConfirmed(unknown, "user", { ...saved, protonIsPaid: false })).toBe(unknown);
    expect(planOrLastConfirmed(unknown, "outra", saved)).toBe(unknown);
    const free = { success: true, status: "free" as const, maxTier: 0 };
    expect(planOrLastConfirmed(free, "user", saved)).toBe(free);
  });
});
