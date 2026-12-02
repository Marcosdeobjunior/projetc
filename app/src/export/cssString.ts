/**
 * Texto seguro dentro de uma string de CSS (aspas, barras, < e > escapados;
 * quebras e caracteres de controle viram espaço). Fica num módulo próprio para
 * não criar ciclo de importação entre a exportação e a diagramação.
 */
export const cssString = (s: string) =>
  `"${s
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/</g, "\\3C ")
    .replace(/>/g, "\\3E ")
    // eslint-disable-next-line no-control-regex -- quebras e caracteres de controle viram espaço
    .replace(/[\u0000-\u001f\u007f]/g, " ")}"`;
