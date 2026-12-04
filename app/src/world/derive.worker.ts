/*
 * Web Worker: calcula clima, rios, lagos, biomas e fronteiras (deriveWorld)
 * fora da linha da interface, para o mapa não travar ao editar ou gerar.
 */
import { deriveWorld, type WorldMap } from "./worldgen";

self.onmessage = (e: MessageEvent<{ id: number; map: WorldMap }>) => {
  const d = deriveWorld(e.data.map);
  self.postMessage({ id: e.data.id, d });
};
