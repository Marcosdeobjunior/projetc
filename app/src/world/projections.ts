/*
 * Projeções de atlas pseudocilíndricas (Robinson, Equal Earth, Mollweide):
 * cada paralelo vira uma linha reta horizontal, e x é proporcional à
 * longitude dentro dela. Então basta, para cada latitude, a altura `y` e o
 * fator `k` (x = k · λ). A inversa (do pixel para lat/lon) usa uma tabela
 * densa dessas linhas.
 */

export type Projection = "robinson" | "equalEarth" | "mollweide";
export const PROJECTIONS: { value: Projection; label: string; hint: string }[] = [
  {
    value: "robinson",
    label: "Robinson",
    hint: "O meio-termo clássico dos atlas: nem área nem forma exatas, mas pouca distorção",
  },
  {
    value: "equalEarth",
    label: "Equal Earth",
    hint: "Áreas em proporção certa, com a aparência agradável da Robinson",
  },
  {
    value: "mollweide",
    label: "Mollweide",
    hint: "Elipse de áreas iguais; boa para comparar tamanhos de continentes",
  },
];

const RAD = Math.PI / 180;

// Tabela de Robinson (a cada 5° de latitude).
const ROB_X = [
  1, 0.9986, 0.9954, 0.99, 0.9822, 0.973, 0.96, 0.9427, 0.9216, 0.8962, 0.8679, 0.835, 0.7986,
  0.7597, 0.7186, 0.6732, 0.6213, 0.5722, 0.5322,
];
const ROB_Y = [
  0, 0.062, 0.124, 0.186, 0.248, 0.31, 0.372, 0.434, 0.4958, 0.5571, 0.6176, 0.6769, 0.7346, 0.7903,
  0.8435, 0.8936, 0.9394, 0.9761, 1,
];

const A1 = 1.340264;
const A2 = -0.081106;
const A3 = 0.000893;
const A4 = 0.003796;

/** Altura `y` e fator `k` (x = k · λ, λ em radianos) da latitude `lat` (graus). */
export function forward(p: Projection, lat: number): { y: number; k: number } {
  const phi = lat * RAD;
  if (p === "robinson") {
    const a = Math.min(89.9999, Math.abs(lat)) / 5;
    const i = Math.floor(a);
    const f = a - i;
    const X = ROB_X[i]! + (ROB_X[i + 1]! - ROB_X[i]!) * f;
    const Y = ROB_Y[i]! + (ROB_Y[i + 1]! - ROB_Y[i]!) * f;
    return { y: Math.sign(lat) * 1.3523 * Y, k: 0.8487 * X };
  }
  if (p === "equalEarth") {
    const t = Math.asin((Math.sqrt(3) / 2) * Math.sin(phi));
    const t2 = t * t;
    const t6 = t2 * t2 * t2;
    return {
      y: t * (A1 + A2 * t2 + t6 * (A3 + A4 * t2)),
      k: (2 * Math.sqrt(3) * Math.cos(t)) / (3 * (A1 + 3 * A2 * t2 + t6 * (7 * A3 + 9 * A4 * t2))),
    };
  }
  // Mollweide: 2θ + sen 2θ = π sen φ (Newton).
  let t = phi;
  for (let n = 0; n < 30; n++) {
    const d = (2 * t + Math.sin(2 * t) - Math.PI * Math.sin(phi)) / (2 + 2 * Math.cos(2 * t));
    t -= d;
    if (Math.abs(d) < 1e-9 || !Number.isFinite(t)) break;
  }
  if (!Number.isFinite(t) || Math.abs(lat) > 89.999) t = (Math.sign(lat) * Math.PI) / 2;
  return { y: Math.SQRT2 * Math.sin(t), k: ((2 * Math.SQRT2) / Math.PI) * Math.cos(t) };
}

/** Ponto projetado (x, y), com y para cima. */
export function project(p: Projection, lat: number, lon: number): [number, number] {
  const f = forward(p, lat);
  return [f.k * lon * RAD, f.y];
}

/** Meia largura e meia altura do mapa projetado. */
export function extent(p: Projection): { w: number; h: number } {
  return { w: forward(p, 0).k * Math.PI, h: forward(p, 90).y };
}

/**
 * Inversa por linhas: tabela de latitudes em passos finos; `inverseRow(y)`
 * dá a latitude e o fator k daquela altura (ou null fora do mapa).
 */
export function makeInverse(p: Projection) {
  const N = 3600;
  const ys = new Float64Array(N + 1);
  const ks = new Float64Array(N + 1);
  for (let i = 0; i <= N; i++) {
    const f = forward(p, -90 + (180 * i) / N);
    ys[i] = f.y;
    ks[i] = f.k;
  }
  return (y: number): { lat: number; k: number } | null => {
    if (y < ys[0]! || y > ys[N]!) return null;
    let lo = 0;
    let hi = N;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (ys[m]! <= y) lo = m;
      else hi = m;
    }
    const f = (y - ys[lo]!) / (ys[hi]! - ys[lo]! || 1);
    return {
      lat: -90 + (180 * (lo + f)) / N,
      k: ks[lo]! + (ks[hi]! - ks[lo]!) * f,
    };
  };
}
