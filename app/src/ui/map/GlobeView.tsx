import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
  type WheelEvent,
} from "react";
import { COLS, ROWS, SEA } from "../../world/worldgen";
import { polarCell, PX_HI } from "../../world/worldRender";
import { drawWorld } from "./worldDraw";
import { textOnPath } from "./mapText";
import { GlobeCpu, type GlobeProps } from "./GlobeCpu";
import { drawMarkerGlyph } from "./mapIcons";
import { MARKER_TYPES } from "../../world/society";
import { FEATURE_KINDS } from "../../world/geography";

/*
 * O planeta como globo, na placa de vídeo (WebGL). O shader desenha a esfera
 * com o mapa plano como textura e, por cima: relevo iluminado (normais tiradas
 * das alturas), brilho do sol no mar, nuvens que andam devagar, atmosfera com
 * crepúsculo e, no modo dia e noite, as luzes das cidades no lado escuro.
 * Nomes, ícones, cidades e linhas de referência ficam numa camada 2D por cima.
 * O giro fica em refs e é desenhado uma vez por quadro (sem re-render do React
 * ao arrastar). Sem WebGL, cai na versão em canvas 2D (`GlobeCpu`).
 */

const TEX = 6; // pixels de textura por célula

/** Nome desenhado no globo (para clicar nele e trocar). */
interface LabelHit {
  name: string;
  /** Onde fica (células) e o centro na tela. */
  x: number;
  y: number;
  sx: number;
  sy: number;
  w: number;
  h: number;
}

/** Última textura inteira de cada globo (para redesenhar só um trecho dela). */
const lastTexture = new Map<
  string,
  { canvas: HTMLCanvasElement; hi: HTMLCanvasElement | null; deps: unknown[] }
>();
/** Maior textura que a placa de vídeo aceita (lida uma vez). */
let maxTexture = 0;
const DEG = Math.PI / 180;
/** Zoom com que o globo abre: o planeta inteiro à vista. */
const START_ZOOM = 0.42;
const toLonLat = (x: number, y: number) =>
  [(x / COLS) * 2 * Math.PI - Math.PI, Math.PI / 2 - (y / ROWS) * Math.PI] as const;

const VERT = `
attribute vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }
`;

const FRAG = `
precision highp float;
uniform sampler2D tex;
// Trecho em alta resolução (zoom de perto): retângulo em uv (x, y, largura, altura).
uniform sampler2D dtex;
uniform vec4 drect;
uniform float don;
// Disco em volta de um polo (projeção azimutal): o zoom de perto sobre o polo,
// onde o retângulo em longitude e latitude teria de cobrir todas as longitudes.
uniform sampler2D ptex;
uniform float pon;
uniform float ppole;
uniform float prad;
// Relevo e luzes: r = altura, g = terra, b = luzes das cidades.
uniform sampler2D htex;
uniform vec2 size;     // pixels do canvas
uniform float radius;  // raio do globo em pixels
uniform float lon0;
uniform float lat0;
uniform float night;   // 1 = dia e noite (sol parado no planeta)
uniform vec3 sun;      // direção do sol no planeta (modo dia e noite)
uniform float clouds;  // 1 = nuvens
uniform float time;
uniform float cloudFade; // de perto, as nuvens somem (para ver o chão)
const float PI = 3.14159265;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i + vec3(0, 0, 0)), hash(i + vec3(1, 0, 0)), f.x),
                 mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x),
                 mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p *= 2.03;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 c = size * 0.5;
  vec2 p = (gl_FragCoord.xy - c) / radius;   // y para cima
  float r2 = dot(p, p);
  // Direções no planeta: V (para quem olha), R (direita da tela), U (cima da tela).
  vec3 V = vec3(cos(lat0) * cos(lon0), cos(lat0) * sin(lon0), sin(lat0));
  vec3 R = vec3(-sin(lon0), cos(lon0), 0.0);
  vec3 U = vec3(-sin(lat0) * cos(lon0), -sin(lat0) * sin(lon0), cos(lat0));
  vec3 L = night > 0.5 ? normalize(sun) : normalize(-0.45 * R + 0.5 * U + 0.74 * V);
  // Fundo: espaço escuro, liso.
  vec3 col = mix(vec3(0.051, 0.086, 0.149), vec3(0.016, 0.027, 0.051), clamp(length(gl_FragCoord.xy - c) / max(size.x, size.y) * 1.4, 0.0, 1.0));
  if (r2 > 1.0) {
    // Halo da atmosfera, mais forte do lado do sol.
    float d = sqrt(r2);
    float a = clamp((1.12 - d) / 0.12, 0.0, 1.0);
    vec3 edge = normalize(p.x * R + p.y * U);
    float lit = night > 0.5 ? clamp(dot(edge, L) * 0.8 + 0.35, 0.0, 1.0) : 1.0;
    col = mix(col, vec3(0.40, 0.66, 1.0), a * a * 0.6 * lit);
    gl_FragColor = vec4(col, 1.0);
    return;
  }
  float z = sqrt(1.0 - r2);
  // Ponto da esfera no planeta e a sua latitude/longitude.
  vec3 N = normalize(z * V + p.x * R + p.y * U);
  float lat = asin(clamp(N.z, -1.0, 1.0));
  float lon = atan(N.y, N.x);
  vec2 uv = vec2(fract((lon + PI) / (2.0 * PI)), (PI * 0.5 - lat) / PI);
  vec3 t = texture2D(tex, uv).rgb;
  if (don > 0.5) {
    float du = uv.x - drect.x;
    du = du - floor(du);
    float dv = uv.y - drect.y;
    if (du < drect.z && dv >= 0.0 && dv <= drect.w)
      t = texture2D(dtex, vec2(du / drect.z, dv / drect.w)).rgb;
  }
  if (pon > 0.5) {
    float pr = (PI * 0.5 - ppole * lat) / prad;
    if (pr < 0.98) {
      vec3 tp = texture2D(ptex, 0.5 + 0.5 * pr * vec2(cos(lon), sin(lon))).rgb;
      t = mix(tp, t, smoothstep(0.9, 0.98, pr));
    }
  }
  vec4 hm = texture2D(htex, uv);
  float land = hm.g;
  // Relevo: normal inclinada pelo gradiente das alturas (leste e norte).
  vec2 px = vec2(1.0 / 720.0, 1.0 / 360.0);
  float he = texture2D(htex, uv + vec2(px.x, 0.0)).r;
  float hw = texture2D(htex, uv - vec2(px.x, 0.0)).r;
  float hn = texture2D(htex, uv - vec2(0.0, px.y)).r;
  float hs = texture2D(htex, uv + vec2(0.0, px.y)).r;
  vec3 E = vec3(-sin(lon), cos(lon), 0.0);
  vec3 Nn = vec3(-sin(lat) * cos(lon), -sin(lat) * sin(lon), cos(lat));
  // Relevo exagerado só o bastante para ler as serras (sem buracos pretos).
  float k = 9.0 * land;
  vec2 grad = clamp(vec2(he - hw, hn - hs), -0.06, 0.06);
  vec3 Np = normalize(N - k * (grad.x * E + grad.y * Nn));
  float flatLit = max(dot(N, L), 0.0);
  float diff = max(dot(Np, L), 0.0);
  // As encostas nunca ficam muito mais escuras que o chão plano em volta.
  diff = max(diff, flatLit * 0.45);
  float ambient = night > 0.5 ? 0.06 : 0.32;
  vec3 lit = t * (ambient + diff * (night > 0.5 ? 1.05 : 0.82));
  // Sol refletido no mar.
  float sea = 1.0 - land;
  float spec = pow(max(dot(N, normalize(L + V)), 0.0), 70.0) * 0.55 * sea;
  lit += vec3(1.0, 0.96, 0.86) * spec;
  // Noite: luzes das cidades acendem no lado escuro.
  if (night > 0.5) {
    float dark = smoothstep(0.08, -0.12, dot(N, L));
    lit += vec3(1.0, 0.78, 0.42) * hm.b * dark * 1.6;
    // Crepúsculo: faixa alaranjada no limite entre dia e noite.
    float dusk = exp(-pow((dot(N, L) - 0.02) / 0.05, 2.0));
    lit += vec3(0.55, 0.28, 0.10) * dusk * 0.07;
    // Lado da noite não fica preto: um pouco de luz azulada (do céu e da lua).
    lit += t * vec3(0.05, 0.07, 0.12) * dark;
  }
  // Nuvens: ruído sobre a esfera, andando devagar para leste.
  if (clouds > 0.5) {
    vec3 q = N * 3.2 + vec3(time * 0.012, 0.0, time * 0.004);
    float cl = fbm(q + fbm(q * 1.7) * 0.6);
    float band = 0.75 + 0.25 * cos(lat * 6.0); // mais nuvens no equador e nas latitudes médias
    float cov = smoothstep(0.52, 0.78, cl * band + 0.06);
    float cdiff = night > 0.5 ? max(dot(N, L), 0.0) * 0.95 + 0.04 : 0.55 + diff * 0.5;
    lit = mix(lit, vec3(cdiff), cov * 0.82 * cloudFade);
  }
  // Atmosfera de lado (borda azulada).
  float rim = pow(1.0 - z, 3.0) * 0.6;
  float rimLit = night > 0.5 ? clamp(dot(N, L) + 0.3, 0.0, 1.0) : 1.0;
  gl_FragColor = vec4(lit * (1.0 - rim) + vec3(0.55, 0.75, 1.0) * rim * rimLit, 1.0);
}
`;

