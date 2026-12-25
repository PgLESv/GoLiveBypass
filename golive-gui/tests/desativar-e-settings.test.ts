import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";
import { afterEach, describe, expect, it } from "vitest";

const mainPath = path.resolve(process.cwd(), "electron/main.ts");
const mainFile = ts.createSourceFile(mainPath, fs.readFileSync(mainPath, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);

// Executa as funcoes reais do main.ts: conferir so o texto deixava passar o botao preso.
function carregar(nomes: string[], contexto: Record<string, unknown>) {
  const fontes = nomes.map((nome) => {
    const fn = mainFile.statements.find((s): s is ts.FunctionDeclaration => ts.isFunctionDeclaration(s) && s.name?.text === nome);
    if (!fn) throw new Error(`${nome} nao encontrado no main.ts`);
    return fn.getText(mainFile);
  });
  vm.createContext(contexto);
  vm.runInContext(ts.transpileModule(fontes.join("\n"), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, contexto);
  return contexto as any;
}

function carregarHandlerDesativar(contexto: any): () => Promise<void> {
  let fonte = "";
  const visitar = (node: ts.Node) => {
    if (ts.isCallExpression(node) && node.arguments[0]?.getText(mainFile) === '"deactivate"') fonte = node.arguments[1].getText(mainFile);
    ts.forEachChild(node, visitar);
  };
  visitar(mainFile);
  return vm.runInContext(ts.transpileModule(`(${fonte})`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, contexto);
}

function ambiente(extra: Record<string, unknown> = {}) {
  const preferencias: boolean[] = [];
  const main = carregar(["deactivateAll"], {
    IS_WINDOWS: true, IS_LINUX: false, isMac: false,
    windowsRouteStarted: true, windowsRouteGeneration: 0, windowsRouteState: "active",
    stopProtonFailoverMonitor() {}, pararWgStatsWatchdog() {}, stopWindowsRouteWatchdog() {}, clearSessionMarker() {},
    cancelStartupBypassRestore() {}, updateSharedSettings: () => true, refreshTray: async () => {},
    persistBypassEnabled: (ligado: boolean) => preferencias.push(ligado),
    isWireSockActiveAsync: async () => true, getDiscordInstallsAsync: async () => [{}],
    withWireSockLifecycle: async (_nome: string, operacao: () => Promise<unknown>) => operacao(),
    killDiscord: async () => {},
    recoverWireSockNetwork: async () => ({ ok: true, residual: [] }),
    startDiscordAndConfirm: async () => true,
    ...extra,
  });
  return { main, preferencias, desativar: carregarHandlerDesativar(main) };
}

describe("desativar", () => {
  it.each([
    ["tudo certo", {}, "inactive", false],
    ["Discord nao reabre", { startDiscordAndConfirm: async () => false }, "inactive", true],
    ["Discord nao fecha", { killDiscord: async () => { throw new Error("nao fechou"); } }, "recovery_required", true],
    ["rede nao volta", { recoverWireSockNetwork: async () => ({ ok: false, residual: ["processo"] }) }, "recovery_required", true],
  ])("%s: o estado nunca fica em 'preparing' e a escolha e gravada", async (_caso, extra, estado, falha) => {
    const { main, preferencias, desativar } = ambiente(extra);
    if (falha) await expect(desativar()).rejects.toBeTruthy();
    else await desativar();
    expect(main.windowsRouteState).toBe(estado);
    expect(preferencias).toEqual([false]);
  });
});

describe("gravacao do settings.json", () => {
  const dirs: string[] = [];
  afterEach(() => dirs.splice(0).forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })));

  function preparar(conteudo: string | null, fsExtra: Record<string, unknown> = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "glb-settings-"));
    dirs.push(dir);
    const file = path.join(dir, "settings.json");
    if (conteudo !== null) fs.writeFileSync(file, conteudo);
    const main = carregar(["settingsParaGravar", "updateSharedSettings"], {
      fs: { ...fs, ...fsExtra }, path, settingsDir: () => dir, console: { error() {} }, logger: { warn() {}, error() {} },
    });
    return { main, file };
  }

  it("sem arquivo, cria; com arquivo valido, preserva o resto", () => {
    const { main, file } = preparar(null);
    expect(main.updateSharedSettings({ protonCountry: "US" })).toBe(true);
    expect(main.updateSharedSettings({ autoUpdate: false })).toBe(true);
    expect(JSON.parse(fs.readFileSync(file, "utf8"))).toMatchObject({ protonCountry: "US", autoUpdate: false });
  });

  it("arquivo invalido e guardado antes de ser regravado", () => {
    const invalido = '{"protonUsername":"conta",}';
    const { main, file } = preparar(invalido);
    expect(main.updateSharedSettings({ autoUpdate: false })).toBe(true);
    expect(fs.readFileSync(`${file}.corrompido`, "utf8")).toBe(invalido);
  });

  it("arquivo bloqueado nao e sobrescrito", () => {
    const { main, file } = preparar('{"protonUsername":"conta"}', {
      readFileSync() { throw Object.assign(new Error("em uso"), { code: "EBUSY" }); },
    });
    expect(main.updateSharedSettings({ autoUpdate: false })).toBe(false);
    expect(fs.readFileSync(file, "utf8")).toBe('{"protonUsername":"conta"}');
  });
});
