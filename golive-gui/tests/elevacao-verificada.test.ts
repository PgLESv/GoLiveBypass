import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { elevatedPowerShellFileArgs } from "../electron/wiresock-service";

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })));

const decodificar = (args: string[]) => Buffer.from(args[args.length - 1], "base64").toString("utf16le");

// Executa o wrapper real, so sem o RunAs, para o teste nao abrir o pedido de administrador.
function executar(args: string[]) {
  const semUac = decodificar(args).replace(" -Verb RunAs", "").replace("$launch.Verb = 'RunAs'", "");
  return spawnSync("powershell.exe", [...args.slice(0, -1), Buffer.from(semUac, "utf16le").toString("base64")], { encoding: "utf8", windowsHide: true });
}

function preparar(corpo: (saida: string) => string) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), "glb-elevacao-"));
  dirs.push(raiz);
  const dir = path.join(raiz, "João d'Ávila");
  fs.mkdirSync(dir);
  const saida = path.join(dir, "saida.txt");
  const script = `\uFEFF${corpo(saida.replace(/'/g, "''"))}`;
  const arquivo = path.join(dir, "worker.ps1");
  fs.writeFileSync(arquivo, script, "utf8");
  return { arquivo, script, saida };
}

describe("script elevado verificado", () => {
  it("cabe na linha de comando e nao depende de -File", () => {
    const args = elevatedPowerShellFileArgs("C:\\t\\worker.ps1", "x".repeat(50_000));
    expect(args[args.length - 1].length).toBeLessThan(8_000);
    expect(decodificar(args)).toContain("-Verb RunAs");
    expect(decodificar(args)).not.toContain("-File");
  });

  it("recusa caminho que quebraria as aspas", () => {
    expect(() => elevatedPowerShellFileArgs('C:\\t\\a".ps1', "x")).toThrow(/inválido/);
    expect(() => elevatedPowerShellFileArgs("C:\\t\\a.ps1", "x", 'C:\\t\\r".txt')).toThrow(/inválido/);
  });

  const win = it.skipIf(process.platform !== "win32");

  win("roda o script gravado, com acentos no caminho, e devolve o codigo de saida dele", () => {
    const { arquivo, script, saida } = preparar((s) => `function F { [IO.File]::WriteAllText('${s}', 'ação') ; exit 7 }\nF`);
    expect(executar(elevatedPowerShellFileArgs(arquivo, script)).status).toBe(7);
    expect(fs.readFileSync(saida, "utf8")).toBe("ação");
  }, 30_000);

  win("erro nao tratado no script vira codigo 1", () => {
    const { arquivo, script } = preparar(() => "$ErrorActionPreference='Stop'\nthrow 'falhou'");
    expect(executar(elevatedPowerShellFileArgs(arquivo, script)).status).toBe(1);
  }, 30_000);

  win("modo com resultado: espera o arquivo e devolve o codigo dele", () => {
    const { arquivo, script, saida } = preparar((s) => `[IO.File]::WriteAllText('${s}', "0\`nDIRECT_RUNNING: pid=1")`);
    expect(executar(elevatedPowerShellFileArgs(arquivo, script, saida)).status).toBe(0);
  }, 30_000);

  win("script trocado depois de gravado nao roda", () => {
    const { arquivo, script, saida } = preparar(() => "exit 0");
    fs.writeFileSync(arquivo, `[IO.File]::WriteAllText('${saida.replace(/'/g, "''")}', 'invadido')`);
    expect(executar(elevatedPowerShellFileArgs(arquivo, script)).status).toBe(1);
    expect(fs.existsSync(saida)).toBe(false);
  }, 30_000);
});
