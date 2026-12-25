import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { wireSockCleanupScript, wireSockDirectScript, wireSockServiceScript } from "../electron/wiresock-service";

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })));

// Funcoes tem precedencia sobre cmdlets: a limpeza real roda sem tocar no WireSock nem na rede.
function runCleanup(processes: string, disable: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "glb-adapter-"));
  dirs.push(dir);
  const result = path.join(dir, "result.json");
  const calls = path.join(dir, "calls.txt");
  const stubs = `
function Get-CimInstance { param($ClassName, $Filter, $ErrorAction) if ($ClassName -eq 'Win32_Process') { ${processes} } }
function Stop-Process { throw 'nao deveria parar nada' }
function Get-NetAdapter { param($InterfaceDescription, $ErrorAction) [PSCustomObject]@{ Status='Disconnected' }; [PSCustomObject]@{ Status='Disabled' } }
function Disable-NetAdapter { param([Parameter(ValueFromPipeline=$true)]$InputObject, [switch]$Confirm) process { Add-Content -LiteralPath '${calls}' $InputObject.Status; ${disable} } }
`;
  const file = path.join(dir, "cleanup.ps1");
  fs.writeFileSync(file, "\uFEFF" + stubs + wireSockCleanupScript("C:\\golive\\wiresock-discord.conf", result).slice(1));
  try {
    execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", file], { stdio: "ignore" });
  } catch { /* limpeza recusada sai com 1 */ }
  return {
    result: JSON.parse(fs.readFileSync(result, "utf8")),
    calls: fs.existsSync(calls) ? fs.readFileSync(calls, "utf8").trim().split(/\r?\n/) : [],
  };
}

describe("adaptador virtual do WireSock", () => {
  it("e reabilitado antes de o cliente ou o servico iniciar", () => {
    const direct = wireSockDirectScript("C:\\ws.exe", "C:\\a.conf", "C:\\r.txt");
    const service = wireSockServiceScript("C:\\ws.exe", "C:\\a.conf");
    expect(direct.indexOf("Enable-NetAdapter")).toBeGreaterThan(0);
    expect(direct.indexOf("Enable-NetAdapter")).toBeLessThan(direct.indexOf("$child = Start-Process"));
    expect(service.indexOf("Enable-NetAdapter")).toBeGreaterThan(0);
    expect(service.indexOf("Enable-NetAdapter")).toBeLessThan(service.indexOf("Start-Service -Name"));
  });

  it.skipIf(process.platform !== "win32")("e desabilitado depois da parada, so se estava ligado", () => {
    const { result, calls } = runCleanup("", "");
    expect(result).toMatchObject({ stopped: true, adapterDisabled: true });
    expect(calls).toEqual(["Disconnected"]);
  }, 30_000);

  it.skipIf(process.platform !== "win32")("falha ao desabilitar nao vira falha da parada", () => {
    const { result, calls } = runCleanup("", "throw 'negado'");
    expect(result).toMatchObject({ stopped: true, adapterDisabled: false, residual: [] });
    expect(calls).toEqual(["Disconnected"]);
  }, 30_000);

  it.skipIf(process.platform !== "win32")("nao e tocado quando o WireSock ativo e de outro app", () => {
    const { result, calls } = runCleanup("[PSCustomObject]@{ ProcessId=7; CommandLine='wiresock-client.exe run -config C:\\outro.conf' }", "");
    expect(result.stopped).toBe(false);
    expect(calls).toEqual([]);
  }, 30_000);

  // O script inteiro da ativacao, com um cliente falso que morre sozinho logo depois de subir.
  it.skipIf(process.platform !== "win32").each([
    ["sem substituto, o adaptador e desligado", "", ["Disconnected"]],
    ["com outro WireSock no lugar, nao e tocado", "[PSCustomObject]@{ Id=9 }", []],
  ])("tunel que cai sozinho: %s", (_caso, outro, esperado) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "glb-adapter-"));
    dirs.push(dir);
    const calls = path.join(dir, "calls.txt");
    const file = path.join(dir, "ativar.ps1");
    const stubs = `
function Get-CimInstance {}
function Start-Sleep {}
function Stop-Process { throw 'nao deveria parar nada' }
function Get-Process { param($Name, $Id, $ErrorAction) if ($Name) { ${outro} } else { 'app aberto' } }
function Get-NetAdapter { param($InterfaceDescription, $ErrorAction) [PSCustomObject]@{ Status='Disconnected' } }
function Disable-NetAdapter { param([Parameter(ValueFromPipeline=$true)]$InputObject, [switch]$Confirm) process { Add-Content -LiteralPath '${calls}' $InputObject.Status } }
# Sem este stub o PowerShell carrega o modulo NetAdapter real por cima dos outros.
function Enable-NetAdapter { param([Parameter(ValueFromPipeline=$true)]$InputObject, [switch]$Confirm) process {} }
function Start-Process { $c = [PSCustomObject]@{ Id=7; Handle=1; HasExited=$false; n=0 }; $c | Add-Member ScriptMethod Refresh { $this.n++; $this.HasExited = $this.n -ge 3 }; $c }
`;
    fs.writeFileSync(file, "\uFEFF" + stubs + wireSockDirectScript("C:\\ws.exe", "C:\\a.conf", path.join(dir, "r.txt"), { guiPid: 1, stopFlagPath: path.join(dir, "stop.flag") }).slice(1));
    execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", file], { stdio: "ignore" });
    expect(fs.readFileSync(path.join(dir, "r.txt"), "utf8")).toContain("DIRECT_RUNNING: pid=7");
    expect(fs.existsSync(calls) ? fs.readFileSync(calls, "utf8").trim().split(/\r?\n/) : []).toEqual(esperado);
  }, 30_000);
});
