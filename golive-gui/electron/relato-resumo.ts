// Traduz o resultado das operacoes para o gui.log.

function curta(texto: string, max: number): string {
  return texto.length > max ? `${texto.slice(0, max)}…` : texto;
}

/**
 * Resultado de uma operacao serializada pelo valor que ela devolveu: `erro` para
 * `{ ok:false }`/`{ success:false }`, `cancelado` para `{ cancelled:true }`, senao `ok`.
 * Excecao e tratada por quem chama.
 */
export function resultadoDaOperacao(valor: unknown): "ok" | "erro" | "cancelado" {
  if (!valor || typeof valor !== "object") return "ok";
  const r = valor as Record<string, unknown>;
  if (r.cancelled === true || r.canceled === true) return "cancelado";
  if (r.ok === false || r.success === false) return "erro";
  return "ok";
}

/**
 * O que a tela recebeu de uma acao que falhou: a mensagem de `{ success: false }` ou o texto da
 * excecao que o IPC devolveu. Null quando nao houve falha.
 */
export function descreverFalhaDaTela(valor: unknown): { codigo?: string; mensagem: string } | null {
  if (valor instanceof Error) return { mensagem: curta(valor.message || valor.name, 400) };
  if (!valor || typeof valor !== "object") return null;
  const r = valor as Record<string, unknown>;
  if (r.success !== false && r.ok !== false) return null;
  // Cancelamento (inclusive o que carrega uma explicação) não é falha que a pessoa viu.
  if (r.cancelled === true || r.canceled === true) return null;
  const texto = [r.message, r.error].filter((x) => typeof x === "string" && x.trim()).join(" — ");
  if (!texto) return null;
  const codigo = typeof r.code === "string" && r.code.trim() ? r.code.trim() : typeof r.code === "number" ? String(r.code) : undefined;
  return { ...(codigo ? { codigo } : {}), mensagem: curta(texto, 400) };
}