function makeGl(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl", { antialias: false, preserveDrawingBuffer: false });
  if (!gl) return null;
  const shader = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "");
    return s;
  };
  try {
    const prog = gl.createProgram()!;
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "a");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const makeTex = (unit: number) => {
      const tex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return tex;
    };
    makeTex(3);
    makeTex(2);
    makeTex(1);
    // Planeta: a textura comum e a nítida (zoom de perto) se revezam na unidade 0.
    const hiTex = makeTex(0);
    const loTex = makeTex(0);
    maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    const u = (n: string) => gl.getUniformLocation(prog, n);
    gl.uniform1i(u("tex"), 0);
    gl.uniform1i(u("dtex"), 1);
    gl.uniform1i(u("htex"), 2);
    gl.uniform1i(u("ptex"), 3);
    gl.uniform1f(u("pon"), 0);
    gl.uniform1f(u("don"), 0);
    return {
      gl,
      loTex,
      hiTex,
      hiReady: false,
      usingHi: false,
      size: u("size"),
      radius: u("radius"),
      lon0: u("lon0"),
      lat0: u("lat0"),
      drect: u("drect"),
      don: u("don"),
      pon: u("pon"),
      ppole: u("ppole"),
      prad: u("prad"),
      night: u("night"),
      sun: u("sun"),
      clouds: u("clouds"),
      time: u("time"),
      cloudFade: u("cloudFade"),
    };
  } catch {
    return null;
  }
}

export function GlobeView(p: GlobeProps) {
  const [fallback, setFallback] = useState(false);
  if (fallback) return <GlobeCpu {...p} />;
  return <GlobeGpu {...p} onFail={() => setFallback(true)} />;
}

/** Lembra uma preferência do globo neste computador. */
function useGlobeFlag(key: string, initial: boolean) {
  const [v, setV] = useState(() => {
    try {
      const s = localStorage.getItem(key);
      return s === null ? initial : s === "1";
    } catch {
      return initial;
    }
  });
  const set = (nv: boolean) => {
    setV(nv);
    try {
      localStorage.setItem(key, nv ? "1" : "0");
    } catch {
      // sem armazenamento: vale só agora
    }
  };
  return [v, set] as const;
}

