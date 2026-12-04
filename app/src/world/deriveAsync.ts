/*
 * deriveWorld em segundo plano (Web Worker embutido no pacote). Se o worker
 * não puder ser criado (testes, CSP, navegador antigo), calcula na própria
 * linha, num próximo ciclo, com o mesmo resultado.
 */
import { deriveWorld, type Derived, type WorldMap } from "./worldgen";
import DeriveWorker from "./derive.worker?worker&inline";

let worker: Worker | null | undefined;
let seq = 0;
const pending = new Map<number, { map: WorldMap; resolve(d: Derived): void }>();

const later = (map: WorldMap) =>
  new Promise<Derived>((resolve) => setTimeout(() => resolve(deriveWorld(map)), 0));

function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = new DeriveWorker();
    worker.onmessage = (e: MessageEvent<{ id: number; d: Derived }>) => {
      const p = pending.get(e.data.id);
      pending.delete(e.data.id);
      p?.resolve(e.data.d);
    };
    worker.onerror = () => {
      // O worker falhou: desiste dele e calcula aqui o que estava pendente.
      worker?.terminate();
      worker = null;
      for (const [, p] of pending) void later(p.map).then(p.resolve);
      pending.clear();
    };
  } catch {
    worker = null;
  }
  return worker;
}

export function deriveWorldAsync(map: WorldMap): Promise<Derived> {
  const w = getWorker();
  if (!w) return later(map);
  const id = ++seq;
  return new Promise<Derived>((resolve) => {
    pending.set(id, { map, resolve });
    try {
      w.postMessage({ id, map });
    } catch {
      pending.delete(id);
      void later(map).then(resolve);
    }
  });
}
