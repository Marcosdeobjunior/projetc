/*
 * Web Worker: assa os pixels do fundo do mapa (bakePixels) fora da linha da
 * interface. Recebe os dados do mundo uma vez por versão e depois só os trechos.
 */
import { bakePixels, setBakeTexture, type BaseRegion, type PolarSpec } from "./worldRender";
import type { BakeInput } from "./bakeAsync";

const inputs = new Map<number, BakeInput>();

type Msg =
  | { type: "input"; key: number; input: BakeInput }
  | {
      type: "job";
      id: number;
      key: number;
      res: number;
      region: BaseRegion;
      polar?: PolarSpec;
    };

self.onmessage = (e: MessageEvent<Msg>) => {
  const m = e.data;
  if (m.type === "input") {
    inputs.set(m.key, m.input);
    // Guarda só as versões mais novas (as antigas não voltam).
    for (const k of inputs.keys()) if (inputs.size > 3) inputs.delete(k);
    return;
  }
  const input = inputs.get(m.key);
  if (!input) {
    self.postMessage({ id: m.id, missing: true });
    return;
  }
  setBakeTexture(input.texture);
  const { data, W, H } = bakePixels(
    input.map,
    input.d,
    input.mode,
    input.states,
    m.res,
    input.faith,
    m.region,
    m.polar,
  );
  (self as unknown as Worker).postMessage({ id: m.id, data, W, H }, [data.buffer]);
};
