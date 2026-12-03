/*
 * Fundo do mapa em alta resolução, assado em vários Web Workers ao mesmo tempo
 * (em faixas), sem travar a interface. O resultado só sai inteiro: quem chama
 * troca a imagem de uma vez, sem blocos aparecendo aos poucos. Sem worker
 * (testes, CSP), assa aqui mesmo, em pedaços, com o mesmo resultado.
 */
import type { Derived, WorldMap } from "./worldgen";
import {
  bakePixels,
  setBakeTexture,
  type BaseRegion,
  type MapMode,
  type PolarSpec,
} from "./worldRender";
import BakeWorker from "./bake.worker?worker&inline";

/** Tudo de que o fundo depende (o mesmo objeto = a mesma versão). */
export interface BakeInput {
  map: Pick<WorldMap, "states" | "cultures">;
  d: Derived;
  mode: MapMode;
  states: boolean;
  faith?: { cells: Int16Array; colors: string[] };
  /** Força do grão do terreno (`setBakeTexture`). */
  texture: number;
}

interface Task {
  group: Group;
  res: number;
  region: BaseRegion;
  polar?: PolarSpec;
  /** Linha (em pixels) onde a faixa entra no resultado. */
  y0: number;
  high: boolean;
}
interface Group {
  input: BakeInput;
  canvas: HTMLCanvasElement;
  left: number;
  cancelled: boolean;
  done(c: HTMLCanvasElement | null): void;
}
interface Slot {
  worker: Worker;
  busy: Task | null;
  sent: Set<number>;
}

const keys = new WeakMap<BakeInput, number>();
let nextKey = 0;
const keyOf = (i: BakeInput) => {
  let k = keys.get(i);
  if (k === undefined) keys.set(i, (k = ++nextKey));
  return k;
};

let slots: Slot[] | null | undefined;
const queue: Task[] = [];
let seq = 0;

function getSlots(): Slot[] | null {
  if (slots !== undefined) return slots;
  try {
    const n = Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 4) - 1));
    slots = [];
    for (let i = 0; i < n; i++) {
      const slot: Slot = { worker: new BakeWorker(), busy: null, sent: new Set() };
      slot.worker.onmessage = (e: MessageEvent) => onResult(slot, e.data);
      slot.worker.onerror = () => fail();
      slots.push(slot);
    }
  } catch {
    slots = null;
  }
  return slots;
}

/** Um worker falhou: desiste de todos e assa aqui o que faltava. */
function fail() {
  const all = slots ?? [];
  slots = null;
  for (const s of all) {
    s.worker.terminate();
    if (s.busy) queue.unshift(s.busy);
  }
  pump();
}

function paste(t: Task, data: Uint8ClampedArray<ArrayBuffer>, W: number, H: number) {
  const g = t.group;
  if (g.cancelled) return;
  if (W > 0 && H > 0) g.canvas.getContext("2d")!.putImageData(new ImageData(data, W, H), 0, t.y0);
  if (--g.left === 0) g.done(g.canvas);
}

function onResult(
  slot: Slot,
  m: { id: number; missing?: boolean; data: Uint8ClampedArray<ArrayBuffer>; W: number; H: number },
) {
  const t = slot.busy;
  slot.busy = null;
  if (t) {
    if (m.missing) {
      slot.sent.delete(keyOf(t.group.input));
      queue.unshift(t);
    } else paste(t, m.data, m.W, m.H);
  }
  pump();
}

