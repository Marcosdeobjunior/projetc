/*
 * ISBN e código de barras EAN-13 (o da quarta capa). Funções puras.
 */

/** ISBN-13 (só dígitos) a partir do que o autor digitou (ISBN-10 ou 13, com ou sem hífens); null se inválido. */
export function normalizeIsbn(input: string): string | null {
  const s = input
    .replace(/^\s*ISBN(-1[03])?:?\s*/i, "")
    .replace(/[\s-]/g, "")
    .toUpperCase();
  if (/^\d{13}$/.test(s)) return checkDigit13(s.slice(0, 12)) === s[12] ? s : null;
  if (/^\d{9}[\dX]$/.test(s)) {
    let sum = 0;
    for (let i = 0; i < 10; i++) sum += (s[i] === "X" ? 10 : Number(s[i])) * (10 - i);
    if (sum % 11 !== 0) return null;
    const core = "978" + s.slice(0, 9);
    return core + checkDigit13(core);
  }
  return null;
}

function checkDigit13(twelve: string): string {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(twelve[i]) * (i % 2 ? 3 : 1);
  return String((10 - (sum % 10)) % 10);
}

const L = [
  "0001101",
  "0011001",
  "0010011",
  "0111101",
  "0100011",
  "0110001",
  "0101111",
  "0111011",
  "0110111",
  "0001011",
];
const G = [
  "0100111",
  "0110011",
  "0011011",
  "0100001",
  "0011101",
  "0111001",
  "0000101",
  "0010001",
  "0001001",
  "0010111",
];
const R = L.map((p) => [...p].map((b) => (b === "1" ? "0" : "1")).join(""));
const PARITY = [
  "LLLLLL",
  "LLGLGG",
  "LLGGLG",
  "LLGGGL",
  "LGLLGG",
  "LGGLLG",
  "LGGGLL",
  "LGLGLG",
  "LGLGGL",
  "LGGLGL",
];

/** Os 95 módulos do EAN-13 ("1" = barra), para um código de 13 dígitos válido. */
export function ean13Modules(code: string): string {
  const d = [...code].map(Number);
  const parity = PARITY[d[0]!]!;
  let out = "101";
  for (let i = 1; i <= 6; i++) out += (parity[i - 1] === "L" ? L : G)[d[i]!]!;
  out += "01010";
  for (let i = 7; i <= 12; i++) out += R[d[i]!]!;
  return out + "101";
}

/** Módulos de guarda (que descem mais que as outras barras). */
export const isGuard = (i: number) => i < 3 || (i >= 45 && i < 50) || i >= 92;