function GlobeGpu(p: GlobeProps & { onFail(): void }) {
  const wrap = useRef<HTMLDivElement>(null);
  const glCanvas = useRef<HTMLCanvasElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const glRef = useRef<ReturnType<typeof makeGl>>(null);
  const size = useRef({ w: 0, h: 0 });
  const rot = useRef(
    (() => {
      const f = p.focus;
      const [lon, lat] = f ? toLonLat(f.x, f.y) : [0, 15 * DEG];
      return { lon, lat, zoom: START_ZOOM };
    })(),
  );
  const [spin, setSpin] = useState(false);
  const [night, setNight] = useGlobeFlag("talia.globo.noite", false);
  const [clouds, setClouds] = useGlobeFlag("talia.globo.nuvens", true);
  const [refLines, setRefLines] = useGlobeFlag("talia.globo.linhas", true);
  const [query, setQuery] = useState("");
  /** Longitude do sol no modo dia e noite (fica parada no planeta). */
  const sunLon = useRef(-0.9);
  const drag = useRef<{
    x: number;
    y: number;
    lon: number;
    lat: number;
    moved: boolean;
    edit: boolean;
    /** A edição já começou (no toque, ela espera um instante). */
    started?: boolean;
  } | null>(null);
  const frame = useRef(0);
  const cursor = useRef<{ x: number; y: number } | null>(null);
  const shownLabels = useRef(new Set<string>());
  const labelHits = useRef<LabelHit[]>([]);
  /** Relógio das nuvens (ms), andado pelo requestAnimationFrame. */
  const clock = useRef(0);
  // Último p (as funções de desenho são chamadas fora do render).
  const props = useRef(p);
  useEffect(() => {
    props.current = p;
  });
  const flags = useRef({ night, clouds, refLines });
  useEffect(() => {
    flags.current = { night, clouds, refLines };
  });

  // Textura: o mapa plano com rios, fronteiras e estradas (sem nomes nem cidades).
  // Enquanto se pinta (`dirty`), só o trecho pintado é redesenhado e enviado à
  // placa de vídeo, em vez do planeta inteiro a cada prévia.
  const texId = useId();
  useEffect(() => () => void lastTexture.delete(texId), [texId]);
  const tex = useMemo(() => {
    const deps = [p.map, p.derived, p.layers, p.capitals, p.meta, p.style];
    const opts = {
      map: p.map,
      derived: p.derived,
      base: p.base,
      vectors: p.vectors,
      layers: { ...p.layers, cidades: false, rotulos: false, marcadores: false },
      capitals: p.capitals,
      meta: p.meta,
      style: p.style,
    };
    // Com o fundo nítido, uma segunda textura em PX_HI pixels por célula (para o
    // zoom de perto), se a placa de vídeo aceitar o tamanho.
    const hiScale =
      p.base.width >= COLS * PX_HI && (maxTexture === 0 || maxTexture >= COLS * PX_HI) ? PX_HI : 0;
    type Patch = { x: number; y: number; w: number; h: number };
    const prev = lastTexture.get(texId);
    const d = p.dirty;
    const x0 = d ? Math.floor(d.x0) - 3 : 0;
    const x1 = d ? Math.ceil(d.x1) + 3 : 0;
    const y0 = d ? Math.max(0, Math.floor(d.y0) - 3) : 0;
    const y1 = d ? Math.min(ROWS, Math.ceil(d.y1) + 3) : 0;
    const patchable =
      prev &&
      d &&
      deps.every((v, i) => v === prev.deps[i]) &&
      x1 - x0 < COLS &&
      y1 > y0 &&
      !!prev.hi === !!hiScale;
    /** Redesenha só o trecho pintado (margem para as linhas que passam da borda). */
    const patch = (target: HTMLCanvasElement, S: number): Patch[] => {
      const c = document.createElement("canvas");
      c.width = (x1 - x0) * S;
      c.height = (y1 - y0) * S;
      drawWorld(c.getContext("2d")!, {
        ...opts,
        view: { s: S, x: -x0 * S, y: -y0 * S },
        size: { w: c.width, h: c.height },
      });
      // Cola no lugar (o trecho pode atravessar a costura de 180°).
      const ctx = target.getContext("2d")!;
      const wx = ((x0 % COLS) + COLS) % COLS;
      const pieces: Patch[] = [];
      for (const k of [0, -COLS]) {
        const a = Math.max(0, wx + k);
        const b = Math.min(COLS, wx + k + (x1 - x0));
        if (b <= a) continue;
        ctx.drawImage(c, (wx + k) * S, y0 * S);
        pieces.push({ x: a * S, w: (b - a) * S, y: y0 * S, h: (y1 - y0) * S });
      }
      return pieces;
    };
    if (patchable) {
      return {
        canvas: prev.canvas,
        hi: prev.hi,
        patch: patch(prev.canvas, TEX),
        hiPatch: prev.hi ? patch(prev.hi, PX_HI) : null,
      };
    }
    const whole = (S: number) => {
      const c = document.createElement("canvas");
      c.width = COLS * S;
      c.height = ROWS * S;
      drawWorld(c.getContext("2d")!, {
        ...opts,
        view: { s: S, x: 0, y: 0 },
        size: { w: c.width, h: c.height },
      });
      return c;
    };
    const c = whole(TEX);
    const hi = hiScale ? whole(hiScale) : null;
    lastTexture.set(texId, { canvas: c, hi, deps });
    return { canvas: c, hi, patch: null, hiPatch: null };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.map, p.derived, p.base, p.vectors, p.layers, p.capitals, p.meta, p.style, p.dirty]);
  const texture = tex.canvas;

  // Relevo e luzes (2 px por grau): r = altura, g = terra, b = luzes das cidades.
  const reliefTex = useMemo(() => {
    const W = COLS * 2;
    const H = ROWS * 2;
    const lights = document.createElement("canvas");
    lights.width = W;
    lights.height = H;
    const lc = lights.getContext("2d")!;
    lc.fillStyle = "#000";
    lc.fillRect(0, 0, W, H);
    lc.globalCompositeOperation = "lighter";
    for (const b of p.map.burgs) {
      const pop = p.meta.get(b.id)?.population ?? 1000;
      const r = Math.min(9, 1.2 + Math.sqrt(pop) / 70);
      const a = Math.min(1, 0.35 + Math.sqrt(pop) / 400);
      for (const dx of [0, -W, W]) {
        const x = b.x * 2 + dx;
        const y = b.y * 2;
        const g = lc.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(255,255,255,${a})`);
        g.addColorStop(1, "rgba(255,255,255,0)");
        lc.fillStyle = g;
        lc.fillRect(x - r, y - r, r * 2, r * 2);
      }
    }
    const ld = lc.getImageData(0, 0, W, H).data;
    const out = document.createElement("canvas");
    out.width = W;
    out.height = H;
    const oc = out.getContext("2d")!;
    const img = oc.createImageData(W, H);
    const e = p.derived.eff;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        // Altura interpolada entre as células (relevo sem degraus).
        const fx = (x + 0.5) / 2 - 0.5;
        const fy = Math.max(0, Math.min(ROWS - 1.001, (y + 0.5) / 2 - 0.5));
        const x0 = ((Math.floor(fx) % COLS) + COLS) % COLS;
        const x1 = (x0 + 1) % COLS;
        const y0 = Math.floor(fy);
        const tx = fx - Math.floor(fx);
        const ty = fy - y0;
        const v =
          (e[y0 * COLS + x0]! * (1 - tx) + e[y0 * COLS + x1]! * tx) * (1 - ty) +
          (e[(y0 + 1) * COLS + x0]! * (1 - tx) + e[(y0 + 1) * COLS + x1]! * tx) * ty;
        const k = (y * W + x) * 4;
        img.data[k] = v;
        img.data[k + 1] = v >= SEA ? 255 : 0;
        img.data[k + 2] = ld[k]!;
        img.data[k + 3] = 255;
      }
    oc.putImageData(img, 0, 0);
    return out;
  }, [p.map.burgs, p.meta, p.derived]);

  const geom = () => {
    const { w, h } = size.current;
    return { R: Math.min(w, h) * rot.current.zoom, cx: w / 2, cy: h / 2 };
  };
  const project = (lon: number, lat: number) => {
    const { R, cx, cy } = geom();
    const r = rot.current;
    const dl = lon - r.lon;
    const cosc = Math.sin(r.lat) * Math.sin(lat) + Math.cos(r.lat) * Math.cos(lat) * Math.cos(dl);
    if (cosc < 0) return null;
    const x = R * Math.cos(lat) * Math.sin(dl);
    const y =
      R * (Math.cos(r.lat) * Math.sin(lat) - Math.sin(r.lat) * Math.cos(lat) * Math.cos(dl));
    return { x: cx + x, y: cy - y, depth: cosc };
  };
  const unproject = (sx: number, sy: number) => {
    const { R, cx, cy } = geom();
    const r = rot.current;
    const x = (sx - cx) / R;
    const y = -(sy - cy) / R;
    const rho = Math.hypot(x, y);
    if (rho > 1) return null;
    const c = Math.asin(rho);
    const sinc = Math.sin(c);
    const cosc = Math.cos(c);
    const lat = rho
      ? Math.asin(cosc * Math.sin(r.lat) + (y * sinc * Math.cos(r.lat)) / rho)
      : r.lat;
    const lon =
      r.lon + Math.atan2(x * sinc, rho * cosc * Math.cos(r.lat) - y * sinc * Math.sin(r.lat));
    const u = ((((lon + Math.PI) / (2 * Math.PI)) % 1) + 1) % 1;
    const v = (Math.PI / 2 - lat) / Math.PI;
    return [u * COLS, Math.max(0, Math.min(ROWS - 0.001, v * ROWS))] as const;
  };

  /** Desenha um quadro: a esfera no WebGL e os textos na camada 2D. */
  const draw = () => {
    frame.current = 0;
    const g = glRef.current;
    const o = overlay.current;
    const { w, h } = size.current;
    if (!g || !o || w < 10) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const { gl } = g;
    const W = Math.round(w * dpr);
    const H = Math.round(h * dpr);
    const c = gl.canvas as HTMLCanvasElement;
    if (c.width !== W || c.height !== H) {
      c.width = W;
      c.height = H;
      o.width = W;
      o.height = H;
    }
    const f = flags.current;
    gl.viewport(0, 0, W, H);
    gl.uniform2f(g.size, W, H);
    gl.uniform1f(g.radius, Math.min(w, h) * rot.current.zoom * dpr);
    gl.uniform1f(g.lon0, rot.current.lon);
    gl.uniform1f(g.lat0, rot.current.lat);
    gl.uniform1f(g.night, f.night ? 1 : 0);
    const sl = sunLon.current;
    const sLat = 12 * DEG;
    gl.uniform3f(
      g.sun,
      Math.cos(sLat) * Math.cos(sl),
      Math.cos(sLat) * Math.sin(sl),
      Math.sin(sLat),
    );
    gl.uniform1f(g.clouds, f.clouds ? 1 : 0);
    gl.uniform1f(g.cloudFade, Math.max(0, Math.min(1, 1.6 - rot.current.zoom * 0.55)));
    gl.uniform1f(g.time, clock.current / 1000);
    // Longe, a textura comum (a nítida, reduzida, chiaria); de perto, a nítida.
    const useHi = g.hiReady && Math.min(w, h) * rot.current.zoom * dpr * DEG > TEX * 1.15;
    if (useHi !== g.usingHi) {
      g.usingHi = useHi;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, useHi ? g.hiTex : g.loTex);
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    // Só quando a vista muda: com as nuvens (ou o giro) o globo redesenha a cada
    // quadro, e adiar a cada quadro impedia o trecho nítido de perto de sair.
    const r = rot.current;
    const viewKey = `${r.lon.toFixed(5)}:${r.lat.toFixed(5)}:${r.zoom.toFixed(4)}:${w}x${h}`;
    if (viewKey !== lastView.current) {
      lastView.current = viewKey;
      scheduleDetail();
    }
    drawOverlay(o.getContext("2d")!, dpr, w, h);
    drawScale(Math.min(w, h) * rot.current.zoom);
  };

  /**
   * Escala no centro do globo: o planeta tem raio `COLS × km por célula / 2π`,
   * e de frente um pixel da tela vale `raio / R` km.
   */
  const scaleEl = useRef<HTMLDivElement>(null);
  const lastScale = useRef("");
  const drawScale = (R: number) => {
    const el = scaleEl.current;
    const km = props.current.kmCell;
    if (!el || !km || R <= 0) return;
    const kmPx = (COLS * km) / (2 * Math.PI) / R;
    const max = 120 * kmPx;
    const p10 = 10 ** Math.floor(Math.log10(max));
    const nice = [5, 2, 1].map((k) => k * p10).find((v) => v <= max) ?? p10;
    const px = nice / kmPx;
    const label = `${nice.toLocaleString("pt-BR")} km`;
    const key = `${label}:${px.toFixed(1)}`;
    if (key === lastScale.current) return;
    lastScale.current = key;
    (el.firstElementChild as HTMLElement).style.width = `${px}px`;
    (el.lastElementChild as HTMLElement).textContent = label;
  };

  /** Camada 2D: linhas de referência, nomes, ícones, cidades e o pincel. */
  const drawOverlay = (ctx: CanvasRenderingContext2D, dpr: number, w: number, h: number) => {
    const q = props.current;
    const f = flags.current;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const zoom = rot.current.zoom;
    const placed: [number, number, number, number][] = [];
    const shown = new Set<string>();
    const hits: LabelHit[] = [];
    const free = (x: number, y: number, bw: number, bh: number) =>
      !placed.some(([a, b, c, d]) => x < c && x + bw > a && y < d && y + bh > b);
    /** Linha em células → na tela (null se algum ponto está atrás ou na borda). */
    const onScreen = (pts: readonly (readonly [number, number])[], minDepth = 0.3) => {
      const out: [number, number][] = [];
      let depth = 1;
      for (const [x, y] of pts) {
        const s = project(...toLonLat(x, y));
        if (!s || s.depth < minDepth) return null;
        depth = Math.min(depth, s.depth);
        out.push([s.x, s.y]);
      }
      return { pts: out, depth };
    };
    /** Pixels de tela por grau, no centro (o "zoom" comparável ao do mapa plano). */
    const ppd = Math.min(w, h) * zoom * DEG;
    // Níveis de detalhe, como no mapa plano: no zoom inicial, só os estados.
    const rel = zoom / START_ZOOM;
    const L1 = rel >= 1.35;
    const L2 = rel >= 1.9;
    const L3 = rel >= 2.6;
    // Latitude e longitude (a cada 30°).
    const line = (pts: [number, number][], dash: number[] = []) => {
      ctx.setLineDash(dash);
      ctx.beginPath();
      let pen = false;
      let last: { x: number; y: number } | null = null;
      for (const [lon, lat] of pts) {
        const s = project(lon, lat);
        if (!s) {
          pen = false;
          continue;
        }
        if (pen) ctx.lineTo(s.x, s.y);
        else ctx.moveTo(s.x, s.y);
        pen = true;
        last = s;
      }
      ctx.stroke();
      ctx.setLineDash([]);
      return last;
    };
    ctx.strokeStyle = "rgba(255,255,255,0.11)";
    ctx.lineWidth = 0.8;
    for (let lat = -60; lat <= 60; lat += 30)
      if (lat !== 0) line(Array.from({ length: 73 }, (_, i) => [(i * 5 - 180) * DEG, lat * DEG]));
    for (let lon = -180; lon < 180; lon += 30)
      line(Array.from({ length: 37 }, (_, i) => [lon * DEG, (i * 5 - 90) * DEG]));
    if (f.refLines) {
      // Equador, trópicos e círculos polares, com o nome na ponta visível.
      const refs: [number, string, number[], string][] = [
        [0, "Equador", [], "rgba(255,226,150,0.55)"],
        [23.44, "Trópico de Câncer", [6, 5], "rgba(255,200,120,0.45)"],
        [-23.44, "Trópico de Capricórnio", [6, 5], "rgba(255,200,120,0.45)"],
        [66.56, "Círculo Polar Ártico", [2, 5], "rgba(170,220,255,0.5)"],
        [-66.56, "Círculo Polar Antártico", [2, 5], "rgba(170,220,255,0.5)"],
      ];
      ctx.lineWidth = 1.1;
      ctx.font = "italic 500 10.5px Georgia, serif";
      ctx.textBaseline = "bottom";
      ctx.textAlign = "left";
      for (const [lat, name, dash, color] of refs) {
        ctx.strokeStyle = color;
        // Do centro da vista para a direita: o nome fica na ponta direita visível.
        const pts = Array.from(
          { length: 37 },
          (_, i) => [rot.current.lon + (i * 5 - 0) * DEG, lat * DEG] as [number, number],
        );
        const left = Array.from(
          { length: 37 },
          (_, i) => [rot.current.lon - i * 5 * DEG, lat * DEG] as [number, number],
        );
        line(left, dash);
        const end = line(pts, dash);
        if (end && zoom > 0.35) {
          const tw = ctx.measureText(name).width;
          const x = Math.min(end.x - tw - 6, w - tw - 8);
          if (free(x, end.y - 13, tw, 13)) {
            ctx.fillStyle = color.replace(/[\d.]+\)$/, "0.9)");
            ctx.fillText(name, x, end.y - 2);
            placed.push([x, end.y - 13, x + tw, end.y]);
          }
        }
      }
    }
    ctx.textBaseline = "middle";
    if (q.layers.rotulos) {
      ctx.textAlign = "center";
      q.map.states.forEach((s, k) => {
        const l = q.vectors.labels[k];
        if (!l) return;
        const pt = project(...toLonLat(l.x, l.y));
        if (!pt || pt.depth < 0.25) return;
        ctx.globalAlpha = Math.min(1, (pt.depth - 0.25) * 3);
        const fs = Math.round(11 + Math.sqrt(l.area) * 0.12 * zoom * 2);
        // Curvo ao longo do território (acompanhando a esfera), quando couber.
        const path = l.path ? onScreen(l.path, 0.25) : null;
        if (
          path &&
          textOnPath(ctx, s.name.toUpperCase(), path.pts, {
            font: `600 ${fs}px Georgia, serif`,
            fill: "#f4ecdc",
            halo: "rgba(8,12,20,0.72)",
            spacing: fs * 0.45,
            free,
            placed,
          })
        )
          return;
        // Reto no centro; sem lugar livre (outro nome ali), um pouco menor.
        let size = fs;
        ctx.font = `600 ${size}px Georgia, serif`;
        let text = s.name.toUpperCase().split("").join(" ");
        let tw = ctx.measureText(text).width;
        if (!free(pt.x - tw / 2, pt.y - size / 2, tw, size)) {
          size = Math.max(10, Math.round(fs * 0.72));
          ctx.font = `600 ${size}px Georgia, serif`;
          text = s.name.toUpperCase().split("").join("\u2009");
          tw = ctx.measureText(text).width;
        }
        placed.push([pt.x - tw / 2, pt.y - size / 2, pt.x + tw / 2, pt.y + size / 2]);
        ctx.lineWidth = 3;
        ctx.strokeStyle = "rgba(8,12,20,0.72)";
        ctx.strokeText(text, pt.x, pt.y);
        ctx.fillStyle = "#f4ecdc";
        ctx.fillText(text, pt.x, pt.y);
      });
      ctx.globalAlpha = 1;
    }
    if (q.layers.cidades && L1) {
      const prevCities = shownLabels.current;
      const burgs = [...q.map.burgs].sort(
        (a, b) => +prevCities.has("c:" + b.id) - +prevCities.has("c:" + a.id),
      );
      for (const b of burgs) {
        const pt = project(...toLonLat(b.x, b.y));
        if (!pt || pt.depth < 0.08) continue;
        const cap = q.capitals.has(b.id);
        const sel = q.selectedBurg === b.id;
        if (!cap && !sel && !L2) continue;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, cap ? 4 : 2.6, 0, Math.PI * 2);
        ctx.fillStyle = cap ? "#2b2a26" : "#fffaf0";
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = cap ? "#fffaf0" : "#2b2a26";
        ctx.stroke();
        if (sel) {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 10, 0, Math.PI * 2);
          ctx.strokeStyle = "#e0a52c";
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }
        if (q.layers.rotulos && (cap || sel || (L3 && zoom > 0.9)) && pt.depth > 0.3) {
          ctx.font = `${cap ? "700 12.5px" : "500 11px"} Georgia, serif`;
          const tw = ctx.measureText(b.name).width;
          if (!cap && !sel && !free(pt.x + 7, pt.y - 13, tw, 14)) continue;
          placed.push([pt.x + 7, pt.y - 13, pt.x + 7 + tw, pt.y + 1]);
          shown.add("c:" + b.id);
          ctx.textAlign = "left";
          ctx.lineWidth = 3;
          ctx.strokeStyle = "rgba(8,12,20,0.72)";
          ctx.strokeText(b.name, pt.x + 7, pt.y - 6);
          ctx.fillStyle = "#ffffff";
          ctx.fillText(b.name, pt.x + 7, pt.y - 6);
        }
      }
    }
    if (q.layers.marcadores && q.markers && L2) {
      // Marcadores com o mesmo ícone do mapa plano; somem perto da borda do disco.
      const r = zoom > 1.2 ? 8 : zoom > 0.7 ? 6.5 : 5;
      ctx.textAlign = "center";
      for (const m of q.markers) {
        const pt = project(...toLonLat(m.x, m.y));
        if (!pt || pt.depth < 0.15) continue;
        ctx.globalAlpha = Math.min(1, (pt.depth - 0.15) * 4);
        drawMarkerGlyph(ctx, m, pt.x, pt.y, r, MARKER_TYPES[m.type].icon);
        placed.push([pt.x - r, pt.y - r, pt.x + r, pt.y + r]);
        // De perto, o nome embaixo do ícone (onde couber).
        if (q.layers.rotulos && zoom > 1.6 && pt.depth > 0.4) {
          ctx.font = "italic 500 10.5px Georgia, serif";
          const tw = ctx.measureText(m.name).width;
          if (free(pt.x - tw / 2, pt.y + r + 2, tw, 12)) {
            placed.push([pt.x - tw / 2, pt.y + r + 2, pt.x + tw / 2, pt.y + r + 14]);
            ctx.lineWidth = 3;
            ctx.strokeStyle = "rgba(8,12,20,0.72)";
            ctx.strokeText(m.name, pt.x, pt.y + r + 8);
            ctx.fillStyle = "#f1e3c8";
            ctx.fillText(m.name, pt.x, pt.y + r + 8);
          }
        }
      }
      ctx.globalAlpha = 1;
    }
    if (q.layers.rotulos && L1) {
      // Lagos e formações (cordilheiras, desertos, golfos…), por importância:
      // como no mapa plano, os detalhes do litoral só bem de perto, ilhas e
      // penínsulas a meia distância, serras, desertos e golfos sempre que couberem.
      type Lbl = {
        name: string;
        x: number;
        y: number;
        size: number;
        water: boolean;
        big: boolean;
        rank: number;
        angle: number;
      };
      const labels: Lbl[] = [];
      if (q.layers.rios)
        for (const l of q.vectors.lakeLabels)
          labels.push({
            name: l.name,
            x: l.x,
            y: l.y,
            size: l.area,
            water: true,
            big: false,
            rank: 1,
            angle: 0,
          });
      if (q.layers.geografia !== false)
        for (const ft of q.features ?? []) {
          const k = ft.kind;
          const small =
            k === "cabo" ||
            k === "falesia" ||
            k === "istmo" ||
            k === "delta" ||
            k === "estreito" ||
            k === "baia" ||
            k === "fiorde";
          const medium = k === "peninsula" || k === "ilha" || k === "planalto";
          if (small ? ppd < 8 || !L3 : medium ? ppd < 4.5 || !L2 : false) continue;
          labels.push({
            name: ft.name,
            x: ft.x,
            y: ft.y,
            size: ft.size,
            water: FEATURE_KINDS[k].water,
            big: k === "cordilheira" || k === "deserto" || k === "golfo" || k === "planalto",
            rank: small ? 0 : medium ? 1 : 2,
            angle: ft.angle,
          });
        }
      // Os que já apareciam no quadro anterior vêm primeiro: ao girar, um nome
      // não some porque outro passou a disputar o lugar (e volta no quadro
      // seguinte); depois, os mais importantes e os maiores.
      const prev = shownLabels.current;
      labels.sort(
        (a, b) => +prev.has(b.name) - +prev.has(a.name) || b.rank - a.rank || b.size - a.size,
      );
      ctx.textAlign = "center";
      for (const l of labels) {
        // Tamanho na tela (aprox.): raiz da área × pixels por grau.
        const span = Math.sqrt(l.size) * ppd;
        if (span < (l.big ? 34 : l.rank === 0 ? 14 : 46)) continue;
        const pt = project(...toLonLat(l.x, l.y));
        if (!pt || pt.depth < 0.35) continue;
        const fs = l.big ? Math.max(10, Math.min(16, span * 0.1)) : 10.5;
        const font = `italic ${l.big ? 600 : 500} ${fs}px Georgia, serif`;
        const text = l.big ? l.name.toUpperCase() : l.name;
        const fill = l.water ? "#bfe0ff" : "#f1e3c8";
        ctx.globalAlpha = Math.min(1, (pt.depth - 0.35) * 3);
        // Cordilheiras (e o que tem direção): o nome segue a forma e a curva da
        // esfera, ao longo de um arco pelo centro.
        if (l.angle) {
          ctx.font = font;
          const len = (ctx.measureText(text).width * 0.75 + fs) / ppd;
          const pts: [number, number][] = [];
          for (let i = -12; i <= 12; i++) {
            const t = (i / 12) * len;
            pts.push([l.x + Math.cos(l.angle) * t, l.y + Math.sin(l.angle) * t]);
          }
          const path = onScreen(pts, 0.35);
          const n = placed.length;
          if (
            path &&
            textOnPath(ctx, text, path.pts, {
              font,
              fill,
              halo: "rgba(8,12,20,0.72)",
              spacing: l.big ? fs * 0.18 : 0,
              smooth: 1,
              maxTurn: 0.9,
              free,
              placed,
            })
          ) {
            const [x0, y0, x1, y1] = placed[n]!;
            shown.add(l.name);
            hits.push({
              name: l.name,
              x: l.x,
              y: l.y,
              sx: (x0 + x1) / 2,
              sy: (y0 + y1) / 2,
              w: x1 - x0,
              h: y1 - y0,
            });
            ctx.globalAlpha = 1;
            continue;
          }
        }
        ctx.font = font;
        const tw = ctx.measureText(text).width;
        if (!free(pt.x - tw / 2, pt.y - fs / 2, tw, fs)) {
          ctx.globalAlpha = 1;
          continue;
        }
        placed.push([pt.x - tw / 2, pt.y - fs / 2, pt.x + tw / 2, pt.y + fs / 2]);
        shown.add(l.name);
        hits.push({ name: l.name, x: l.x, y: l.y, sx: pt.x, sy: pt.y, w: tw, h: fs });
        ctx.lineWidth = 3;
        ctx.strokeStyle = "rgba(8,12,20,0.72)";
        ctx.strokeText(text, pt.x, pt.y);
        ctx.fillStyle = fill;
        ctx.fillText(text, pt.x, pt.y);
        ctx.globalAlpha = 1;
      }
      // Rios principais: o nome ao longo do curso (o trecho do meio que se vê).
      if (q.layers.rios && q.riverNames && ppd > 3.2 && L2)
        for (const [k, name] of q.riverNames) {
          const r = q.vectors.rivers[k];
          if (!r || r.points.length < 8) continue;
          const a = Math.floor(r.points.length * 0.08);
          const b = Math.ceil(r.points.length * 0.95);
          const path = onScreen(r.points.slice(a, b), 0.4);
          if (!path) continue;
          ctx.globalAlpha = Math.min(1, (path.depth - 0.4) * 3);
          const n = placed.length;
          if (
            textOnPath(ctx, name, path.pts, {
              font: `italic 600 ${ppd > 9 ? 11.5 : 10}px Georgia, serif`,
              fill: "#cfe6ff",
              halo: "rgba(8,20,32,0.75)",
              spacing: 0.6,
              offset: -6,
              smooth: 10,
              maxTurn: 0.8,
              free,
              placed,
            })
          ) {
            const [x0, y0, x1, y1] = placed[n]!;
            shown.add(name);
            const mid = r.points[Math.floor((a + b) / 2)]!;
            hits.push({
              name,
              x: mid[0],
              y: mid[1],
              sx: (x0 + x1) / 2,
              sy: (y0 + y1) / 2,
              w: x1 - x0,
              h: y1 - y0,
            });
          }
          ctx.globalAlpha = 1;
        }
    }
    shownLabels.current = shown;
    labelHits.current = hits;
    // Pincel do terreno sob o mouse (círculo no tamanho do pincel, na esfera).
    const cur = cursor.current;
    if (q.editTool === "terreno" && cur && q.brush) {
      const cell = unproject(cur.x, cur.y);
      if (cell) {
        const [lon, lat] = toLonLat(cell[0], cell[1]);
        // Círculo geodésico (o mesmo que a pincelada pinta, também sobre os polos);
        // com a borda dura, um anel de dentro marca a parte de força cheia.
        const ring = (rr: number) => {
          ctx.beginPath();
          let first = true;
          for (let k = 0; k <= 64; k++) {
            const a = (k / 64) * Math.PI * 2;
            const pl = Math.asin(
              Math.sin(lat) * Math.cos(rr) + Math.cos(lat) * Math.sin(rr) * Math.cos(a),
            );
            const pn =
              lon +
              Math.atan2(
                Math.sin(a) * Math.sin(rr) * Math.cos(lat),
                Math.cos(rr) - Math.sin(lat) * Math.sin(pl),
              );
            const s = project(pn, pl);
            if (!s) continue;
            if (first) ctx.moveTo(s.x, s.y);
            else ctx.lineTo(s.x, s.y);
            first = false;
          }
        };
        ring(q.brush * DEG);
        ctx.strokeStyle = "rgba(255,255,255,0.9)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        if (q.brushCore && q.brushCore > 0.05) {
          ring(q.brush * q.brushCore * DEG);
          ctx.strokeStyle = "rgba(255,255,255,0.45)";
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }
    }
  };
  const request = () => {
    if (!frame.current) frame.current = requestAnimationFrame(draw);
  };

  /*
   * Zoom além da textura nítida (PX_HI pixels por célula): quando o giro para,
   * assa o trecho visível na resolução da tela, em vários workers, com costa,
   * rios e fronteiras por cima na mesma escala, e troca de uma vez quando está
   * pronto (até lá fica o trecho anterior ou a textura nítida, sem blocos).
   */
  const detail = useRef<{ x: number; y: number; w: number; h: number; res: number } | null>(null);
  const lastView = useRef("");
  const detailJob = useRef<{ cancel(): void } | null>(null);
  const detailTimer = useRef(0);
  const scheduleDetail = () => {
    window.clearTimeout(detailTimer.current);
    detailTimer.current = window.setTimeout(buildDetail, 90);
  };
  const polarDetail = useRef<{ pole: 1 | -1; far: number; res: number } | null>(null);
  /**
   * Zoom de perto sobre um polo: assa um disco em volta do polo (projeção
   * azimutal, nos workers) e põe por cima, reprojetadas, as linhas (costa, rios,
   * fronteiras) desenhadas em longitude e latitude só na calota.
   */
  const buildPolar = (want: number, pole: 1 | -1, farDeg: number) => {
    const g = glRef.current;
    const q = props.current;
    if (!g || !q.bakePolar) return;
    const pd = polarDetail.current;
    if (pd && pd.pole === pole && pd.far >= farDeg && pd.res >= want * 0.8) return;
    detailJob.current?.cancel();
    // Raio do disco com folga (arrastar um pouco não sai dele).
    const far = Math.min(40, farDeg * 1.3 + 0.5);
    const rad = far * DEG;
    const n = Math.min(2048, maxTexture || 2048, Math.ceil(2 * far * want));
    const res = n / 2 / far;
    let cancelled = false;
    const job = q.bakePolar({ pole, rad, n });
    detailJob.current = {
      cancel() {
        cancelled = true;
        job.cancel();
      },
    };
    void job.promise.then((raw) => {
      if (!raw || cancelled) return;
      // Linhas da calota em longitude e latitude (fundo transparente)…
      const capRows = Math.min(ROWS, Math.ceil(far) + 2);
      const vr = Math.max(4, Math.min(res, 45, Math.sqrt(8e6 / (COLS * capRows))));
      const y0 = pole === 1 ? 0 : ROWS - capRows;
      const lines = document.createElement("canvas");
      lines.width = Math.round(COLS * vr);
      lines.height = Math.round(capRows * vr);
      const cur = props.current;
      const lctx = lines.getContext("2d", { willReadFrequently: true })!;
      drawWorld(lctx, {
        map: cur.map,
        derived: cur.derived,
        base: cur.base,
        linesOnly: true,
        vectors: cur.vectors,
        view: { s: vr, x: 0, y: -y0 * vr },
        size: { w: lines.width, h: lines.height },
        layers: { ...cur.layers, cidades: false, rotulos: false, marcadores: false, grade: false },
        capitals: cur.capitals,
        meta: cur.meta,
        style: cur.style,
      });
      const L = lctx.getImageData(0, 0, lines.width, lines.height).data;
      const LW = lines.width;
      const LH = lines.height;
      const rctx = raw.getContext("2d")!;
      const img = rctx.getImageData(0, 0, n, n);
      const P = img.data;
      const cell = polarCell({ pole, rad, n });
      // …reprojetadas sobre o disco, em fatias (sem travar a tela).
      let row = 0;
      const slice = () => {
        if (cancelled) return;
        const until = performance.now() + 12;
        for (; row < n && performance.now() < until; row++)
          for (let i = 0; i < n; i++) {
            const [cx, cy] = cell(i, row);
            const lx = Math.floor(cx * vr);
            const ly = Math.floor((cy - y0) * vr);
            if (lx < 0 || lx >= LW || ly < 0 || ly >= LH) continue;
            const k = (ly * LW + lx) * 4;
            const a = L[k + 3]! / 255;
            if (a === 0) continue;
            const o = (row * n + i) * 4;
            // (canvas guarda cor pré-multiplicada desfeita: mistura direto)
            P[o] = P[o]! * (1 - a) + L[k]! * a;
            P[o + 1] = P[o + 1]! * (1 - a) + L[k + 1]! * a;
            P[o + 2] = P[o + 2]! * (1 - a) + L[k + 2]! * a;
          }
        if (row < n) {
          window.setTimeout(slice, 0);
          return;
        }
        const gg = glRef.current;
        if (!gg) return;
        rctx.putImageData(img, 0, 0);
        gg.gl.activeTexture(gg.gl.TEXTURE3);
        gg.gl.texImage2D(gg.gl.TEXTURE_2D, 0, gg.gl.RGBA, gg.gl.RGBA, gg.gl.UNSIGNED_BYTE, raw);
        gg.gl.activeTexture(gg.gl.TEXTURE0);
        gg.gl.uniform1f(gg.ppole, pole);
        gg.gl.uniform1f(gg.prad, rad);
        gg.gl.uniform1f(gg.pon, 1);
        gg.gl.uniform1f(gg.don, 0);
        detail.current = null;
        polarDetail.current = { pole, far: far / 1.3, res };
        request();
      };
      slice();
    });
  };
  const buildDetail = () => {
    const g = glRef.current;
    const q = props.current;
    const { w, h } = size.current;
    // Pintando ou recalculando: o mapa ainda vai mudar; assar agora seria jogar
    // trabalho fora (e travar a pintura). Assa quando o mapa assentar.
    if (!g || !q.bakeRegion || w < 10 || drag.current || q.busy) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const R = Math.min(w, h) * rot.current.zoom;
    const want = R * dpr * DEG; // pixels de tela por célula, no centro
    if (want <= (g.hiReady ? PX_HI : TEX) * 1.15) {
      if (detail.current || polarDetail.current) {
        g.gl.uniform1f(g.don, 0);
        g.gl.uniform1f(g.pon, 0);
        detail.current = null;
        polarDetail.current = null;
        request();
      }
      return;
    }
    // O que aparece na tela, em células (amostrando uma grade de pontos).
    const center = unproject(w / 2, h / 2);
    if (!center) return;
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    const N = 12;
    let farN = 0; // maior distância ao polo norte (e ao sul) entre os pontos vistos, em graus
    let farS = 0;
    for (let i = 0; i <= N; i++)
      for (let j = 0; j <= N; j++) {
        const pt = unproject((w * i) / N, (h * j) / N);
        if (!pt) continue;
        farN = Math.max(farN, (pt[1] / ROWS) * 180);
        farS = Math.max(farS, 180 - (pt[1] / ROWS) * 180);
        let dx = pt[0] - center[0];
        dx -= Math.round(dx / COLS) * COLS;
        x0 = Math.min(x0, center[0] + dx);
        x1 = Math.max(x1, center[0] + dx);
        y0 = Math.min(y0, pt[1]);
        y1 = Math.max(y1, pt[1]);
      }
    if (!Number.isFinite(x0)) return;
    // Folga em volta da tela: arrastar um pouco não sai do trecho já pronto.
    const mx = (x1 - x0) * 0.3 + 0.5;
    const my = (y1 - y0) * 0.3 + 0.5;
    // Vendo um polo, a tela pega quase todas as longitudes: o trecho dá a volta
    // inteira (antes parava em 95% e deixava uma cunha borrada saindo do polo).
    const span = x1 - x0 + mx * 2;
    const full = span > COLS * 0.8;
    // Sobre um polo, de perto: imagem própria, em volta do polo.
    // (também perto dele: lá o retângulo fica largo demais em longitude)
    if (q.bakePolar && Math.min(farN, farS) < 30 && (full || span > COLS * 0.25)) {
      buildPolar(want, farN < farS ? 1 : -1, Math.min(farN, farS));
      return;
    }
    const region = {
      x: full ? 0 : x0 - mx,
      y: Math.max(0, y0 - my),
      w: full ? COLS : span,
      h: 0,
    };
    region.h = Math.min(ROWS, y1 + my) - region.y;
    let res = Math.min(112, Math.ceil(want));
    // (nem maior que a textura que a placa de vídeo aceita: recusada, sai preta)
    const maxT = maxTexture || 4096;
    while (
      res > 1 &&
      (region.w * region.h * res * res > 9e6 || region.w * res > maxT || region.h * res > maxT)
    )
      res--;
    const d = detail.current;
    if (
      d &&
      d.res >= res * 0.8 &&
      (((region.x - d.x) % COLS) + COLS) % COLS <= d.w &&
      ((((region.x - d.x) % COLS) + COLS) % COLS) + region.w <= d.w &&
      region.y >= d.y - 0.01 &&
      region.y + region.h <= d.y + d.h + 0.01
    )
      return;
    detailJob.current?.cancel();
    const W = Math.ceil(region.w * res);
    const H = Math.ceil(region.h * res);
    let cancelled = false;
    const finish = (raw: HTMLCanvasElement | null) => {
      if (!raw || cancelled) return;
      // Costa, rios, estradas e fronteiras por cima, na mesma escala.
      const out = document.createElement("canvas");
      out.width = W;
      out.height = H;
      const cur = props.current;
      drawWorld(out.getContext("2d")!, {
        map: cur.map,
        derived: cur.derived,
        base: cur.base,
        detail: { canvas: raw, region: { ...region } },
        vectors: cur.vectors,
        view: { s: res, x: -region.x * res, y: -region.y * res },
        size: { w: W, h: H },
        layers: { ...cur.layers, cidades: false, rotulos: false, marcadores: false },
        capitals: cur.capitals,
        meta: cur.meta,
        style: cur.style,
      });
      const gg = glRef.current;
      if (!gg) return;
      gg.gl.activeTexture(gg.gl.TEXTURE1);
      gg.gl.texImage2D(gg.gl.TEXTURE_2D, 0, gg.gl.RGBA, gg.gl.RGBA, gg.gl.UNSIGNED_BYTE, out);
      gg.gl.activeTexture(gg.gl.TEXTURE0);
      const u = (((region.x / COLS) % 1) + 1) % 1;
      gg.gl.uniform4f(gg.drect, u, region.y / ROWS, region.w / COLS, region.h / ROWS);
      gg.gl.uniform1f(gg.don, 1);
      gg.gl.uniform1f(gg.pon, 0);
      polarDetail.current = null;
      detail.current = { ...region, res };
      request();
    };
    if (q.bakeAsync) {
      const job = q.bakeAsync(res, region);
      detailJob.current = {
        cancel() {
          cancelled = true;
          job.cancel();
        },
      };
      void job.promise.then(finish);
    } else {
      detailJob.current = {
        cancel() {
          cancelled = true;
        },
      };
      const bake = q.bakeRegion;
      window.setTimeout(() => finish(cancelled ? null : bake(res, region)), 0);
    }
  };
  useEffect(
    () => () => {
      window.clearTimeout(detailTimer.current);
      detailJob.current?.cancel();
    },
    [],
  );

  // Liga o WebGL uma vez.
  useEffect(() => {
    const c = glCanvas.current;
    if (!c) return;
    const g = makeGl(c);
    if (!g) {
      p.onFail();
      return;
    }
    glRef.current = g;
    sunLon.current = rot.current.lon - 0.9;
    const el = wrap.current!;
    const ro = new ResizeObserver(() => {
      size.current = { w: el.clientWidth, h: el.clientHeight };
      request();
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!p.busy) scheduleDetail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.busy]);
  // Textura nova (o mapa mudou) → sobe para a placa de vídeo e redesenha.
  useEffect(() => {
    const g = glRef.current;
    if (!g) return;
    const { gl } = g;
    gl.activeTexture(gl.TEXTURE0);
    const send = (
      t: WebGLTexture,
      canvas: HTMLCanvasElement,
      patch: { x: number; y: number; w: number; h: number }[] | null,
    ) => {
      gl.bindTexture(gl.TEXTURE_2D, t);
      if (patch) {
        const ctx = canvas.getContext("2d")!;
        for (const q of patch) {
          const img = ctx.getImageData(q.x, q.y, q.w, q.h);
          gl.texSubImage2D(gl.TEXTURE_2D, 0, q.x, q.y, gl.RGBA, gl.UNSIGNED_BYTE, img);
        }
      } else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    };
    send(g.loTex, texture, tex.patch);
    const hiOk = !!tex.hi && tex.hi.width <= maxTexture;
    if (hiOk) send(g.hiTex, tex.hi!, tex.hiPatch);
    g.hiReady = hiOk;
    g.usingHi = false;
    gl.bindTexture(gl.TEXTURE_2D, g.loTex);
    // O trecho de perto era do mapa antigo: sai até ser refeito (por baixo, a
    // textura nítida do planeta inteiro já está atualizada).
    gl.uniform1f(g.don, 0);
    gl.uniform1f(g.pon, 0);
    detail.current = null;
    polarDetail.current = null;
    scheduleDetail();
    request();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tex]);
  useEffect(() => {
    const g = glRef.current;
    if (!g) return;
    g.gl.activeTexture(g.gl.TEXTURE2);
    g.gl.texImage2D(g.gl.TEXTURE_2D, 0, g.gl.RGBA, g.gl.RGBA, g.gl.UNSIGNED_BYTE, reliefTex);
    g.gl.activeTexture(g.gl.TEXTURE0);
    request();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reliefTex]);

  // Seleção, camadas, nomes ou opções do globo mudaram → redesenha (é barato).
  useEffect(() => {
    request();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.selectedBurg, p.layers, p.map, p.features, p.markers, night, clouds, refLines]);

  // Gira sozinho e/ou anima as nuvens.
  useEffect(() => {
    if (!spin && !clouds) return;
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      clock.current += dt;
      if (spin) {
        rot.current.lon += (dt / 1000) * 0.18;
        draw();
      } else {
        // Só as nuvens: redesenha umas 10 vezes por segundo (leve).
        acc += dt;
        if (acc > 100 && !drag.current) {
          acc = 0;
          draw();
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spin, clouds]);

  /** Gira (e aproxima) suavemente até um ponto do planeta. */
  const flyTo = (x: number, y: number, zoomTo?: number) => {
    const [lon, lat] = toLonLat(x, y);
    const from = { ...rot.current };
    let dl = lon - from.lon;
    dl -= Math.round(dl / (2 * Math.PI)) * 2 * Math.PI;
    const target = {
      lon: from.lon + dl,
      lat: Math.max(-85 * DEG, Math.min(85 * DEG, lat)),
      zoom: zoomTo ?? from.zoom,
    };
    setSpin(false);
    const start = performance.now();
    const dur = 900;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / dur);
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      rot.current.lon = from.lon + (target.lon - from.lon) * e;
      rot.current.lat = from.lat + (target.lat - from.lat) * e;
      rot.current.zoom = from.zoom * Math.pow(target.zoom / from.zoom, e);
      draw();
      if (t < 1) requestAnimationFrame(tick);
      else scheduleDetail();
    };
    requestAnimationFrame(tick);
  };

  const editing = !!p.editTool && p.editTool !== "mover";
  const local = (e: { clientX: number; clientY: number }) => {
    const r = overlay.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  /*
   * Toque: dois dedos aproximam/afastam (pinça) e giram o planeta (arrastando o
   * meio dos dedos), sem editar. Com uma ferramenta, o primeiro dedo só começa a
   * editar depois de um instante (ou de andar um pouco); se o segundo dedo chega
   * antes, nada foi pintado, e se chega depois, o traço é desfeito.
   */
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{
    d0: number;
    z0: number;
    mx: number;
    my: number;
    lon: number;
    lat: number;
  } | null>(null);
  const pendingEdit = useRef<{ e: PointerEvent; timer: number } | null>(null);
  const twoFingers = () => {
    const [a, b] = [...touches.current.values()];
    return {
      d: Math.hypot(a!.x - b!.x, a!.y - b!.y),
      mx: (a!.x + b!.x) / 2,
      my: (a!.y + b!.y) / 2,
    };
  };
  const startEdit = (e: PointerEvent) => {
    const pe = pendingEdit.current;
    if (pe) window.clearTimeout(pe.timer);
    pendingEdit.current = null;
    const d = drag.current;
    if (!d?.edit || d.started) return;
    d.started = true;
    const l = local(e);
    const cell = unproject(l.x, l.y);
    if (cell) p.onEdit?.("down", cell[0], cell[1], e);
  };
  const onDown = (e: PointerEvent) => {
    if (e.pointerType === "touch") {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.current.size >= 2) {
        const pe = pendingEdit.current;
        if (pe) window.clearTimeout(pe.timer);
        pendingEdit.current = null;
        if (drag.current?.edit && drag.current.started) p.onEdit?.("cancel", 0, 0, e);
        drag.current = null;
        const t = twoFingers();
        pinch.current = {
          d0: Math.max(1, t.d),
          z0: rot.current.zoom,
          mx: t.mx,
          my: t.my,
          lon: rot.current.lon,
          lat: rot.current.lat,
        };
        setSpin(false);
        return;
      }
    }
    (e.target as Element).setPointerCapture(e.pointerId);
    // Com uma ferramenta de edição: o botão esquerdo edita; o direito, o do meio
    // ou Shift + arrastar giram o planeta.
    const edit = editing && e.button === 0 && !e.shiftKey;
    drag.current = {
      x: e.clientX,
      y: e.clientY,
      lon: rot.current.lon,
      lat: rot.current.lat,
      moved: false,
      edit,
      started: false,
    };
    setSpin(false);
    if (!edit) return;
    if (e.pointerType === "touch")
      pendingEdit.current = { e, timer: window.setTimeout(() => startEdit(e), 120) };
    else startEdit(e);
  };
  const onMove = (e: PointerEvent) => {
    if (touches.current.has(e.pointerId))
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pc = pinch.current;
    if (pc) {
      if (touches.current.size >= 2) {
        const t = twoFingers();
        const { R } = geom();
        rot.current.zoom = Math.max(0.25, Math.min(6, (pc.z0 * t.d) / pc.d0));
        rot.current.lon = pc.lon - (t.mx - pc.mx) / R;
        rot.current.lat = Math.max(-85 * DEG, Math.min(85 * DEG, pc.lat + (t.my - pc.my) / R));
        request();
      }
      return;
    }
    const l = local(e);
    cursor.current = l;
    const d = drag.current;
    // Dedo que andou antes do tempo: começa a editar já (do ponto em que tocou).
    if (d?.edit && !d.started && pendingEdit.current) {
      if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 6)
        startEdit(pendingEdit.current.e);
      else return;
    }
    if (d && !d.edit) {
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
      const { R } = geom();
      rot.current.lon = d.lon - dx / R;
      rot.current.lat = Math.max(-85 * DEG, Math.min(85 * DEG, d.lat + dy / R));
      request();
      return;
    }
    const cell = unproject(l.x, l.y);
    if (d?.edit && cell) p.onEdit?.("move", cell[0], cell[1], e);
    if (editing) request();
    // Sobre um marcador: manda a posição exata dele (para mostrar a lenda).
    const q = props.current;
    if (q.layers.marcadores && q.markers) {
      for (const m of q.markers) {
        const s = project(...toLonLat(m.x, m.y));
        if (s && Math.hypot(s.x - l.x, s.y - l.y) < 9) {
          p.onHover(m.x, m.y);
          return;
        }
      }
    }
    p.onHover(cell?.[0] ?? null, cell?.[1] ?? null);
  };
  const onUp = (e: PointerEvent) => {
    touches.current.delete(e.pointerId);
    if (pinch.current) {
      // Fim da pinça (quando sai o último dedo): nada de clique nem de edição.
      if (touches.current.size === 0) pinch.current = null;
      drag.current = null;
      scheduleDetail();
      return;
    }
    // Toque rápido com uma ferramenta: edita no ponto (uma pincelada).
    if (pendingEdit.current) startEdit(pendingEdit.current.e);
    const d = drag.current;
    drag.current = null;
    scheduleDetail();
    if (d?.edit) {
      const l = local(e);
      const cell = unproject(l.x, l.y);
      p.onEdit?.("up", cell?.[0] ?? 0, cell?.[1] ?? 0, e);
      return;
    }
    if (d && !d.moved) {
      const l = local(e);
      // Clique num nome (formação, lago): trocar o nome ali mesmo.
      const hit = p.onPickName
        ? labelHits.current.find(
            (t) => Math.abs(t.sx - l.x) <= t.w / 2 + 3 && Math.abs(t.sy - l.y) <= t.h / 2 + 3,
          )
        : undefined;
      if (hit) return p.onPickName!(hit.name, hit.x, hit.y, hit.sx, hit.sy);
      let best: { x: number; y: number; d: number } | null = null;
      for (const b of p.map.burgs) {
        const q = project(...toLonLat(b.x, b.y));
        if (!q) continue;
        const dist = Math.hypot(q.x - l.x, q.y - l.y);
        if (dist < 9 && (!best || dist < best.d)) best = { x: b.x, y: b.y, d: dist };
      }
      if (best) return p.onPick(best.x, best.y);
      const cell = unproject(l.x, l.y);
      if (cell) p.onPick(cell[0], cell[1]);
    }
  };
  const zoom = (f: number) => {
    rot.current.zoom = Math.max(0.25, Math.min(6, rot.current.zoom * f));
    request();
  };
  const onWheel = (e: WheelEvent) => zoom(e.deltaY > 0 ? 0.9 : 1.1);
  const onDouble = (e: MouseEvent) => {
    if (editing) return;
    const l = local(e);
    const cell = unproject(l.x, l.y);
    if (cell) flyTo(cell[0], cell[1], Math.min(6, rot.current.zoom * 1.8));
  };

  /** Imagem do globo como está na tela (esfera + nomes), em PNG. */
  const exportPng = async () => {
    const g = glRef.current;
    const o = overlay.current;
    if (!g || !o || !p.onExport) return;
    draw(); // o desenho do WebGL só vale até o fim desta tarefa: copia já
    const c = document.createElement("canvas");
    c.width = o.width;
    c.height = o.height;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(g.gl.canvas as HTMLCanvasElement, 0, 0);
    ctx.drawImage(o, 0, 0);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
    if (blob) p.onExport(blob);
  };

  const places = p.places ?? [];
  const goTo = (text: string) => {
    const t = text.trim().toLowerCase();
    if (!t) return;
    const hit =
      places.find((pl) => pl.label.toLowerCase() === t) ??
      places.find((pl) => pl.label.toLowerCase().startsWith(t)) ??
      places.find((pl) => pl.label.toLowerCase().includes(t));
    if (hit) flyTo(hit.x, hit.y, Math.max(rot.current.zoom, 1.4));
  };

  return (
    <div className="globe" ref={wrap}>
      <canvas ref={glCanvas} className="globe-gl" aria-hidden="true" />
      <canvas
        ref={overlay}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onPointerLeave={() => {
          cursor.current = null;
          p.onHover(null, null);
          if (editing) request();
        }}
        onDoubleClick={onDouble}
        onContextMenu={(e) => e.preventDefault()}
        onWheel={onWheel}
        style={{ cursor: editing ? "crosshair" : undefined }}
        aria-label="Globo do planeta. Arraste para girar, roda do mouse para aproximar, clique duplo para ir até um ponto."
      />
      <form
        className="globe-search"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          goTo(query);
        }}
      >
        <input
          list="globe-places"
          value={query}
          placeholder="Ir até… (cidade, reino, formação)"
          aria-label="Ir até um lugar do planeta"
          onChange={(e) => {
            setQuery(e.target.value);
            if (places.some((pl) => pl.label === e.target.value)) goTo(e.target.value);
          }}
        />
        <datalist id="globe-places">
          {places.slice(0, 600).map((pl) => (
            <option key={`${pl.kind}:${pl.label}:${pl.x}`} value={pl.label}>
              {pl.kind}
            </option>
          ))}
        </datalist>
      </form>
      {editing && (
        <p className="globe-edit-hint">
          Editando no globo: clique e arraste para usar a ferramenta; Shift + arrastar (ou o botão
          direito) gira o planeta.
        </p>
      )}
      <div className="globe-scale" ref={scaleEl} aria-label="Escala no centro do globo">
        <span className="globe-scale-bar" />
        <span className="globe-scale-label" />
      </div>
      <div className="globe-tools">
        <button type="button" aria-label="Aproximar" onClick={() => zoom(1.25)}>
          +
        </button>
        <button type="button" aria-label="Afastar" onClick={() => zoom(1 / 1.25)}>
          −
        </button>
        <button
          type="button"
          aria-pressed={spin}
          title={spin ? "Parar de girar" : "Girar o planeta"}
          className={spin ? "on" : ""}
          onClick={() => setSpin(!spin)}
        >
          ⟳
        </button>
        <button
          type="button"
          aria-pressed={night}
          title={night ? "Luz de frente (sem noite)" : "Dia e noite, com as luzes das cidades"}
          className={night ? "on" : ""}
          onClick={() => {
            if (!night) sunLon.current = rot.current.lon - 0.9;
            setNight(!night);
          }}
        >
          ☾
        </button>
        <button
          type="button"
          aria-pressed={clouds}
          title={clouds ? "Esconder as nuvens" : "Mostrar as nuvens"}
          className={clouds ? "on" : ""}
          onClick={() => setClouds(!clouds)}
        >
          ☁
        </button>
        <button
          type="button"
          aria-pressed={refLines}
          title={
            refLines
              ? "Esconder equador, trópicos e círculos polares"
              : "Mostrar equador, trópicos e círculos polares"
          }
          className={refLines ? "on" : ""}
          onClick={() => setRefLines(!refLines)}
        >
          ◎
        </button>
        {p.onExport && (
          <button type="button" title="Exportar imagem do globo" onClick={() => void exportPng()}>
            ⤓
          </button>
        )}
      </div>
    </div>
  );
}
