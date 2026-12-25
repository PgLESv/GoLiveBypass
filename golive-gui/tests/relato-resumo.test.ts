import { describe, expect, it } from "vitest";
import { descreverFalhaDaTela, resultadoDaOperacao } from "../electron/relato-resumo";

describe("resultadoDaOperacao", () => {
  it("falha pelo valor vira erro, cancelamento vira cancelado, o resto ok", () => {
    expect(resultadoDaOperacao({ success: false, error: "Nenhuma conta ProtonVPN conectada." })).toBe("erro");
    expect(resultadoDaOperacao({ ok: false, residual: ["dns"] })).toBe("erro");
    expect(resultadoDaOperacao({ success: false, cancelled: true })).toBe("cancelado");
    expect(resultadoDaOperacao({ success: true })).toBe("ok");
    expect(resultadoDaOperacao(undefined)).toBe("ok");
    expect(resultadoDaOperacao("texto")).toBe("ok");
  });
});

describe("descreverFalhaDaTela", () => {
  it("le a mensagem de { success: false } e de excecao, e ignora sucesso", () => {
    expect(descreverFalhaDaTela({ success: false, code: "CAPTCHA_INVALID", message: "A verificação expirou." }))
      .toEqual({ codigo: "CAPTCHA_INVALID", mensagem: "A verificação expirou." });
    expect(descreverFalhaDaTela(new Error("Falha ao ativar"))).toEqual({ mensagem: "Falha ao ativar" });
    expect(descreverFalhaDaTela({ success: true, message: "ok" })).toBeNull();
    expect(descreverFalhaDaTela({ success: false })).toBeNull();
    expect(descreverFalhaDaTela(undefined)).toBeNull();
  });

  it("cancelamento nao vira erro exibido e codigo numerico nao se perde", () => {
    expect(descreverFalhaDaTela({ success: false, cancelled: true, error: "Teste cancelado." })).toBeNull();
    expect(descreverFalhaDaTela({ success: false, canceled: true, message: "Operacao cancelada." })).toBeNull();
    expect(descreverFalhaDaTela({ success: false, code: 1632, message: "Falha do Windows." }))
      .toEqual({ codigo: "1632", mensagem: "Falha do Windows." });
  });
});