let localTimer = 0;
function pump() {
  // Tira o que foi cancelado.
  for (let i = queue.length - 1; i >= 0; i--) if (queue[i]!.group.cancelled) queue.splice(i, 1);
  const s = getSlots();
  if (!s) {
    // Sem workers: uma faixa por ciclo, para a interface respirar.
    if (!localTimer && queue.length)
      localTimer = window.setTimeout(() => {
        localTimer = 0;
        const t = queue.shift();
        if (t && !t.group.cancelled) {
          const i = t.group.input;
          setBakeTexture(i.texture);
          const { data, W, H } = bakePixels(
            i.map,
            i.d,
            i.mode,
            i.states,
            t.res,
            i.faith,
            t.region,
            t.polar,
          );
          paste(t, data, W, H);
        }
        pump();
      }, 0);
    return;
  }
  for (const slot of s) {
    if (slot.busy || !queue.length) continue;
    const t = queue.shift()!;
    const key = keyOf(t.group.input);
    slot.busy = t;
    if (!slot.sent.has(key)) {
      slot.sent.add(key);
      const i = t.group.input;
      // (só o que o fundo usa: cores dos estados e das culturas)
      const input: BakeInput = {
        ...i,
        map: {
          states: i.map.states.map((st) => ({ color: st.color })) as WorldMap["states"],
          cultures: (i.map.cultures ?? []).map((c) => ({ color: c.color })) as WorldMap["cultures"],
        },
      };
      slot.worker.postMessage({ type: "input", key, input });
    }
    slot.worker.postMessage({
      type: "job",
      id: ++seq,
      key,
      res: t.res,
      region: t.region,
      polar: t.polar,
    });
  }
}

export interface BakeJob {
  promise: Promise<HTMLCanvasElement | null>;
  cancel(): void;
}

/**
 * Assa `region` (células) com `res` pixels por célula. `high`: passa na frente
 * dos trabalhos grandes (o trecho de perto antes do planeta inteiro).
 * Resolve com `null` se for cancelado.
 */
export function bakeAsync(
  input: BakeInput,
  res: number,
  region: BaseRegion,
  high = false,
): BakeJob {
  const W = Math.max(1, Math.ceil(region.w * res - 1e-6));
  const H = Math.max(1, Math.ceil(region.h * res - 1e-6));
  return enqueue(input, W, H, high, (y0, bh) => ({
    res,
    region: { x: region.x, y: region.y + y0 / res, w: region.w, h: bh / res },
  }));
}

/**
 * Disco em volta de um polo (`PolarSpec` sem a faixa), `n × n` pixels; `res`
 * é a resolução no centro (pixels por grau), para a textura fina.
 */
export function bakePolarAsync(
  input: BakeInput,
  polar: { pole: 1 | -1; rad: number; n: number },
  high = false,
): BakeJob {
  const res = polar.n / 2 / ((polar.rad * 180) / Math.PI);
  return enqueue(input, polar.n, polar.n, high, (y0, bh) => ({
    res,
    region: { x: 0, y: 0, w: 1, h: 1 },
    polar: { ...polar, row0: y0, rows: bh },
  }));
}

function enqueue(
  input: BakeInput,
  W: number,
  H: number,
  high: boolean,
  band: (y0: number, rows: number) => { res: number; region: BaseRegion; polar?: PolarSpec },
): BakeJob {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  let done!: (c: HTMLCanvasElement | null) => void;
  const promise = new Promise<HTMLCanvasElement | null>((r) => (done = r));
  const group: Group = { input, canvas, left: 0, cancelled: false, done };
  // Faixas de ~400 mil pixels (várias por worker, para dividir bem o trabalho).
  const n = Math.max(1, (getSlots()?.length ?? 1) * 2);
  const rows = Math.max(1, Math.min(Math.ceil(H / n), Math.ceil(4e5 / W)));
  const tasks: Task[] = [];
  for (let y0 = 0; y0 < H; y0 += rows) {
    const bh = Math.min(rows, H - y0);
    tasks.push({ group, y0, high, ...band(y0, bh) });
  }
  group.left = tasks.length;
  if (high) {
    // Na frente dos trabalhos comuns, depois dos de prioridade alta já na fila.
    let at = 0;
    while (at < queue.length && queue[at]!.high) at++;
    queue.splice(at, 0, ...tasks);
  } else queue.push(...tasks);
  pump();
  return {
    promise,
    cancel() {
      if (group.cancelled) return;
      group.cancelled = true;
      done(null);
      pump();
    },
  };
}
