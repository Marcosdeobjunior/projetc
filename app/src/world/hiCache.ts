/*
 * Fundo nítido do mapa (o planeta inteiro em PX_HI) guardado no projeto, para
 * abrir o mapa já nítido em vez de esperar os workers. Fica em
 * `.talia/cache/` (só neste computador: não vai para o Drive, e pode ser
 * apagado sem perder nada, porque é refeito). A chave é um resumo de tudo de
 * que a imagem depende; mudou qualquer coisa, a imagem guardada não vale.
 */
import type { VaultFs } from "../platform/types";
import { CACHE_DIR } from "../vault/paths";
import type { BakeInput } from "./bakeAsync";
import { PX_HI } from "./worldRender";

/** Muda quando o desenho do fundo muda (invalida as imagens guardadas). */
const VERSION = 1;

const fileOf = (mode: string) => `${CACHE_DIR}/mapa-nitido-${mode}`;

/** FNV-1a de 32 bits, dois resumos com sementes diferentes (64 bits ao todo). */
function hasher() {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x5bd1e995;
  const byte = (v: number) => {
    a = Math.imul(a ^ v, 0x01000193);
    b = Math.imul(b ^ v, 0x5bd1e995) ^ (b >>> 13);
  };
  return {
    bytes(u: Uint8Array) {
      for (let i = 0; i < u.length; i++) byte(u[i]!);
    },
    text(s: string) {
      for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i);
        byte(c & 255);
        byte(c >>> 8);
      }
      byte(0);
    },
    done: () => (a >>> 0).toString(16).padStart(8, "0") + (b >>> 0).toString(16).padStart(8, "0"),
  };
}

const view = (v: ArrayBufferView) => new Uint8Array(v.buffer, v.byteOffset, v.byteLength);

/** Estilos de dados físicos: sem a cor dos estados (como em `bakePixels`). */
const DATA_MODES = ["satelite", "altitude", "temperatura", "chuva"];

/**
 * Resumo de tudo de que o fundo depende (dados do mundo, cores, estilo), e só
 * disso: o que o estilo não desenha (a cor dos estados no satélite, as
 * religiões fora do estilo Religiões…) não entra, para a imagem guardada valer.
 */
export function bakeKey(i: BakeInput): string {
  const h = hasher();
  h.text(`v${VERSION}:${PX_HI}:${i.mode}:${i.states}:${i.texture}`);
  const d = i.d;
  for (const a of [d.biome, d.eff, d.lake, d.land, d.moist, d.temp, d.tempC]) h.bytes(view(a));
  h.text(JSON.stringify(d.lakes.map((l) => [l.salty, l.depth])));
  h.text(d.era);
  const faith = i.mode === "religioes" || i.mode === "economia" || i.mode === "riqueza";
  const culture = i.mode === "culturas";
  const states =
    !faith && !culture && ((i.states && !DATA_MODES.includes(i.mode)) || i.mode === "politico");
  if (culture) {
    h.bytes(view(d.culture));
    h.text((i.map.cultures ?? []).map((c) => c.color).join(","));
  }
  if (states) {
    h.bytes(view(d.owner));
    h.text(i.map.states.map((s) => s.color).join(","));
  }
  if (faith && i.faith) {
    h.bytes(view(i.faith.cells));
    h.text(i.faith.colors.join(","));
  }
  return h.done();
}

/** Lê a imagem guardada, se for desta mesma versão do mapa. */
export async function loadHi(fs: VaultFs, i: BakeInput, key: string) {
  try {
    const meta = await fs.readText(fileOf(i.mode) + ".json");
    if (!meta || (JSON.parse(meta) as { key?: string }).key !== key) return null;
    const bytes = await fs.readBytes(fileOf(i.mode) + ".img");
    if (!bytes) return null;
    const img = await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>]));
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    c.getContext("2d")!.drawImage(img, 0, 0);
    img.close();
    return c.width === 360 * PX_HI ? c : null;
  } catch {
    return null;
  }
}

/** Codifica a imagem (WebP; PNG onde o navegador não codifica WebP). */
export async function encodeHi(canvas: HTMLCanvasElement): Promise<Uint8Array | null> {
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", 0.92));
  return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
}

/** Grava a imagem e a chave (chamar dentro da fila de escrita). */
export async function saveHi(fs: VaultFs, mode: string, key: string, bytes: Uint8Array) {
  await fs.writeBytes(fileOf(mode) + ".img", bytes);
  await fs.writeText(fileOf(mode) + ".json", JSON.stringify({ key }) + "\n");
}
