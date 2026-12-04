import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type RefObject,
  type WheelEvent,
} from "react";
import type { Session } from "../../state/store";
import { useApp } from "../../state/store";
import { useWorldMap } from "../../state/worldMap";
import { useWorldNav } from "../../state/worldNav";
import { renameDocAndLinks } from "../../state/store";
import { renameDoc, setNoteFields } from "../../manuscript/tree";
import { distToPolyline } from "../../world/geom";
import { BurgDialog } from "./BurgDialog";
import {
  computeEconomy,
  SECTOR_COLORS,
  SECTORS,
  sectorLabel,
  WEALTH_COLORS,
  WEALTH_LABEL,
  type Sector,
  type Wealth,
} from "../../world/economy";
import {
  applyGlobal,
  BRUSHES,
  GLOBAL_TOOLS,
  brushFootprint,
  paintTerrain,
  BRUSH_CORE,
  settleOnLand,
  type BrushKind,
} from "../../world/terrain";
import { MarkerDialog } from "./MarkerDialog";
import { StateDialog } from "./StateDialog";
import { ClimateDialog } from "./ClimateDialog";
import { GlobeView } from "./GlobeView";
import { makeMarkovNamer, nameBase } from "../../world/names";
import {
  BIOMES,
  cellOf,
  COLS,
  DEFAULT_OPTIONS,
  deriveWorld,
  generateWorld,
  makeNamer,
  newId,
  ROWS,
  SEA,
  stateColor,
  TEMPLATES,
  type Burg,
  type Route,
  type WorldClimate,
  type UserMarker,
  type Era,
  ERAS,
  FORMS_BY_ERA,
  withEra,
  ROUTE_TYPES,
  type StateForm,
  type WorldState,
  CULTURE_TYPES,
  dCol,
  type Template,
  type WorldMap,
  type WorldOptions,
  kmPerCell,
  PLANET_SIZES,
  renamed,
} from "../../world/worldgen";
import {
  bakeBase,
  MAP_MODES,
  PX,
  PX_HI,
  type BaseRegion,
  buildProvinceVectors,
  buildVectors,
  coastPath,
  setBakeTexture,
  type MapMode,
} from "../../world/worldRender";
import { deriveSociety, MARKER_TYPES, MARKER_TYPES_BY_ERA, type Marker } from "../../world/society";
import { bigNumber, ruralPopulation, settlementInfo } from "../../world/settlement";
import { drawWorld, stateMask, type BurgMeta } from "./worldDraw";
import { PolarView } from "./PolarView";
import { AtlasView } from "./AtlasView";
import { deriveWorldAsync } from "../../world/deriveAsync";
import { bakeAsync, bakePolarAsync, type BakeInput, type BakeJob } from "../../world/bakeAsync";
import { bakeKey, encodeHi, loadHi, saveHi } from "../../world/hiCache";
import { serial } from "../../state/writes";
import { MarkerGlyph } from "./mapIcons";
import { MapLegend } from "./MapLegend";
import { WorldMiniMap } from "./WorldMiniMap";
import { areaKm2, fmtKm, pathKm, TRAVEL, travelTime } from "../../world/measure";
import { Icon } from "../common/Icon";
import { Select } from "../common/Select";

/*
 * Mapa-múndi do projeto: gera um mundo (continentes, clima, biomas, rios,
 * estados, cidades e estradas) e deixa editar tudo: pincel de relevo, cidades,
 * capitais, nomes e cores dos estados. Cidades podem ser ligadas a lugares do
 * Mundo.
 */

type Tool = "mover" | "terreno" | "cidade" | "marcador" | "rota" | "medir";

const TOOLS: { value: Tool; icon: string; label: string; hint: string }[] = [
  {
    value: "mover",
    icon: "grip",
    label: "Mover",
    hint: "Arraste para mover, clique para escolher",
  },
  {
    value: "terreno",
    icon: "wave",
    label: "Terreno",
    hint: "Editar o terreno: terra, mar, montanhas, neve, lagos… (o mapa se refaz sozinho)",
  },
  { value: "cidade", icon: "pin", label: "Cidade", hint: "Clique em terra para pôr uma cidade" },
  {
    value: "marcador",
    icon: "star",
    label: "Marcador",
    hint: "Clique no mapa para pôr um marcador (ruínas, mina, caverna…)",
  },
  {
    value: "rota",
    icon: "link",
    label: "Rota",
    hint: "Clique para marcar o caminho; Enter (ou duplo clique) conclui",
  },
  {
    value: "medir",
    icon: "ruler",
    label: "Medir",
    hint: "Régua: clique para marcar pontos e ver a distância, a área e o tempo de viagem",
  },
];

const LAYERS = [
  ["rios", "Rios"],
  ["estradas", "Rotas e estradas"],
  ["fronteiras", "Fronteiras"],
  ["estados", "Cor dos estados"],
  ["provincias", "Províncias"],
  ["cidades", "Cidades"],
  ["marcadores", "Marcadores"],
  ["geografia", "Formações"],
  ["grade", "Grade"],
  ["rotulos", "Nomes"],
] as const;
type Layer = (typeof LAYERS)[number][0];

type CellBox = { x0: number; y0: number; x1: number; y1: number };
/** Junta dois trechos (em células; a longitude dá a volta no planeta). */
export function unionBox(a: CellBox | undefined | null, b: CellBox): CellBox {
  if (!a) return { ...b };
  // Mesma volta do planeta que o trecho já marcado.
  const shift = Math.round((a.x0 + a.x1 - b.x0 - b.x1) / 2 / COLS) * COLS;
  const x0 = Math.min(a.x0, b.x0 + shift);
  const x1 = Math.max(a.x1, b.x1 + shift);
  return x1 - x0 >= COLS
    ? { x0: 0, x1: COLS, y0: Math.min(a.y0, b.y0), y1: Math.max(a.y1, b.y1) }
    : { x0, x1, y0: Math.min(a.y0, b.y0), y1: Math.max(a.y1, b.y1) };
}

/** Altura (0–255) em metros, como no texto sob o mouse. */
const metresOf = (h: number) =>
  h >= SEA ? Math.round(((h - SEA) / 127) ** 1.6 * 5200) : -Math.round(((SEA - h) / SEA) * 4000);
const fmtM = (m: number) => `${m.toLocaleString("pt-BR")} m`;

const newSeed = () => Math.floor(Math.random() * 2 ** 32);

/** Abas do painel lateral do mapa: a principal (Mundo) e as demais. */
const PANEL_TABS = [
  ["mundo", "Mundo"],
  ["rotas", "Rotas"],
  ["lugares", "Lugares"],
  ["legendas", "Legendas"],
] as const;
type PanelTab = (typeof PANEL_TABS)[number][0];

interface Snapshot {
  name: string;
  heights: Uint8Array;
  burgs: Burg[];
  states: WorldMap["states"];
  routes?: Route[];
  cultures?: WorldMap["cultures"];
  climate?: WorldClimate;
  markers?: UserMarker[];
  hiddenMarkers?: string[];
  names?: Record<string, string>;
  views?: WorldMap["views"];
}

export function WorldMapView({ session }: { session: Session }) {
  const { map, loaded, focusBurg } = useWorldMap();
  const setMap = useWorldMap((s) => s.set);
  useEffect(() => {
    void useWorldMap.getState().load();
  }, [session.root]);

  if (!loaded) return <div className="editor-state">Abrindo o mapa…</div>;
  if (!map)
    return (
      <NewWorld
        onCreate={(m) => {
          setMap(m);
          void useWorldMap.getState().reconcile();
        }}
        title={session.project.title}
      />
    );
  return <WorldEditor key={session.root} session={session} map={map} focusBurg={focusBurg} />;
}

/** Menor zoom em que o planeta cobre a área inteira. */
/** "Reino de Faia", "Império de Goura", "República de Seel"… */
function fullStateName(s: WorldState) {
  return `${s.form ?? "Reino"} de ${s.name}`;
}

/** Zoom de 100%: o planeta inteiro cabe na área, sem rolagem. */
function fitScale(size: { w: number; h: number }) {
  return Math.min(size.w / COLS, size.h / ROWS) || 1;
}

/**
 * Limita a vista: nunca menos que 100% (o planeta inteiro) e sem rolar além das
 * bordas. Na direção em que o planeta não enche a área, ele fica centralizado
 * (a sobra é pintada como continuação do mar polar, sem faixas vazias).
 */
function clampView(v: { s: number; x: number; y: number }, size: { w: number; h: number }) {
  if (size.w < 1) return v;
  const s = Math.max(fitScale(size), v.s);
  const axis = (pos: number, span: number, room: number) =>
    span <= room ? (room - span) / 2 : Math.min(0, Math.max(room - span, pos));
  return { s, x: axis(v.x, COLS * s, size.w), y: axis(v.y, ROWS * s, size.h) };
}

/** Um sim/não lembrado no navegador (localStorage), com valor padrão se não der. */
function useStoredFlag(key: string, initial: boolean) {
  const [v, setV] = useState(() => {
    try {
      const s = localStorage.getItem(key);
      return s === null ? initial : s === "1";
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, v ? "1" : "0");
    } catch {
      /* sem armazenamento: só não lembra */
    }
  }, [key, v]);
  return [v, setV] as const;
}

/* ---------- Gerar ---------- */

function GenerateForm({
  initial,
  onGenerate,
  submitLabel,
}: {
  initial: Omit<WorldOptions, "seed">;
  onGenerate(o: WorldOptions): void;
  submitLabel: string;
}) {
  const [o, setO] = useState(initial);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="wm-form"
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        // Deixa a tela mostrar "Gerando…" antes do cálculo.
        setTimeout(() => {
          onGenerate({ ...o, seed: newSeed() });
          setBusy(false);
        }, 30);
      }}
    >
      <div className="wm-row">
        <span>Época</span>
        <div className="segmented wide wm-grid-2" role="radiogroup" aria-label="Época do mundo">
          {ERAS.map((e) => (
            <button
              key={e.value}
              type="button"
              role="radio"
              title={e.hint}
              aria-checked={(o.era ?? "fantasia") === e.value}
              onClick={() => setO({ ...o, era: e.value as Era })}
            >
              {e.label}
            </button>
          ))}
        </div>
      </div>
      <div className="wm-form-grid">
        <label className="wm-row">
          <span>Tipo de mundo</span>
          <Select
            value={o.template}
            options={TEMPLATES.map((t) => ({ value: t.value, label: t.label }))}
            onChange={(v) => v && setO({ ...o, template: v as Template })}
          />
        </label>
        <label className="wm-row">
          <span title="Tamanho do planeta">Tamanho</span>
          <Select
            value={String(o.size ?? 1)}
            options={PLANET_SIZES.map((p) => ({ value: String(p.value), label: p.label }))}
            onChange={(v) => setO({ ...o, size: Math.max(1, Number(v) || 1) })}
          />
        </label>
      </div>
      <p className="wm-hint">
        {(40075 * (o.size ?? 1)).toLocaleString("pt-BR")} km de volta no equador.
        {o.template === "terra" &&
          " Continentes, polos e clima como os da Terra; a forma muda a cada mapa."}
      </p>
      <label className="wm-row">
        <span>
          Terra firme: {Math.round(o.land * 100)}%
          {Math.round(o.land * 100) === 29 ? " (como a Terra)" : ""}
        </span>
        <input
          type="range"
          min={15}
          max={60}
          value={Math.round(o.land * 100)}
          onChange={(e) => setO({ ...o, land: +e.target.value / 100 })}
        />
      </label>
      <label className="wm-row">
        <span>Estados: {o.states}</span>
        <input
          type="range"
          min={1}
          max={20}
          value={o.states}
          onChange={(e) => setO({ ...o, states: +e.target.value })}
        />
      </label>
      <label className="wm-row">
        <span>Cidades: {o.burgs}</span>
        <input
          type="range"
          min={5}
          max={200}
          step={5}
          value={o.burgs}
          onChange={(e) => setO({ ...o, burgs: Math.max(+e.target.value, o.states) })}
        />
      </label>
      <label className="region-check">
        <input
          type="checkbox"
          checked={o.polar !== false}
          onChange={(e) => setO({ ...o, polar: e.target.checked })}
        />
        Terras nos polos (continente gelado no sul, ilhas no norte)
      </label>
      <button type="submit" className="btn primary" disabled={busy}>
        <Icon name="refresh" size={15} /> {busy ? "Gerando…" : submitLabel}
      </button>
    </form>
  );
}

function NewWorld({ onCreate, title }: { onCreate(m: WorldMap): void; title: string }) {
  return (
    <div className="wm-empty">
      <div className="wm-empty-card">
        <Icon name="globe" size={34} />
        <h2>Mapa-múndi</h2>
        <p>
          Gere o mapa do mundo de {title}: continentes, clima e biomas, rios, estados com
          fronteiras, cidades e estradas. Depois edite à vontade: pinte o relevo, crie cidades, mude
          capitais, nomes e cores, e ligue cidades aos lugares do Mundo.
        </p>
        <GenerateForm
          initial={DEFAULT_OPTIONS}
          submitLabel="Gerar mapa"
          onGenerate={(o) => onCreate(generateWorld(o, "Mundo"))}
        />
      </div>
    </div>
  );
}

/* ---------- Editor ---------- */

function WorldEditor({
  session,
  map,
  focusBurg,
}: {
  session: Session;
  map: WorldMap;
  focusBurg: string | null;
}) {
  const setMap = useWorldMap((s) => s.set);
  const setView = useApp((s) => s.setView);
  const [tool, setTool] = useState<Tool>("mover");
  /** Pontos da régua (em células do mapa). */
  const [measure, setMeasure] = useState<[number, number][]>([]);
  const [exportOpen, setExportOpen] = useState(false);
  const [mode, setMode] = useState<MapMode>("satelite");
  const [layers, setLayers] = useState<Record<Layer, boolean>>({
    rios: true,
    estradas: true,
    fronteiras: true,
    estados: true,
    cidades: true,
    rotulos: true,
    provincias: true,
    marcadores: true,
    geografia: true,
    grade: true,
  });
  const [brush, setBrush] = useState(8);
  const [brushKind, setBrushKind] = useState<BrushKind>("terra");
  const [strength, setStrength] = useState(2);
  /** Borda do pincel: 0 suave, 1 média, 2 dura. */
  const [hardness, setHardness] = useState(0);
  const hard = hardness / 2;
  // Ferramentas e painel de opções recolhíveis (lembrados neste computador).
  const [toolsOpen, setToolsOpen] = useStoredFlag("talia.mapa.ferramentas2", false);
  // Em tela estreita o painel começa fechado (abre por cima do mapa).
  const [panelOpen, setPanelOpen] = useStoredFlag(
    "talia.mapa.opcoes",
    typeof window === "undefined" || window.innerWidth > 900,
  );
  const [globe, setGlobe] = useStoredFlag("talia.mapa.globo", false);
  /** Vista dos polos (dois discos vistos de cima), por cima do plano. */
  // Vistas planas alternativas: os dois polos ou o atlas (projeções sem polos esticados).
  const [alt, setAlt] = useState<"polos" | "atlas" | null>(null);
  const poles = alt !== null;
  const root = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => {
    const on = () => setFullscreen(document.fullscreenElement === root.current);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  const [selected, setSelected] = useState<{
    kind: "burg" | "state" | "route" | "road" | "marker" | "name";
    id: string;
  } | null>(null);
  // Rota sendo desenhada (pontos de passagem em células).
  const [draft, setDraft] = useState<[number, number][]>([]);
  const [hover, setHover] = useState<string>("");
  const [showGen, setShowGen] = useState(false);
  const [panelTab, setPanelTab] = useState<PanelTab>("mundo");
  const [showClimate, setShowClimate] = useState(false);
  const undo = useRef<Snapshot[]>([]);
  const redo = useRef<Snapshot[]>([]);
  // Quantos passos há para desfazer/refazer (para os botões; as pilhas ficam em refs).
  const [hist, setHist] = useState({ undo: 0, redo: 0 });
  const syncHist = () => setHist({ undo: undo.current.length, redo: redo.current.length });

  // Altura viva durante o pincel (sem gravar a cada movimento).
  const [painted, setHeights] = useState<Uint8Array | null>(null);
  const heights = painted ?? map.heights;
  // Só o que muda a geografia refaz clima, rios e fronteiras (renomear não refaz).
  const geoKey =
    map.burgs.map((b) => `${b.id}:${b.x.toFixed(2)}:${b.y.toFixed(2)}`).join("|") +
    "#" +
    map.states.map((s) => s.capital).join("|") +
    "#" +
    map.options.seed +
    (map.options.era ?? "") +
    "#" +
    (map.routes ?? []).map((r) => `${r.id}:${r.type}:${r.points.join(";")}`).join("|") +
    "#" +
    JSON.stringify(map.climate ?? null);
  const colorKey = map.states.map((s) => s.color).join("|");
  const geoLive = useMemo(
    () => ({ ...map, heights: map.heights }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [map.heights, geoKey],
  );
  // Clima, rios e fronteiras: a primeira vez aqui mesmo; depois, num Web Worker,
  // para a interface não travar. Até o novo cálculo chegar, o mapa mostra o
  // anterior (`geo` e `derived` andam sempre juntos).
  const [worldCalc, setWorldCalc] = useState(() => ({ geo: geoLive, d: deriveWorld(geoLive) }));
  const clearPaint = useRef(false);
  useEffect(() => {
    if (worldCalc.geo === geoLive) return;
    let live = true;
    void deriveWorldAsync(geoLive).then((d) => {
      if (!live) return;
      setWorldCalc({ geo: geoLive, d });
      // A prévia da pintura fica até o mapa refeito chegar (sem piscar o antigo).
      if (clearPaint.current) {
        clearPaint.current = false;
        setHeights(null);
      }
    });
    return () => {
      live = false;
    };
  }, [geoLive, worldCalc.geo]);
  const geo = worldCalc.geo;
  const derived = worldCalc.d;
  const recalculating = worldCalc.geo !== geoLive;
  // Mundo novo (outra semente): até o cálculo chegar, nada do mapa antigo aparece.
  const [generating, setGenerating] = useState(false);
  const regenerating =
    generating || (recalculating && worldCalc.geo.options.seed !== geoLive.options.seed);
  // Províncias, religiões e marcadores (dependem também dos nomes e das formas de governo).
  const socKey =
    map.states.map((s) => s.form ?? "").join("|") +
    map.burgs.map((b) => b.name).join("|") +
    JSON.stringify([map.markers ?? [], map.hiddenMarkers ?? [], map.names ?? {}]);
  const society = useMemo(
    () =>
      deriveSociety(
        {
          ...geo,
          states: map.states,
          burgs: map.burgs,
          markers: map.markers,
          hiddenMarkers: map.hiddenMarkers,
          names: map.names,
        },
        derived,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [geo, derived, socKey],
  );
  const provinceVectors = useMemo(() => buildProvinceVectors(society, derived), [society, derived]);
  // Força da textura do terreno (lembrada neste computador).
  const [texture, setTexture] = useState(() => {
    try {
      const v = Number(localStorage.getItem("talia.mapa.textura"));
      return Number.isFinite(v) && localStorage.getItem("talia.mapa.textura") !== null ? v : 1;
    } catch {
      return 1;
    }
  });
  setBakeTexture(texture);
  const baseMain = useMemo(
    () =>
      mode === "economia" || mode === "riqueza"
        ? null
        : bakeBase({ ...geo, states: map.states }, derived, mode, layers.estados, undefined, {
            cells: society.religion,
            colors: society.religions.map((r) => r.color),
          }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [geo, derived, mode, layers.estados, colorKey, mode === "religioes" ? society : null, texture],
  );
  const fullVectors = useMemo(() => buildVectors(geo, derived), [geo, derived]);
  const vectors = useMemo(() => {
    const v = painted ? { ...fullVectors, coast: coastPath(painted) } : fullVectors;
    // Lagos que o autor renomeou.
    return map.names
      ? { ...v, lakeLabels: v.lakeLabels.map((l) => ({ ...l, name: renamed(map, l.name) })) }
      : v;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [painted, fullVectors, map.names]);

  const canvas = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  // tela = mapa * s + (x, y). O mapa plano sempre cobre a área toda e não passa
  // das bordas do planeta (sem faixas vazias nem rolagem infinita).
  const [rawView, setViewT] = useState({ s: 3, x: 0, y: 0 });
  const view = useMemo(() => clampView(rawView, size), [rawView, size]);
  const fitted = useRef(false);
  // Vista e tamanho atuais, para as animações (fora do render).
  const viewRef = useRef(view);
  const sizeRef = useRef(size);
  useEffect(() => {
    viewRef.current = view;
    sizeRef.current = size;
  }, [view, size]);
  /** Animação da vista em andamento: voo até um lugar, zoom suave ou inércia. */
  const anim = useRef<{ id: number; kind: "voo" | "roda" | "inercia" } | null>(null);
  const stopAnim = () => {
    if (anim.current) cancelAnimationFrame(anim.current.id);
    anim.current = null;
  };
  useEffect(() => () => stopAnim(), []);
  /** Voa (afastando e aproximando suavemente) até centralizar (cx, cy) na escala s1. */
  const flyTo = (cx: number, cy: number, s1: number, ms = 700) => {
    stopAnim();
    const v0 = viewRef.current;
    const sz = sizeRef.current;
    const s0 = v0.s;
    const c0x = (sz.w / 2 - v0.x) / s0;
    const c0y = (sz.h / 2 - v0.y) / s0;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const t0 = performance.now();
    const step = (now: number) => {
      const t = reduce ? 1 : Math.min(1, (now - t0) / ms);
      const e = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
      const s = s0 * (s1 / s0) ** e;
      const x = c0x + (cx - c0x) * e;
      const y = c0y + (cy - c0y) * e;
      setViewT({ s, x: sz.w / 2 - x * s, y: sz.h / 2 - y * s });
      anim.current = t < 1 ? { id: requestAnimationFrame(step), kind: "voo" } : null;
    };
    anim.current = { id: requestAnimationFrame(step), kind: "voo" };
  };

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      setSize({ w, h });
      // Na primeira vez, o planeta ocupa a área (sem as faixas vazias acima e
      // abaixo), aproximando no máximo 1,5× além da largura; o botão "mapa
      // inteiro" volta a mostrar tudo.
      if (!fitted.current && w > 50) {
        fitted.current = true;
        const s = Math.max(w / COLS, Math.min(h / ROWS, (w / COLS) * 1.5));
        setViewT({ s, x: (w - COLS * s) / 2, y: (h - ROWS * s) / 2 });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Chegou pedindo uma cidade (da ficha de um lugar): centraliza e seleciona,
  // depois de saber o tamanho real da tela.
  useEffect(() => {
    if (!focusBurg || size.w < 50) return;
    const b = map.burgs.find((x) => x.id === focusBurg);
    fitted.current = true;
    const raf = requestAnimationFrame(() => {
      useWorldMap.getState().focus(null);
      if (!b) return;
      const s = Math.max(6, Math.min(size.w / COLS, size.h / ROWS) * 2.5);
      setViewT({ s, x: size.w / 2 - b.x * s, y: size.h / 2 - b.y * s });
      setSelected({ kind: "burg", id: b.id });
    });
    return () => cancelAnimationFrame(raf);
  }, [focusBurg, map.burgs, size]);

  const capitals = useMemo(() => new Set(map.states.map((s) => s.capital)), [map.states]);

  // Mundo mudou (lugar renomeado, apagado…): o mapa acompanha.
  const notes = session.project.notes;
  useEffect(() => {
    void useWorldMap.getState().reconcile();
  }, [notes]);

  // Lugar do Mundo esperando um clique no mapa para virar cidade.
  const [placing, setPlacing] = useState<string | null>(null);

  // População e porto de cada cidade (tamanho do marcador e âncora).
  const meta = useMemo(() => {
    const m = new Map<string, BurgMeta>();
    const notesById = new Map(session.project.notes.map((n) => [n.id, n]));
    for (const b of map.burgs) {
      const info = settlementInfo(
        b,
        capitals.has(b.id),
        // O relevo do último cálculo (não o da pincelada em curso): pintar não
        // refaz população, economia nem as luzes do globo a cada movimento.
        geo.heights,
        derived,
        (b.noteId && notesById.get(b.noteId)?.fields) || {},
      );
      m.set(b.id, { population: info.population, port: info.elements.has("porto") });
    }
    return m;
  }, [map.burgs, capitals, geo.heights, derived, session.project.notes]);
  // Economia: vocação de cada cidade (pelo lugar, ou a escolhida na ficha) e dos estados.
  const economy = useMemo(() => {
    const notesById = new Map(session.project.notes.map((n) => [n.id, n]));
    const chosen = new Map<string, Sector>();
    for (const b of map.burgs) {
      const v = b.noteId ? notesById.get(b.noteId)?.fields?.vocacao : undefined;
      if (v && (SECTORS as readonly string[]).includes(v)) chosen.set(b.id, v as Sector);
    }
    const population = new Map([...meta].map(([id, m]) => [id, m.population]));
    const stateChoices = new Map<string, { vocacao?: Sector; riqueza?: Wealth }>();
    for (const s of map.states) {
      const f = s.noteId ? notesById.get(s.noteId)?.fields : undefined;
      if (!f) continue;
      const vocacao = (SECTORS as readonly string[]).includes(f.vocacao ?? "")
        ? (f.vocacao as Sector)
        : undefined;
      const riqueza = ["rico", "medio", "pobre"].includes(f.riqueza ?? "")
        ? (f.riqueza as Wealth)
        : undefined;
      if (vocacao || riqueza) stateChoices.set(s.id, { vocacao, riqueza });
    }
    return computeEconomy({ map, d: derived, society, population, chosen, stateChoices });
  }, [map, derived, society, meta, session.project.notes]);
  const base = useMemo(
    () =>
      baseMain ??
      bakeBase({ ...geo, states: map.states }, derived, mode, true, undefined, {
        cells: derived.owner,
        colors: map.states.map((s) =>
          mode === "riqueza"
            ? WEALTH_COLORS[economy.states.get(s.id)?.wealth ?? "medio"]
            : SECTOR_COLORS[economy.states.get(s.id)?.main ?? "agricultura"],
        ),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [baseMain, economy, mode, texture],
  );
  /**
   * Zoom de perto: a imagem do planeta (PX pixels por célula) fica borrada.
   * Assa só o trecho visível na resolução da tela, com textura fina, e põe por
   * cima. Refaz quando a vista sai do trecho, o zoom pede mais detalhe ou o
   * mapa muda (com um pequeno atraso, para não travar enquanto se arrasta).
   */
  const bakeInput = useMemo<BakeInput>(
    () => {
      const econ = mode === "economia" || mode === "riqueza";
      return {
        map: { states: map.states, cultures: geo.cultures },
        d: derived,
        mode,
        states: econ ? true : layers.estados,
        faith: econ
          ? {
              cells: derived.owner,
              colors: map.states.map((s) =>
                mode === "riqueza"
                  ? WEALTH_COLORS[economy.states.get(s.id)?.wealth ?? "medio"]
                  : SECTOR_COLORS[economy.states.get(s.id)?.main ?? "agricultura"],
              ),
            }
          : { cells: society.religion, colors: society.religions.map((r) => r.color) },
        texture,
      };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [base],
  );
  const bakeDetail = useMemo(
    () => (res: number, region: BaseRegion) =>
      bakeBase(
        bakeInput.map,
        bakeInput.d,
        bakeInput.mode,
        bakeInput.states,
        res,
        bakeInput.faith,
        region,
      ),
    [bakeInput],
  );
  /**
   * O planeta inteiro em alta resolução (PX_HI pixels por célula, com a textura
   * fina), assado em segundo plano em vários workers quando o mapa assenta. Vira
   * o fundo de todas as vistas; até ficar pronto (e enquanto o mapa muda), vale
   * a imagem comum. Só troca quando está inteiro, de uma vez.
   */
  const [hi, setHi] = useState<{
    canvas: HTMLCanvasElement;
    input: BakeInput;
    /** Só a área pintada foi refeita; o resto do planeta ainda vai ser conferido. */
    partial?: boolean;
  } | null>(null);
  /** Área pintada desde o último fundo nítido (para refazer só ela). */
  const [paintArea, setPaintArea] = useState<CellBox | null>(null);
  /**
   * Prévia da pintura: cópia do fundo nítido em que só o trecho pintado é
   * refeito. Fica depois de soltar, até o fundo nítido novo ficar pronto.
   */
  const [paintBase, setPaintBase] = useState<{
    canvas: HTMLCanvasElement;
    input: BakeInput;
    seed: number;
  } | null>(null);
  const paintCanvas = useRef<HTMLCanvasElement | null>(null);
  const mapBusy = !!painted || recalculating;
  const sameLook = (a: BakeInput, b: BakeInput) =>
    a.mode === b.mode && a.states === b.states && a.texture === b.texture;
  useEffect(() => {
    if (mapBusy || (hi?.input === bakeInput && !hi.partial)) return;
    let cancelled = false;
    let job: BakeJob | null = null;
    const input = bakeInput;
    // Depois de pintar: refaz só a área pintada (com folga para o clima e os
    // biomas em volta) e cola no fundo nítido que já existe. É o que aparece
    // logo; o planeta inteiro é conferido depois, em segundo plano.
    if (hi && hi.input !== input && paintArea && sameLook(hi.input, input)) {
      const m = 6;
      const y0 = Math.max(0, Math.floor(paintArea.y0) - m);
      const y1 = Math.min(ROWS, Math.ceil(paintArea.y1) + m);
      const x0 = Math.floor(paintArea.x0) - m;
      const w = Math.min(COLS, Math.ceil(paintArea.x1) + m - x0);
      job = bakeAsync(input, PX_HI, { x: x0, y: y0, w, h: y1 - y0 }, true);
      void job.promise.then((c) => {
        if (!c || cancelled) return;
        const out = document.createElement("canvas");
        out.width = hi.canvas.width;
        out.height = hi.canvas.height;
        const ctx = out.getContext("2d")!;
        ctx.drawImage(hi.canvas, 0, 0);
        for (const k of [-COLS, 0, COLS]) ctx.drawImage(c, (x0 + k) * PX_HI, y0 * PX_HI);
        setHi({ canvas: out, input, partial: true });
        setPaintArea(null);
        setPaintBase(null);
      });
      return () => {
        cancelled = true;
        job?.cancel();
      };
    }
    // O planeta inteiro: da imagem guardada no projeto, se ela for desta versão
    // do mapa; senão, assado nos workers (e guardado para a próxima vez).
    const fs = session.fs;
    const key = bakeKey(input);
    const partial = hi?.partial && hi.input === input;
    void (partial ? Promise.resolve(null) : loadHi(fs, input, key)).then((saved) => {
      if (cancelled) return;
      const done = (c: HTMLCanvasElement) => {
        setHi({ canvas: c, input });
        setPaintArea(null);
        setPaintBase(null);
      };
      if (saved) return done(saved);
      job = bakeAsync(input, PX_HI, { x: 0, y: 0, w: COLS, h: ROWS });
      void job.promise.then((c) => {
        if (!c || cancelled) return;
        done(c);
        void encodeHi(c).then((bytes) => {
          if (bytes) void serial(() => saveHi(fs, input.mode, key, bytes));
        });
      });
    });
    return () => {
      cancelled = true;
      job?.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bakeInput, mapBusy, hi]);
  const bakePolar = useMemo(
    () => (polar: { pole: 1 | -1; rad: number; n: number }) =>
      bakePolarAsync(bakeInput, polar, true),
    [bakeInput],
  );
  const bakeGlobe = useMemo(
    () => (res: number, region: BaseRegion) => bakeAsync(bakeInput, res, region, true),
    [bakeInput],
  );
  const sharp =
    paintBase && sameLook(paintBase.input, bakeInput) && paintBase.seed === geoLive.options.seed
      ? paintBase.canvas
      : hi && hi.input === bakeInput
        ? hi.canvas
        : base;
  const [detail, setDetail] = useState<{
    canvas: HTMLCanvasElement;
    region: BaseRegion;
    res: number;
    input: BakeInput;
  } | null>(null);
  const dpr = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
  // (com o fundo nítido pronto, só precisa de trecho além da resolução dele)
  const sharpScale = sharp.width / COLS;
  const wantDetail = !painted && view.s * dpr > sharpScale * 1.15;
  /** Trecho sendo assado nos workers (só aparece quando estiver inteiro). */
  const detailJob = useRef<{
    job: BakeJob;
    region: BaseRegion;
    res: number;
    input: BakeInput;
  } | null>(null);
  useEffect(() => () => detailJob.current?.job.cancel(), []);
  useEffect(() => {
    if (!wantDetail || size.w < 1) return;
    const res = Math.min(96, Math.ceil(view.s * dpr * 1.1));
    const vx = -view.x / view.s;
    const vy = -view.y / view.s;
    const vw = size.w / view.s;
    const vh = size.h / view.s;
    const covers = (d: { region: BaseRegion; res: number; input: BakeInput } | null) =>
      !!d &&
      d.input === bakeInput &&
      d.res >= res * 0.8 &&
      vx >= d.region.x &&
      vy >= d.region.y - 0.01 &&
      vx + vw <= d.region.x + d.region.w &&
      vy + vh <= d.region.y + d.region.h + 0.01;
    if (covers(detail) || covers(detailJob.current)) return;
    const t = setTimeout(() => {
      // Uma margem em volta, para arrastar um pouco sem refazer.
      const mx = vw * 0.4;
      const my = vh * 0.4;
      const y0 = Math.max(0, vy - my);
      const y1 = Math.min(ROWS, vy + vh + my);
      const region = { x: vx - mx, y: y0, w: vw + mx * 2, h: Math.max(0.5, y1 - y0) };
      let r = res;
      while (r > PX && region.w * region.h * r * r > 8e6) r--;
      // Assado em paralelo, fora da interface; o trecho anterior (ou o fundo
      // nítido) fica na tela até o novo ficar pronto inteiro.
      detailJob.current?.job.cancel();
      const job = bakeAsync(bakeInput, r, region, true);
      const input = bakeInput;
      detailJob.current = { job, region, res: r, input };
      void job.promise.then((canvas) => {
        if (detailJob.current?.job === job) detailJob.current = null;
        if (canvas) setDetail({ canvas, region, res: r, input });
      });
    }, 60);
    return () => clearTimeout(t);
  }, [wantDetail, view, size, bakeInput, detail, dpr]);
  const detailShown = wantDetail && detail && detail.input === bakeInput ? detail : null;

  // População do mundo: as cidades do mapa mais o campo (pela área habitável e a época).
  const rural = useMemo(() => ruralPopulation(derived), [derived]);
  let cityPop = 0;
  for (const v of meta.values()) cityPop += v.population;
  const worldPop = rural + cityPop;

  const selectedStateIndex =
    selected?.kind === "state" ? map.states.findIndex((s) => s.id === selected.id) : -1;
  const highlight = useMemo(
    () => (selectedStateIndex >= 0 ? stateMask(derived, selectedStateIndex) : null),
    [derived, selectedStateIndex],
  );
  const [brushAt, setBrushAt] = useState<{ x: number; y: number } | null>(null);
  // Cidade sendo arrastada (só o marcador anda; o mapa se refaz ao soltar).
  const [dragging, setDragging] = useState<{ id: string; x: number; y: number } | null>(null);
  const shown = useMemo(
    () =>
      dragging
        ? {
            ...map,
            burgs: map.burgs.map((b) =>
              b.id === dragging.id ? { ...b, x: dragging.x, y: dragging.y } : b,
            ),
          }
        : map,
    [map, dragging],
  );
  const painterTool = tool === "terreno";
  // Marcador sendo arrastado: só o ícone anda; grava ao soltar.
  const [dragMarker, setDragMarker] = useState<{ key: string; x: number; y: number } | null>(null);
  const societyShown = useMemo(
    () =>
      dragMarker
        ? {
            ...society,
            markers: society.markers.map((m) =>
              m.key === dragMarker.key ? { ...m, x: dragMarker.x, y: dragMarker.y } : m,
            ),
          }
        : society,
    [society, dragMarker],
  );

  /** Imagem do planeta inteiro (com nomes e camadas) para a vista Atlas. */
  const atlasSource = useMemo(() => {
    if (alt !== "atlas" || globe) return null;
    const scale = 6;
    const c = document.createElement("canvas");
    c.width = COLS * scale;
    c.height = ROWS * scale;
    drawWorld(c.getContext("2d", { willReadFrequently: true })!, {
      map: shown,
      derived,
      base: sharp,
      vectors,
      view: { s: scale, x: 0, y: 0 },
      size: { w: c.width, h: c.height },
      layers: { ...layers, grade: false },
      society: societyShown,
      provinceVectors,
      capitals,
      meta,
      style: mode,
      single: true,
    });
    return c;
  }, [
    alt,
    globe,
    shown,
    derived,
    sharp,
    vectors,
    layers,
    societyShown,
    provinceVectors,
    capitals,
    meta,
    mode,
  ]);
  // Minimapa (quando aproximado) e a rosa dos ventos abaixo dele.
  const showMini = !globe && !poles && size.w > 600 && view.s > fitScale(size) * 1.3;
  // Desenho.
  useEffect(() => {
    const c = canvas.current;
    if (!c || size.w < 1) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(size.w * dpr);
    c.height = Math.round(size.h * dpr);
    const ctx = c.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawWorld(ctx, {
      map: shown,
      derived,
      base: sharp,
      vectors,
      view,
      size,
      layers,
      society: societyShown,
      provinceVectors,
      capitals,
      meta,
      zoomLevel: view.s / fitScale(size),
      selectedBurg: selected?.kind === "burg" ? selected.id : null,
      selectedRoute: selected?.kind === "route" ? selected.id : null,
      selectedMarker: selected?.kind === "marker" ? selected.id : null,
      selectedRoad: selected?.kind === "road" ? selected.id : null,
      draft: tool === "rota" ? draft : null,
      highlight,
      brush: painterTool && brushAt ? { ...brushAt, r: brush, core: BRUSH_CORE * hard } : null,
      furniture: true,
      compassY: showMini ? 238 : 100,
      single: true,
      detail: detailShown,
      style: mode,
    });
    if (tool === "medir" && measure.length) drawMeasure(ctx, measure, view);
  }, [
    hard,
    measure,
    mode,
    detailShown,
    sharp,
    paintBase,
    vectors,
    view,
    size,
    layers,
    shown,
    capitals,
    selected,
    derived,
    meta,
    highlight,
    painterTool,
    brushAt,
    brush,
    tool,
    draft,
    societyShown,
    provinceVectors,
    showMini,
  ]);

  /**
   * Exporta o mapa como imagem PNG: o planeta inteiro ou só a área vista, no
   * tamanho e com as camadas escolhidas.
   */
  const exportPng = async (opt: ExportOptions) => {
    const platform = useApp.getState().platform;
    if (!platform) return;
    const c = document.createElement("canvas");
    const visible = opt.region === "vista";
    const k = EXPORT_SIZES[opt.size]!;
    const w = visible ? Math.round(size.w * k.view) : COLS * k.planet;
    const h = visible ? Math.round(size.h * k.view) : ROWS * k.planet;
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d")!;
    if (visible) ctx.setTransform(k.view, 0, 0, k.view, 0, 0);
    drawWorld(ctx, {
      map,
      derived,
      base: sharp,
      vectors,
      view: visible ? view : { s: k.planet, x: 0, y: 0 },
      size: visible ? size : { w, h },
      layers: { ...layers, ...opt.layers },
      society: societyShown,
      provinceVectors,
      capitals,
      meta,
      style: mode,
      furniture: opt.furniture,
      single: visible,
      detail: visible ? detailShown : undefined,
    });
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
    if (blob) await savePng(blob, `${map.name || "Mapa"}.png`);
  };
  async function savePng(blob: Blob, name: string) {
    const platform = useApp.getState().platform;
    if (!platform) return;
    const data = new Uint8Array(await blob.arrayBuffer());
    await platform.saveFile(name, data, { name: "Imagem PNG", extensions: ["png"] });
  }
  /** Lugares para a busca do globo: cidades, reinos, formações, lagos e marcadores. */
  const globePlaces = useMemo(() => {
    const out: { label: string; kind: string; x: number; y: number }[] = [];
    for (const b of map.burgs) out.push({ label: b.name, kind: "Cidade", x: b.x, y: b.y });
    map.states.forEach((st, k) => {
      const l = vectors.labels[k];
      if (l) out.push({ label: st.name, kind: "Reino", x: l.x, y: l.y });
    });
    for (const f of society.geography.features)
      out.push({ label: f.name, kind: "Formação", x: f.x, y: f.y });
    for (const l of vectors.lakeLabels) out.push({ label: l.name, kind: "Lago", x: l.x, y: l.y });
    for (const m of society.markers) out.push({ label: m.name, kind: "Marcador", x: m.x, y: m.y });
    return out;
  }, [map.burgs, map.states, vectors, society]);

  /* ----- Edição ----- */

  const colorBefore = useRef<Snapshot | null>(null);
  const colorTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const snapshot = (): Snapshot => ({
    name: map.name,
    heights: map.heights,
    burgs: map.burgs,
    states: map.states,
    routes: map.routes ?? [],
    cultures: map.cultures,
    climate: map.climate,
    markers: map.markers,
    hiddenMarkers: map.hiddenMarkers,
    names: map.names,
    views: map.views,
  });
  /** Guarda o estado atual como um passo de desfazer. */
  const pushUndo = () => {
    undo.current = [...undo.current.slice(-29), snapshot()];
    redo.current = [];
    syncHist();
  };
  const commit = (next: WorldMap) => {
    pushUndo();
    // Lugares que saíram do mapa vão para a lixeira (se ninguém mexeu neles).
    const now = new Set([...next.burgs.map((b) => b.noteId), ...next.states.map((s) => s.noteId)]);
    const retire = [...map.burgs.map((b) => b.noteId), ...map.states.map((s) => s.noteId)].filter(
      (id): id is string => !!id && !now.has(id),
    );
    setMap(next);
    void useWorldMap.getState().reconcile({ retire });
  };
  // Renomear no mapa renomeia a ficha (o nome da ficha é o que vale).
  const renameLinked = async (noteId: string | undefined, name: string) => {
    if (noteId && session.project.notes.some((n) => n.id === noteId)) {
      // (também pode ser desfeito: o desfazer devolve o nome à ficha)
      pushUndo();
      await renameDocAndLinks((p) => renameDoc(p, noteId, name), noteId);
    }
  };

  const restore = (from: RefObject<Snapshot[]>, to: RefObject<Snapshot[]>) => {
    const s = from.current.pop();
    if (!s) return;
    to.current.push(snapshot());
    syncHist();
    setMap({
      ...map,
      ...s,
      routes: s.routes ?? map.routes,
      climate: s.climate,
      markers: s.markers,
      hiddenMarkers: s.hiddenMarkers,
      names: s.names,
      views: s.views,
    });
    // Cidades e estados ligados a fichas: o nome que vale é o da ficha, então
    // desfazer uma troca de nome renomeia a ficha de volta.
    const notes = new Set(session.project.notes.map((n) => n.id));
    const back: [string, string][] = [];
    for (const list of [s.burgs, s.states] as { id: string; name: string; noteId?: string }[][])
      for (const it of list) {
        const now = [...map.burgs, ...map.states].find((b) => b.id === it.id);
        if (it.noteId && notes.has(it.noteId) && now && now.name !== it.name)
          back.push([it.noteId, it.name]);
      }
    void (async () => {
      for (const [id, name] of back) await renameDocAndLinks((p) => renameDoc(p, id, name), id);
      // Desfazer uma exclusão traz o lugar de volta ao Mundo.
      await useWorldMap.getState().reconcile({ recreate: true });
    })();
  };
  /** Conclui a rota desenhada (marítima se começa ou termina na água). */
  const finishRoute = (pts = draft) => {
    setDraft([]);
    if (pts.length < 2) return;
    const wet = (p: [number, number]) => !derived.land[cellOf(p[0], p[1])];
    const r: Route = {
      id: newId("r"),
      name: "Nova rota",
      type: wet(pts[0]!) || wet(pts[pts.length - 1]!) ? "maritima" : "estrada",
      points: pts,
    };
    commit({ ...map, routes: [...(map.routes ?? []), r] });
    setSelected({ kind: "route", id: r.id });
    setTool("mover");
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, [contenteditable]")) return;
      if (tool === "medir" && measure.length) {
        if (e.key === "Backspace") return setMeasure(measure.slice(0, -1));
        if (e.key === "Escape") return setMeasure([]);
      }
      if (tool === "rota" && draft.length) {
        if (e.key === "Enter") return finishRoute();
        if (e.key === "Backspace") return setDraft(draft.slice(0, -1));
        if (e.key === "Escape") return setDraft([]);
      }
      if (e.key === "Escape") {
        // Esc: cancela o "pôr no mapa", fecha a janela da cidade, volta a Mover.
        if (placing) setPlacing(null);
        else if (selected) setSelected(null);
        else setTool("mover");
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) restore(redo, undo);
        else restore(undo, redo);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        restore(redo, undo);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  /** Nome novo no estilo da cultura do lugar (ou um nome genérico, sem cultura). */
  const nameFor = (cell: number) => {
    const c = map.cultures?.[derived.culture[cell]!];
    return c ? makeMarkovNamer(c.base, Date.now() & 0xffffff)() : makeNamer(Date.now())();
  };
  /** Ponto vindo do globo (editar no 3D): substitui a posição do mouse no plano. */
  const globePt = useRef<[number, number] | null>(null);
  const toMap = (e: { clientX: number; clientY: number }) => {
    if (globePt.current) return globePt.current;
    const r = canvas.current!.getBoundingClientRect();
    // A longitude dá a volta: o x volta para dentro do planeta (0 a COLS).
    const x = (e.clientX - r.left - view.x) / view.s;
    return [((x % COLS) + COLS) % COLS, (e.clientY - r.top - view.y) / view.s] as const;
  };
  /** Marcador sob o clique (só com a camada ligada). */
  const markerAt = (x: number, y: number) =>
    layers.marcadores
      ? society.markers.find((m) => Math.hypot(dCol(m.x, x), m.y - y) * view.s < 10)
      : undefined;
  const burgAt = (x: number, y: number) =>
    map.burgs.find((b) => Math.hypot(dCol(b.x, x), b.y - y) * view.s < 9);
  const near = (pts: [number, number][], x: number, y: number) =>
    Math.min(...[-COLS, 0, COLS].map((k) => distToPolyline([x + k, y], pts))) * view.s < 7;
  const routeAt = (x: number, y: number) => vectors.routes.find((r) => near(r.points, x, y));
  /** Estrada gerada (rodovia ou estrada) sob o clique: só quando o traço aparece bem. */
  const roadAt = (x: number, y: number) =>
    view.s > 2 && layers.estradas
      ? vectors.namedRoads.find((r) => near(r.points, x, y))
      : undefined;

  const paint = (h: Uint8Array, x: number, y: number, level?: number) =>
    // No globo o pincel é medido na esfera (perto dos polos, o círculo da grade
    // plana viraria uma faixa fina fora do lugar).
    paintTerrain(h, x, y, brush, brushKind, strength, level, !!globePt.current, hard);

  const drag = useRef<{
    x: number;
    y: number;
    vx: number;
    vy: number;
    moved: boolean;
    burg?: string;
    marker?: string;
  } | null>(null);
  const painting = useRef<{
    h: Uint8Array;
    last: number;
    level: number;
    /** Células pintadas desde a última prévia (o globo só redesenha esse trecho). */
    box?: { x0: number; y0: number; x1: number; y1: number };
    /** Tudo o que o traço pintou (para refazer só essa área do fundo nítido). */
    all?: { x0: number; y0: number; x1: number; y1: number };
    /** Prévia de antes do traço (volta a ela se o traço for desfeito). */
    prevPaint: typeof paintBase;
  } | null>(null);
  const [dirty, setDirty] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(
    null,
  );
  /** Junta a área de uma pincelada em (x, y) ao trecho a redesenhar. */
  const grow = (p: NonNullable<typeof painting.current>, x: number, y: number) => {
    const f = brushFootprint(x, y, brush, !!globePt.current);
    const g = { x0: f.x0, x1: f.x1, y0: f.y0, y1: f.y1 + 1 };
    p.box = unionBox(p.box, g);
    p.all = unionBox(p.all, g);
  };
  /** Desfaz o traço em andamento (um segundo dedo virou pinça): nada é gravado. */
  const cancelPaint = () => {
    const p = painting.current;
    if (!p) return;
    painting.current = null;
    paintCanvas.current = null;
    setHeights(null);
    setDirty(null);
    setPaintBase(p.prevPaint);
  };
  /** Mostra a prévia da pintura (e diz ao globo qual trecho mudou). */
  const showPaint = (p: NonNullable<typeof painting.current>) => {
    // O fundo nítido (ou o comum) com só o trecho pintado refeito: o resto do
    // mapa não perde resolução enquanto se pinta.
    let c = paintCanvas.current;
    if (!c) {
      c = document.createElement("canvas");
      c.width = sharp.width;
      c.height = sharp.height;
      c.getContext("2d")!.drawImage(sharp, 0, 0);
      paintCanvas.current = c;
    }
    const b = p.box;
    if (b) {
      const S = c.width / COLS;
      const x0 = Math.floor(b.x0) - 1;
      const x1 = Math.ceil(b.x1) + 1;
      const y0 = Math.max(0, Math.floor(b.y0) - 1);
      const y1 = Math.min(ROWS, Math.ceil(b.y1) + 1);
      const w = Math.min(COLS, x1 - x0);
      // (resolução limitada pelo tamanho do trecho, para a prévia não travar)
      const r = Math.max(1, Math.min(S, Math.floor(Math.sqrt(3e4 / (w * (y1 - y0))))));
      const tile = bakeBase(
        bakeInput.map,
        { ...derived, eff: p.h },
        bakeInput.mode,
        bakeInput.states,
        r,
        bakeInput.faith,
        { x: x0, y: y0, w, h: y1 - y0 },
      );
      const ctx = c.getContext("2d")!;
      ctx.imageSmoothingEnabled = true;
      for (const k of [-COLS, 0, COLS])
        ctx.drawImage(tile, (x0 + k) * S, y0 * S, w * S, (y1 - y0) * S);
    }
    setPaintBase({ canvas: c, input: bakeInput, seed: geoLive.options.seed });
    setHeights(p.h);
    setDirty(p.box ?? null);
    p.box = undefined;
  };
  // Dedos na tela (pinça para aproximar) e velocidade do arrasto (inércia).
  const touches = useRef(new Map<number, [number, number]>());
  const pinch = useRef<{ d0: number; mx: number; my: number; s0: number } | null>(null);
  const speed = useRef({ x: 0, y: 0, vx: 0, vy: 0, t: 0 });
  const pinchState = () => {
    const r = canvas.current!.getBoundingClientRect();
    const [a, b] = [...touches.current.values()] as [[number, number], [number, number]];
    return {
      d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1,
      cx: (a[0] + b[0]) / 2 - r.left,
      cy: (a[1] + b[1]) / 2 - r.top,
    };
  };
  const onCancel = (e: PointerEvent) => {
    touches.current.delete(e.pointerId);
    if (touches.current.size < 2) pinch.current = null;
    drag.current = null;
  };

  const onDown = (e: PointerEvent) => {
    stopAnim();
    if (e.pointerType === "touch" && !globePt.current) {
      touches.current.set(e.pointerId, [e.clientX, e.clientY]);
      if (touches.current.size >= 2) {
        // Dois dedos: pinça. Desiste do arrasto ou da pintura começados pelo primeiro.
        drag.current = null;
        cancelPaint();
        const p = pinchState();
        const v = viewRef.current;
        pinch.current = { d0: p.d, mx: (p.cx - v.x) / v.s, my: (p.cy - v.y) / v.s, s0: v.s };
        return;
      }
    }
    // Vindo do globo, o ponteiro fica com o globo: se o plano (escondido) o
    // capturasse, o resto do traço seria lido em coordenadas do plano e pintado
    // em outro lugar do mapa.
    if (!globePt.current) canvas.current!.setPointerCapture(e.pointerId);
    const [x, y] = toMap(e);
    if (tool === "mover") {
      const m = markerAt(x, y);
      const b = m ? undefined : burgAt(x, y);
      drag.current = {
        x: e.clientX,
        y: e.clientY,
        vx: view.x,
        vy: view.y,
        moved: false,
        burg: b?.id,
        marker: m?.key,
      };
    } else if (tool === "marcador") {
      const era = map.options.era ?? "fantasia";
      const type = MARKER_TYPES_BY_ERA[era][4]!; // ruínas / sítio arqueológico
      const m: UserMarker = {
        id: newId("m"),
        type,
        name: `${MARKER_TYPES[type].label} ${nameFor(cellOf(x, y))}`,
        legend: "",
        x,
        y,
      };
      commit({ ...map, markers: [...(map.markers ?? []), m] });
      setSelected({ kind: "marker", id: m.id });
      setTool("mover");
    } else if (tool === "rota") {
      // Cada clique marca um ponto (perto de uma cidade, encaixa nela); duplo clique conclui.
      const b = burgAt(x, y);
      const pt: [number, number] = b ? [b.x, b.y] : [x, y];
      const last = draft[draft.length - 1];
      if (e.detail >= 2 || (last && Math.hypot(last[0] - pt[0], last[1] - pt[1]) * view.s < 4))
        finishRoute(last ? draft : [...draft, pt]);
      else setDraft([...draft, pt]);
    } else if (tool === "medir") {
      setMeasure((m) => [...m, [x, y]]);
    } else if (tool === "cidade") {
      const c = cellOf(x, y);
      if (!derived.land[c]) return;
      const placed = placing ? session.project.notes.find((n) => n.id === placing) : undefined;
      const b: Burg = placed
        ? { id: newId("c"), name: placed.title, x, y, noteId: placed.id }
        : { id: newId("c"), name: nameFor(cellOf(x, y)), x, y };
      commit({ ...map, burgs: [...map.burgs, b] });
      setSelected({ kind: "burg", id: b.id });
      if (placed) {
        setPlacing(null);
        setTool("mover");
      }
    } else {
      const level = Math.max(heights[cellOf(x, y)]!, SEA + 2);
      const p = {
        h: paint(heights, x, y, level),
        last: performance.now(),
        level,
        prevPaint: paintBase,
      };
      painting.current = p;
      grow(p, x, y);
      showPaint(p);
    }
  };
  /** Bioma, reino, altitude e coordenadas do ponto sob o mouse. */
  const hoverText = (x: number | null, y: number | null) => {
    if (x === null || y === null || y < 0 || y >= ROWS) return "";
    const c = cellOf(x, y);
    const h = heights[c]!;
    const owner = derived.owner[c]! >= 0 ? map.states[derived.owner[c]!] : undefined;
    const st = owner ? fullStateName(owner) : null;
    const cu = map.cultures?.[derived.culture[c]!]?.name;
    const metres = metresOf(h);
    // Pincel do terreno: quanto o ponto sob o centro sobe ou desce numa pincelada.
    let preview = "";
    if (painterTool && !painting.current) {
      const level = Math.max(h, SEA + 2);
      const after = paint(heights, x, y, level)[c]!;
      if (after !== h) preview = `Pincel: ${fmtM(metresOf(h))} → ${fmtM(metresOf(after))}`;
    }
    const lat = 90 - (y / ROWS) * 180;
    const lon = (x / COLS) * 360 - 180;
    const coord = `${Math.abs(lat).toFixed(0)}°${lat >= 0 ? "N" : "S"} ${Math.abs(lon).toFixed(0)}°${lon >= 0 ? "L" : "O"}`;
    // Marcador sob o mouse: nome e lenda.
    if (layers.marcadores) {
      const r = 9 / view.s;
      const m = society.markers.find((m) => Math.hypot(m.x - x, m.y - y) < r);
      if (m) return `${MARKER_TYPES[m.type].label}: ${m.name} — ${m.legend}`;
    }
    // Formação geográfica sob o mouse: nome, tipo e como surgiu.
    const gf = layers.geografia
      ? society.geography.features[society.geography.featureAt[c]!]
      : undefined;
    if (gf) return `${gf.name} — ${gf.legend}`;
    const prov = society.provinces[society.province[c]!]?.name;
    const rel = society.religions[society.religion[c]!]?.name;
    const lake = derived.lake[c]! >= 0 ? derived.lakes[derived.lake[c]!] : undefined;
    if (preview) return [preview, coord].join(" · ");
    if (lake && painted === null)
      return [
        renamed(map, lake.name),
        lake.salty ? "água salgada, sem saída" : "água doce",
        st,
        coord,
      ]
        .filter(Boolean)
        .join(" · ");
    return [
      h >= SEA
        ? BIOMES[derived.biome[c]!]!.name
        : derived.temp[c]! < 0.16
          ? "Mar congelado"
          : "Mar",
      st,
      prov,
      cu ? `povo ${cu}` : null,
      rel,
      `${metres.toLocaleString("pt-BR")} m`,
      `${Math.round(derived.tempC[c]!)}°C`,
      coord,
    ]
      .filter(Boolean)
      .join(" · ");
  };

  const onMove = (e: PointerEvent) => {
    if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, [e.clientX, e.clientY]);
    const pc = pinch.current;
    if (pc && touches.current.size >= 2) {
      const p = pinchState();
      const s = Math.max(fitScale(size), Math.min(40, (pc.s0 * p.d) / pc.d0));
      setViewT(clampView({ s, x: p.cx - pc.mx * s, y: p.cy - pc.my * s }, size));
      return;
    }
    const [x, y] = toMap(e);
    setHover(hoverText(x, y));
    if (tool === "mover" && !drag.current)
      canvas.current!.style.cursor = markerAt(x, y) || burgAt(x, y) ? "pointer" : "";
    const d = drag.current;
    if (d) {
      if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 4) d.moved = true;
      if (d.moved && d.marker) setDragMarker({ key: d.marker, x, y });
      else if (d.moved && d.burg) {
        // Arrastar uma cidade a muda de lugar (só em terra); o mapa se refaz ao soltar.
        if (heights[cellOf(x, y)]! >= SEA) setDragging({ id: d.burg, x, y });
      } else if (d.moved) {
        setViewT((v) =>
          clampView({ ...v, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y }, size),
        );
        // Velocidade (média suave), para o mapa continuar deslizando ao soltar.
        const sp = speed.current;
        const dt = Math.max(1, e.timeStamp - sp.t);
        if (sp.t && dt < 100) {
          sp.vx = 0.7 * ((e.clientX - sp.x) / dt) + 0.3 * sp.vx;
          sp.vy = 0.7 * ((e.clientY - sp.y) / dt) + 0.3 * sp.vy;
        } else {
          sp.vx = 0;
          sp.vy = 0;
        }
        sp.x = e.clientX;
        sp.y = e.clientY;
        sp.t = e.timeStamp;
      }
    }
    // (No globo o pincel é desenhado pelo próprio globo.)
    if (painterTool && !globePt.current) setBrushAt({ x, y });
    const p = painting.current;
    if (p && e.buttons) {
      p.h = paint(p.h, x, y, p.level);
      grow(p, x, y);
      // Refaz o mapa no máximo a cada ~120 ms enquanto pinta (o cálculo é pesado).
      const now = performance.now();
      // No globo cada prévia também redesenha e sobe a textura do planeta inteiro.
      if (now - p.last > (globePt.current ? 110 : 50)) {
        p.last = now;
        showPaint(p);
      }
    }
  };
  /** Depois de arrastar e soltar, o mapa continua deslizando e para aos poucos. */
  const glide = (vx: number, vy: number) => {
    stopAnim();
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;
    let cur = viewRef.current;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(40, now - last);
      last = now;
      cur = clampView({ ...cur, x: cur.x + vx * dt, y: cur.y + vy * dt }, sizeRef.current);
      setViewT(cur);
      const k = Math.exp(-dt / 280);
      vx *= k;
      vy *= k;
      anim.current =
        Math.hypot(vx, vy) > 0.02 ? { id: requestAnimationFrame(step), kind: "inercia" } : null;
    };
    anim.current = { id: requestAnimationFrame(step), kind: "inercia" };
  };
  const onUp = (e: PointerEvent) => {
    if (touches.current.delete(e.pointerId) && pinch.current) {
      if (touches.current.size < 2) pinch.current = null;
      return;
    }
    const d = drag.current;
    drag.current = null;
    const sp = speed.current;
    if (d?.moved && !d.marker && !d.burg && sp.t && e.timeStamp - sp.t < 60) {
      if (Math.hypot(sp.vx, sp.vy) > 0.15) glide(sp.vx, sp.vy);
    }
    sp.t = 0;
    if (d) {
      if (d.moved && d.marker) {
        const to = dragMarker;
        setDragMarker(null);
        const m = society.markers.find((q) => q.key === d.marker);
        if (to && m) editMarker(m, { x: to.x, y: to.y });
      } else if (d.moved && d.burg) {
        const to = dragging;
        setDragging(null);
        if (to)
          commit({
            ...map,
            burgs: map.burgs.map((b) => (b.id === to.id ? { ...b, x: to.x, y: to.y } : b)),
          });
      } else if (!d.moved) {
        const [x, y] = toMap(e);
        const mk = markerAt(x, y);
        if (mk) {
          setSelected({ kind: "marker", id: mk.key });
          return;
        }
        const b = burgAt(x, y);
        const route = b ? undefined : routeAt(x, y);
        const road = b || route ? undefined : roadAt(x, y);
        const named = b || route || road ? undefined : nameAt(x, y);
        if (b) setSelected({ kind: "burg", id: b.id });
        else if (route) setSelected({ kind: "route", id: route.id });
        else if (road) setSelected({ kind: "road", id: road.name });
        else if (named) {
          const r = canvas.current!.getBoundingClientRect();
          setNameEdit({
            generated: named.generated,
            name: named.name,
            sx: e.clientX - r.left,
            sy: e.clientY - r.top,
          });
        } else {
          const o = derived.owner[cellOf(x, y)]!;
          setSelected(o >= 0 && map.states[o] ? { kind: "state", id: map.states[o]!.id } : null);
        }
      }
    }
    const p = painting.current;
    painting.current = null;
    paintCanvas.current = null;
    setDirty(null);
    if (p?.all) setPaintArea((a) => unionBox(a, p.all!));
    if (p) {
      // O mapa se reorganiza: cidades e povos que ficaram no mar vão para a terra.
      commit(settleOnLand(map, p.h));
      clearPaint.current = true;
    }
  };
  /** Zoom suave da roda do mouse (e da pinça do trackpad): chega ao alvo aos poucos. */
  const wheel = useRef({ target: 0, mx: 0, my: 0 });
  const onWheel = (e: WheelEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    const w = wheel.current;
    w.mx = e.clientX - r.left;
    w.my = e.clientY - r.top;
    const dy = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
    const f = Math.exp(-Math.max(-160, Math.min(160, dy)) * (e.ctrlKey ? 0.01 : 0.0024));
    const running = anim.current?.kind === "roda";
    w.target = Math.max(fitScale(size), Math.min(40, (running ? w.target : view.s) * f));
    if (running) return;
    stopAnim();
    let cur = viewRef.current;
    const step = () => {
      let s = cur.s * (w.target / cur.s) ** 0.3;
      const done = Math.abs(Math.log(w.target / s)) < 0.004;
      if (done) s = w.target;
      cur = clampView(
        { s, x: w.mx - ((w.mx - cur.x) / cur.s) * s, y: w.my - ((w.my - cur.y) / cur.s) * s },
        sizeRef.current,
      );
      setViewT(cur);
      anim.current = done ? null : { id: requestAnimationFrame(step), kind: "roda" };
    };
    anim.current = { id: requestAnimationFrame(step), kind: "roda" };
  };
  // A roda (e a pinça do trackpad, que chega como Ctrl + roda) não rola nem amplia a página.
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const block = (e: Event) => e.preventDefault();
    c.addEventListener("wheel", block, { passive: false });
    return () => c.removeEventListener("wheel", block);
  }, []);
  /** Botões + e −: aproxima ou afasta do centro, com animação. */
  const zoomAt = (f: number) => {
    const s = Math.max(fitScale(size), Math.min(40, view.s * f));
    flyTo((size.w / 2 - view.x) / view.s, (size.h / 2 - view.y) / view.s, s, 320);
  };
  const fit = () => flyTo(COLS / 2, ROWS / 2, fitScale(size), 500);
  /** Busca "Ir até…" do mapa plano. */
  const [query, setQuery] = useState("");
  const goTo = (label: string) => {
    const pl = globePlaces.find((q) => q.label.toLowerCase() === label.trim().toLowerCase());
    if (!pl) return;
    const s = Math.max(view.s, Math.min(14, fitScale(size) * 5));
    flyTo(pl.x, pl.y, s);
  };

  /** Troca o nome de algo que o mapa gera (vazio ou igual ao gerado: volta ao gerado). */
  const setName = (generated: string, name: string) => {
    const clean = name.trim();
    const names = { ...map.names };
    if (!clean || clean === generated) delete names[generated];
    else names[generated] = clean;
    if ((map.names?.[generated] ?? "") === (names[generated] ?? "")) return;
    commit({ ...map, names: Object.keys(names).length ? names : undefined });
  };
  /** Nome no mapa plano sob o clique (formações, lagos e rios com o nome à vista). */
  const nameAt = (x: number, y: number) => {
    if (!layers.rotulos && !layers.geografia) return undefined;
    let best: (typeof society.names)[number] | undefined;
    let bd = Infinity;
    for (const t of society.names) {
      if (t.kind === "Província" || t.kind === "Religião") continue;
      const dx = Math.abs(dCol(t.x, x)) * view.s;
      const dy = Math.abs(t.y - y) * view.s;
      if (dx > Math.max(24, t.name.length * 3.6) || dy > 9) continue;
      const dd = dx / 4 + dy;
      if (dd < bd) {
        bd = dd;
        best = t;
      }
    }
    return best;
  };
  const [nameQuery, setNameQuery] = useState("");
  /** Nome sendo trocado direto no mapa (caixa de texto sobre o nome). */
  const [nameEdit, setNameEdit] = useState<{
    generated: string;
    name: string;
    sx: number;
    sy: number;
  } | null>(null);
  /** Abre a caixa sobre o nome clicado (`name` como aparece, perto de x, y em células). */
  const editNameAt = (name: string, x: number, y: number, sx: number, sy: number) => {
    let best: (typeof society.names)[number] | undefined;
    let bd = Infinity;
    for (const t of society.names) {
      if (t.name !== name) continue;
      const dd = Math.hypot(dCol(t.x, x), t.y - y);
      if (dd < bd) {
        bd = dd;
        best = t;
      }
    }
    if (best) setNameEdit({ generated: best.generated, name: best.name, sx, sy });
  };

  /* ----- Painel ----- */

  const burg = selected?.kind === "burg" ? map.burgs.find((b) => b.id === selected.id) : undefined;
  const burgState = burg ? map.states[derived.owner[cellOf(burg.x, burg.y)]!] : undefined;
  const state =
    selected?.kind === "state" ? map.states.find((s) => s.id === selected.id) : undefined;
  const route =
    selected?.kind === "route" ? (map.routes ?? []).find((r) => r.id === selected.id) : undefined;
  const routeInfo = route ? vectors.routes.find((r) => r.id === route.id) : undefined;
  const road =
    selected?.kind === "road" ? vectors.namedRoads.find((r) => r.name === selected.id) : undefined;
  const selectedName =
    selected?.kind === "name" ? society.names.find((t) => t.generated === selected.id) : undefined;
  const selectedFeature = selectedName
    ? society.geography.features.find(
        (f) => f.name === selectedName.name && f.x === selectedName.x && f.y === selectedName.y,
      )
    : undefined;
  /** Dar nome (ou mudar o tipo) de uma estrada gerada a transforma numa rota sua. */
  const adoptRoad = (patch: Partial<Route>) => {
    if (!road) return;
    // Pontos de passagem: um a cada ~6 células (o trajeto é recalculado pelo terreno).
    const pts = road.points
      .filter((_, i) => i % 6 === 0 || i === road.points.length - 1)
      .map(([x, y]) => [((x % COLS) + COLS) % COLS, y] as [number, number]);
    const r: Route = { id: newId("r"), name: road.name, type: road.type, points: pts, ...patch };
    commit({ ...map, routes: [...(map.routes ?? []), r] });
    setSelected({ kind: "route", id: r.id });
  };
  const updateRoute = (id: string, patch: Partial<Route>) =>
    commit({
      ...map,
      routes: (map.routes ?? []).map((r) => (r.id === id ? { ...r, ...patch } : r)),
    });
  // Lugares do Mundo que ainda não estão no mapa.
  const onMap = new Set([...map.burgs.map((b) => b.noteId), ...map.states.map((s) => s.noteId)]);
  const offMap = session.project.notes
    .filter((n) => n.kind === "lugares" && !onMap.has(n.id))
    .sort((a, b) => a.title.localeCompare(b.title, "pt-BR"));
  const marker =
    selected?.kind === "marker" ? society.markers.find((m) => m.key === selected.id) : undefined;
  /** Muda um marcador; um gerado vira do autor (o gerado some, fica a cópia). */
  const editMarker = (
    m: Marker,
    patch: Partial<Pick<UserMarker, "type" | "icon" | "name" | "legend" | "x" | "y">>,
  ) => {
    if (m.user) {
      commit({
        ...map,
        markers: (map.markers ?? []).map((u) => (u.id === m.key ? { ...u, ...patch } : u)),
      });
      return;
    }
    const u: UserMarker = {
      id: newId("m"),
      type: m.type,
      ...(m.icon ? { icon: m.icon } : {}),
      name: m.name,
      legend: m.legend,
      x: m.x,
      y: m.y,
      ...patch,
    };
    commit({
      ...map,
      markers: [...(map.markers ?? []), u],
      hiddenMarkers: [...(map.hiddenMarkers ?? []), m.key],
    });
    setSelected({ kind: "marker", id: u.id });
  };
  const removeMarker = (m: Marker) => {
    commit(
      m.user
        ? { ...map, markers: (map.markers ?? []).filter((u) => u.id !== m.key) }
        : { ...map, hiddenMarkers: [...(map.hiddenMarkers ?? []), m.key] },
    );
    setSelected(null);
  };
  const updateBurg = (id: string, patch: Partial<Burg>) =>
    commit({ ...map, burgs: map.burgs.map((b) => (b.id === id ? { ...b, ...patch } : b)) });
  const openNote = (id: string) => {
    useWorldNav.getState().setOpenId(id);
    setView("world");
  };

  return (
    <div className={"wm" + (panelOpen ? "" : " panel-closed")} ref={root}>
      <div className="wm-canvas" ref={wrap}>
        {globe && (
          <GlobeView
            map={map}
            derived={derived}
            base={sharp}
            busy={mapBusy}
            dirty={painted ? dirty : null}
            vectors={vectors}
            layers={layers}
            capitals={capitals}
            meta={meta}
            selectedBurg={selected?.kind === "burg" ? selected.id : null}
            focus={burg ?? null}
            bakeRegion={bakeDetail}
            bakeAsync={bakeGlobe}
            bakePolar={bakePolar}
            kmCell={kmPerCell(map)}
            markers={society.markers}
            style={mode}
            features={society.geography.features}
            riverNames={society.geography.riverNames}
            places={globePlaces}
            editTool={tool === "mover" || tool === "rota" ? null : tool}
            brush={painterTool ? brush : undefined}
            brushCore={BRUSH_CORE * hard}
            onEdit={(phase, x, y, e) => {
              globePt.current = [x, y];
              try {
                if (phase === "down") onDown(e);
                else if (phase === "move") onMove(e);
                else if (phase === "cancel") cancelPaint();
                else onUp(e);
              } finally {
                globePt.current = null;
              }
            }}
            onExport={(png) => void savePng(png, `${map.name || "Mapa"} (globo).png`)}
            onPickName={editNameAt}
            onHover={(x, y) => setHover(hoverText(x, y))}
            onPick={(x, y) => {
              const b = map.burgs.find((q) => q.x === x && q.y === y);
              if (b) return setSelected({ kind: "burg", id: b.id });
              const o = derived.owner[cellOf(x, y)]!;
              setSelected(
                o >= 0 && map.states[o] ? { kind: "state", id: map.states[o]!.id } : null,
              );
            }}
          />
        )}
        {nameEdit && (
          <input
            className="wm-name-edit"
            aria-label="Novo nome (Enter confirma, Esc cancela)"
            title="Enter confirma, Esc cancela; vazio volta ao nome gerado"
            style={{ left: nameEdit.sx, top: nameEdit.sy }}
            defaultValue={nameEdit.name}
            autoFocus
            onFocus={(e) => e.target.select()}
            onBlur={(e) => {
              setName(nameEdit.generated, e.target.value);
              setNameEdit(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              else if (e.key === "Escape") setNameEdit(null);
            }}
          />
        )}
        {!poles && <MapLegend mode={mode} />}
        {alt === "polos" && !globe && (
          <PolarView
            base={sharp}
            onPick={(lat, lon) => {
              setAlt(null);
              const s = Math.max(6, Math.min(size.w / COLS, size.h / ROWS) * 2.5);
              const x = ((lon + 180) / 360) * COLS;
              const y = ((90 - lat) / 180) * ROWS;
              setViewT({ s, x: size.w / 2 - x * s, y: size.h / 2 - y * s });
            }}
          />
        )}
        {alt === "atlas" && !globe && atlasSource && (
          <AtlasView
            source={atlasSource}
            renderDetail={(res, region) => {
              // Trecho do planeta em alta resolução (fundo assado + camadas e nomes).
              const c = document.createElement("canvas");
              c.width = Math.ceil(region.w * res);
              c.height = Math.ceil(region.h * res);
              drawWorld(c.getContext("2d", { willReadFrequently: true })!, {
                map: shown,
                derived,
                base,
                detail: { canvas: bakeDetail(res, region), region },
                vectors,
                view: { s: res, x: -region.x * res, y: -region.y * res },
                size: { w: c.width, h: c.height },
                layers: { ...layers, grade: false },
                society: societyShown,
                provinceVectors,
                capitals,
                meta,
                style: mode,
                single: true,
              });
              return c;
            }}
            onPick={(lat, lon) => {
              setAlt(null);
              const s = Math.max(6, Math.min(size.w / COLS, size.h / ROWS) * 2.5);
              const x = ((lon + 180) / 360) * COLS;
              const y = ((90 - lat) / 180) * ROWS;
              setViewT({ s, x: size.w / 2 - x * s, y: size.h / 2 - y * s });
            }}
          />
        )}
        <div className="wm-view-toggle segmented wide" role="radiogroup" aria-label="Vista">
          <button
            type="button"
            role="radio"
            aria-checked={!globe && !poles}
            onClick={() => {
              setGlobe(false);
              setAlt(null);
            }}
          >
            Plano
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={globe}
            onClick={() => {
              setGlobe(true);
              setAlt(null);
            }}
          >
            Globo
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={alt === "polos" && !globe}
            title="Os dois polos vistos de cima, sem a deformação do mapa plano"
            onClick={() => {
              setGlobe(false);
              setAlt("polos");
            }}
          >
            Polos
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={alt === "atlas" && !globe}
            title="O planeta inteiro numa projeção de atlas (Robinson, Equal Earth ou Mollweide)"
            onClick={() => {
              setGlobe(false);
              setAlt("atlas");
            }}
          >
            Atlas
          </button>
        </div>
        <canvas
          ref={canvas}
          hidden={globe || poles}
          className={"tool-" + tool}
          style={{ width: size.w, height: size.h }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onCancel}
          onPointerLeave={() => setHover("")}
          onWheel={onWheel}
        />
        {!poles && tool === "terreno" && (
          <div className="wm-terrain" role="toolbar" aria-label="Editar terreno">
            <h3>Editar terreno</h3>
            <div className="wm-terrain-brushes" role="radiogroup" aria-label="Pincel">
              {BRUSHES.map((b) => (
                <button
                  key={b.value}
                  type="button"
                  role="radio"
                  aria-checked={brushKind === b.value}
                  className={brushKind === b.value ? "on" : ""}
                  title={b.hint}
                  onClick={() => setBrushKind(b.value)}
                >
                  <span aria-hidden="true">{b.icon}</span>
                  {b.label}
                </button>
              ))}
            </div>
            <label className="wm-terrain-range">
              <span>Tamanho: {brush}</span>
              <input
                type="range"
                min={1}
                max={30}
                value={brush}
                onChange={(e) => setBrush(+e.target.value)}
              />
            </label>
            <label className="wm-terrain-range">
              <span>Força: {["", "suave", "média", "forte"][strength]}</span>
              <input
                type="range"
                min={1}
                max={3}
                value={strength}
                onChange={(e) => setStrength(+e.target.value)}
              />
            </label>
            <label
              className="wm-terrain-range"
              title="Suave: a força cai desde o centro. Dura: força cheia até perto da borda (o anel de dentro do cursor)."
            >
              <span>Borda: {["suave", "média", "dura"][hardness]}</span>
              <input
                type="range"
                min={0}
                max={2}
                value={hardness}
                onChange={(e) => setHardness(+e.target.value)}
              />
            </label>
            <div className="wm-terrain-global">
              <span className="wm-group-label">Planeta inteiro</span>
              <div className="wm-terrain-global-btns">
                {GLOBAL_TOOLS.map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    className="btn ghost sm"
                    title={t.hint}
                    onClick={() => commit(settleOnLand(map, applyGlobal(map.heights, t.value)))}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            <label className="wm-terrain-range">
              <span>
                Textura do terreno:{" "}
                {["lisa", "suave", "normal", "marcada", "forte"][Math.round(texture * 2)]}
              </span>
              <input
                type="range"
                min={0}
                max={2}
                step={0.5}
                value={texture}
                onChange={(e) => {
                  const v = +e.target.value;
                  setTexture(v);
                  try {
                    localStorage.setItem("talia.mapa.textura", String(v));
                  } catch {
                    // sem armazenamento: vale só agora
                  }
                }}
              />
            </label>
            <p className="field-hint">
              {BRUSHES.find((b) => b.value === brushKind)?.hint}. Ao soltar, o mapa se reorganiza:
              rios, lagos, neve, biomas, fronteiras e estradas se refazem, e cidades que ficaram no
              mar vão para a terra mais perto.
            </p>
          </div>
        )}
        {!poles && (
          <div
            className={"wm-tools" + (toolsOpen ? "" : " compact")}
            role="toolbar"
            aria-label="Ferramentas do mapa"
          >
            <button
              type="button"
              className="wm-collapse"
              aria-label={toolsOpen ? "Recolher ferramentas" : "Mostrar nomes das ferramentas"}
              title={toolsOpen ? "Recolher (só ícones)" : "Mostrar os nomes"}
              onClick={() => setToolsOpen((v) => !v)}
            >
              <Icon name={toolsOpen ? "chevron-left" : "chevron"} size={14} />
              <span>Recolher</span>
            </button>
            {TOOLS.map((t) => (
              <button
                key={t.value}
                type="button"
                className={tool === t.value ? "on" : ""}
                aria-pressed={tool === t.value}
                title={t.hint}
                onClick={() => setTool(t.value)}
              >
                <Icon name={t.icon} size={16} />
                <span>{t.label}</span>
              </button>
            ))}
            <div className="wm-tools-sep" />
            <button
              type="button"
              title="Desfazer (Ctrl+Z)"
              disabled={!hist.undo}
              onClick={() => restore(undo, redo)}
            >
              <Icon name="undo" size={16} />
              <span>Desfazer</span>
            </button>
            <button
              type="button"
              title="Refazer (Ctrl+Shift+Z ou Ctrl+Y)"
              disabled={!hist.redo}
              onClick={() => restore(redo, undo)}
            >
              <Icon name="redo" size={16} />
              <span>Refazer</span>
            </button>
          </div>
        )}
        <div className="wm-topright">
          <button
            type="button"
            className="wm-chip"
            aria-pressed={fullscreen}
            aria-label={fullscreen ? "Sair da tela cheia" : "Tela cheia"}
            title={fullscreen ? "Sair da tela cheia (Esc)" : "Tela cheia"}
            onClick={() => {
              if (document.fullscreenElement) void document.exitFullscreen();
              else void root.current?.requestFullscreen?.().catch(() => undefined);
            }}
          >
            <Icon name="expand" size={15} />
          </button>
          <button
            type="button"
            className={"wm-chip" + (panelOpen ? " on" : "")}
            aria-expanded={panelOpen}
            title={panelOpen ? "Esconder o painel do mapa" : "Mostrar o painel do mapa"}
            onClick={() => setPanelOpen((v) => !v)}
          >
            <Icon name="sidebar" size={15} />
            <span className="wm-chip-label">{panelOpen ? "Painel" : "Painel"}</span>
          </button>
        </div>
        {!globe && !poles && (
          <form
            className="globe-search wm-search"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              goTo(query);
            }}
          >
            <input
              list="wm-places"
              value={query}
              placeholder="Ir até… (cidade, reino, formação)"
              aria-label="Ir até um lugar do mapa"
              onChange={(e) => {
                setQuery(e.target.value);
                if (globePlaces.some((pl) => pl.label === e.target.value)) goTo(e.target.value);
              }}
            />
            <datalist id="wm-places">
              {globePlaces.slice(0, 600).map((pl) => (
                <option key={`${pl.kind}:${pl.label}:${pl.x}`} value={pl.label}>
                  {pl.kind}
                </option>
              ))}
            </datalist>
          </form>
        )}
        {showMini && (
          <WorldMiniMap
            base={base}
            view={view}
            size={size}
            onJump={(x, y, animate) => {
              if (animate) flyTo(x, y, view.s, 380);
              else {
                stopAnim();
                setViewT({ s: view.s, x: size.w / 2 - x * view.s, y: size.h / 2 - y * view.s });
              }
            }}
          />
        )}
        {!globe && !poles && (
          <div className="wm-zoom">
            <span className="wm-zoom-level" title="100% = o planeta inteiro">
              {Math.round((view.s / fitScale(size)) * 100)}%
            </span>
            <button type="button" aria-label="Aproximar" onClick={() => zoomAt(1.4)}>
              +
            </button>
            <button type="button" aria-label="Afastar" onClick={() => zoomAt(1 / 1.4)}>
              −
            </button>
            <button
              type="button"
              aria-label="Mostrar o mapa inteiro (100%)"
              title="Mapa inteiro (100%)"
              onClick={fit}
            >
              <Icon name="expand" size={14} />
            </button>
          </div>
        )}
        {regenerating && (
          <div className="wm-loading" role="status" aria-live="polite">
            <span className="wm-loading-globe" aria-hidden="true" />
            <strong>Gerando o novo mundo…</strong>
            <span>Relevo, clima, rios, povos e fronteiras</span>
          </div>
        )}
        {recalculating && !regenerating && (
          <div className="wm-busy" role="status">
            <span className="wm-busy-dot" aria-hidden="true" />
            Refazendo clima, rios e fronteiras…
          </div>
        )}
        {hover && <div className="wm-status">{hover}</div>}
        {tool === "rota" && !globe && (
          <div className="wm-draft">
            <span>
              {draft.length
                ? `${draft.length} ${draft.length === 1 ? "ponto" : "pontos"} · Enter ou duplo clique conclui · Backspace desfaz o último · Esc cancela`
                : "Clique no mapa para marcar o começo da rota (perto de uma cidade, encaixa nela)."}
            </span>
            {draft.length >= 2 && (
              <button type="button" className="btn primary sm" onClick={() => finishRoute()}>
                Concluir
              </button>
            )}
          </div>
        )}
        {tool === "medir" && !globe && !poles && (
          <MeasurePanel
            pts={measure}
            kmCell={kmPerCell(map)}
            era={map.options.era ?? "fantasia"}
            onClear={() => setMeasure([])}
          />
        )}
        {exportOpen && (
          <ExportDialog
            size={size}
            layers={layers}
            onClose={() => setExportOpen(false)}
            onExport={(o) => {
              setExportOpen(false);
              void exportPng(o);
            }}
          />
        )}
        {showClimate && (
          <ClimateDialog
            climate={map.climate}
            onApply={(climate) => commit({ ...map, climate })}
            onClose={() => setShowClimate(false)}
          />
        )}
        {state && (
          <StateDialog
            key={state.id}
            state={state}
            fullName={fullStateName(state)}
            map={map}
            derived={derived}
            society={society}
            meta={meta}
            capitals={capitals}
            economy={economy}
            onStateFields={(patch) => {
              const id = state.noteId;
              if (!id) return;
              void useApp.getState().change((p) => {
                const cur = p.notes.find((n) => n.id === id)?.fields ?? {};
                return setNoteFields(p, id, { ...cur, ...patch });
              });
            }}
            note={session.project.notes.find((n) => n.id === state.noteId)}
            attachments={session.attachments}
            onClose={() => setSelected(null)}
            onOpenBurg={(id) => setSelected({ kind: "burg", id })}
            onOpenState={(id) => setSelected({ kind: "state", id })}
            onOpenNote={() => state.noteId && openNote(state.noteId)}
          />
        )}
        {marker && (
          <MarkerDialog
            key={marker.key}
            marker={marker}
            era={map.options.era ?? "fantasia"}
            onChange={(patch) => editMarker(marker, patch)}
            onDelete={() => removeMarker(marker)}
            onClose={() => setSelected(null)}
          />
        )}
        {burg && (
          <BurgDialog
            key={burg.id}
            burg={burg}
            note={session.project.notes.find((n) => n.id === burg.noteId)}
            capital={capitals.has(burg.id)}
            stateName={burgState ? fullStateName(burgState) : null}
            heights={map.heights}
            derived={derived}
            cultures={map.cultures ?? []}
            economy={economy.cities.get(burg.id)}
            era={map.options.era ?? "fantasia"}
            attachments={session.attachments}
            onClose={() => setSelected(null)}
            onRename={(name) => {
              // Ligada a um lugar: renomeia a ficha, e o mapa acompanha.
              if (burg.noteId && session.project.notes.some((n) => n.id === burg.noteId))
                void renameLinked(burg.noteId, name);
              else updateBurg(burg.id, { name });
            }}
            onCapital={(on) => {
              if (on)
                commit({
                  ...map,
                  states: [
                    ...map.states,
                    {
                      id: newId("e"),
                      name: nameFor(cellOf(burg.x, burg.y)),
                      color: stateColor(map.states.length),
                      capital: burg.id,
                    },
                  ],
                });
              else commit({ ...map, states: map.states.filter((s) => s.capital !== burg.id) });
            }}
            onDelete={() => {
              commit({
                ...map,
                burgs: map.burgs.filter((b) => b.id !== burg.id),
                states: map.states.filter((s) => s.capital !== burg.id),
              });
              setSelected(null);
            }}
            onOpenNote={() => burg.noteId && openNote(burg.noteId)}
            onFields={(patch) => {
              const id = burg.noteId;
              if (!id) return;
              void useApp.getState().change((p) => {
                const cur = p.notes.find((n) => n.id === id)?.fields ?? {};
                return setNoteFields(p, id, { ...cur, ...patch });
              });
            }}
          />
        )}
      </div>

      {panelOpen && (
        <aside className="wm-panel">
          <nav className="wm-tabs" role="tablist" aria-label="Seções do painel">
            {PANEL_TABS.map(([v, l]) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={panelTab === v}
                onClick={() => setPanelTab(v)}
              >
                {l}
                {v === "lugares" && offMap.length > 0 && (
                  <span className="wm-tab-badge">{offMap.length}</span>
                )}
              </button>
            ))}
          </nav>
          {selectedName && (
            <section className="profile-card wm-sel">
              <h3>{selectedName.kind}</h3>
              <input
                className="text-input"
                aria-label={`Nome (${selectedName.kind.toLowerCase()})`}
                key={selectedName.generated + selectedName.name}
                defaultValue={selectedName.name}
                onBlur={(e) => setName(selectedName.generated, e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
              />
              {selectedFeature && <p className="wm-meta">{selectedFeature.legend}</p>}
              {selectedName.name !== selectedName.generated && (
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={() => setName(selectedName.generated, "")}
                >
                  Voltar ao nome gerado ({selectedName.generated})
                </button>
              )}
            </section>
          )}
          {road && (
            <section className="profile-card wm-sel">
              <h3>{ROUTE_TYPES.find((rt) => rt.value === road.type)?.label ?? "Estrada"}</h3>
              <input
                className="text-input"
                aria-label="Nome da estrada"
                key={road.name}
                defaultValue={road.name}
                onBlur={(e) => {
                  const name = e.target.value.trim();
                  if (name && name !== road.name) adoptRoad({ name });
                }}
                onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
              />
              <div className="wm-route-types" role="radiogroup" aria-label="Tipo de rota">
                {ROUTE_TYPES.filter((rt) => rt.value !== "maritima").map((rt) => (
                  <button
                    key={rt.value}
                    type="button"
                    role="radio"
                    aria-checked={road.type === rt.value}
                    title={rt.hint}
                    onClick={() => rt.value !== road.type && adoptRoad({ type: rt.value })}
                  >
                    <span className={"route-swatch " + rt.value} />
                    {rt.label}
                  </button>
                ))}
              </div>
              <p className="wm-meta">
                {Math.round(
                  road.points.reduce(
                    (s, p, i, a) =>
                      i
                        ? s +
                          Math.hypot(
                            (p[0] - a[i - 1]![0]) *
                              Math.cos(((90 - (p[1] / ROWS) * 180) * Math.PI) / 180),
                            p[1] - a[i - 1]![1],
                          )
                        : 0,
                    0,
                  ) * kmPerCell(map),
                ).toLocaleString("pt-BR")}{" "}
                km · gerada pelo mapa
              </p>
              <p className="field-hint">
                Ao mudar o nome ou o tipo, ela vira uma rota sua (fica na lista Rotas e pode ser
                editada ou excluída).
              </p>
            </section>
          )}

          {route && routeInfo && (
            <section className="profile-card wm-sel">
              <h3>Rota</h3>
              <input
                className="text-input"
                aria-label="Nome da rota"
                key={route.id + route.name}
                defaultValue={route.name}
                placeholder="ex.: Rodovia Castelo Branco, Estrada dos Romeiros"
                onBlur={(e) => {
                  const name = e.target.value.trim();
                  if (name && name !== route.name) updateRoute(route.id, { name });
                }}
                onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
              />
              <div className="wm-route-types" role="radiogroup" aria-label="Tipo de rota">
                {ROUTE_TYPES.map((rt) => (
                  <button
                    key={rt.value}
                    type="button"
                    role="radio"
                    aria-checked={route.type === rt.value}
                    title={rt.hint}
                    onClick={() => updateRoute(route.id, { type: rt.value })}
                  >
                    <span className={"route-swatch " + rt.value} />
                    {rt.label}
                  </button>
                ))}
              </div>
              <p className="wm-meta">
                {Math.round(routeInfo.length * kmPerCell(map)).toLocaleString("pt-BR")} km ·{" "}
                {route.points.length} pontos de passagem
              </p>
              <div className="profile-photo-actions">
                <button
                  type="button"
                  className="btn ghost sm danger"
                  onClick={() => {
                    commit({ ...map, routes: (map.routes ?? []).filter((r) => r.id !== route.id) });
                    setSelected(null);
                  }}
                >
                  <Icon name="trash" size={14} /> Excluir rota
                </button>
              </div>
            </section>
          )}

          {state && (
            <section className="profile-card wm-sel">
              <h3>{fullStateName(state)}</h3>
              <div className="field">
                <label>Forma de governo</label>
                <Select
                  value={state.form ?? "Reino"}
                  options={[
                    ...new Set([
                      ...FORMS_BY_ERA[map.options.era ?? "fantasia"],
                      ...(state.form ? [state.form] : []),
                    ]),
                  ].map((f) => ({ value: f, label: f }))}
                  onChange={(v) =>
                    v &&
                    commit({
                      ...map,
                      states: map.states.map((s) =>
                        s.id === state.id ? { ...s, form: v as StateForm } : s,
                      ),
                    })
                  }
                />
              </div>
              <div className="wm-state-row">
                <input
                  type="color"
                  aria-label="Cor do estado"
                  value={state.color}
                  onChange={(e) => {
                    // Enquanto escolhe, só pinta; o passo de desfazer guarda a cor de antes.
                    colorBefore.current ??= snapshot();
                    clearTimeout(colorTimer.current);
                    colorTimer.current = setTimeout(() => {
                      const before = colorBefore.current;
                      colorBefore.current = null;
                      if (!before) return;
                      undo.current = [...undo.current.slice(-29), before];
                      redo.current = [];
                      syncHist();
                      setMap(useWorldMap.getState().map!);
                    }, 400);
                    useWorldMap.setState({
                      map: {
                        ...map,
                        states: map.states.map((s) =>
                          s.id === state.id ? { ...s, color: e.target.value } : s,
                        ),
                      },
                    });
                  }}
                />
                <input
                  className="text-input"
                  aria-label="Nome do estado"
                  key={state.id + state.name}
                  defaultValue={state.name}
                  onBlur={(e) => {
                    const name = e.target.value.trim();
                    if (!name || name === state.name) return;
                    if (state.noteId && session.project.notes.some((n) => n.id === state.noteId))
                      void renameLinked(state.noteId, name);
                    else
                      commit({
                        ...map,
                        states: map.states.map((s) => (s.id === state.id ? { ...s, name } : s)),
                      });
                  }}
                  onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                />
              </div>
              {(() => {
                const k = map.states.indexOf(state);
                let cells = 0;
                for (let i = 0; i < COLS * ROWS; i++) if (derived.owner[i] === k) cells++;
                const land = derived.land.reduce((a, v) => a + v, 0) || 1;
                const cities = map.burgs.filter((b) => derived.owner[cellOf(b.x, b.y)] === k);
                const cap = map.burgs.find((b) => b.id === state.capital);
                return (
                  <>
                    <p className="wm-meta">
                      {Math.round((cells / land) * 100)}% das terras · {cities.length} cidades
                    </p>
                    {society.provinces.some((p) => p.state === k) && (
                      <div className="wm-provinces">
                        <span>Províncias</span>
                        <ul>
                          {society.provinces
                            .filter((p) => p.state === k)
                            .map((p) => (
                              <li key={p.seat}>
                                <button
                                  type="button"
                                  className="link-btn"
                                  onClick={() => setSelected({ kind: "burg", id: p.seat })}
                                  title="Abrir a sede da província"
                                >
                                  {p.name}
                                </button>
                              </li>
                            ))}
                        </ul>
                      </div>
                    )}
                    {cap && (
                      <button
                        type="button"
                        className="profile-link"
                        onClick={() => setSelected({ kind: "burg", id: cap.id })}
                      >
                        <Icon name="pin" size={14} /> Capital: {cap.name}
                      </button>
                    )}
                  </>
                );
              })()}
            </section>
          )}
          {panelTab === "mundo" && (
            <>
              <section className="profile-card">
                <input
                  className="wm-title"
                  aria-label="Nome do mundo"
                  defaultValue={map.name}
                  key={map.name}
                  onBlur={(e) =>
                    e.target.value.trim() &&
                    e.target.value !== map.name &&
                    commit({ ...map, name: e.target.value.trim() })
                  }
                />
                <dl className="wm-stats">
                  {(
                    [
                      [map.states.length, "estados"],
                      [map.burgs.length, "cidades"],
                      [derived.rivers.length, "rios"],
                      [derived.lakes.length, "lagos"],
                    ] as const
                  ).map(([v, l]) => (
                    <div key={l}>
                      <dd>{v.toLocaleString("pt-BR")}</dd>
                      <dt>{l}</dt>
                    </div>
                  ))}
                  <div className="wm-stats-wide" title="Cidades do mapa mais a população do campo">
                    <dd>{bigNumber(worldPop)}</dd>
                    <dt>
                      habitantes no mundo · {bigNumber(cityPop)} nas {map.burgs.length} cidades do
                      mapa
                    </dt>
                  </div>
                </dl>
                <div className="wm-group">
                  <span className="wm-group-label">Época</span>
                  <div
                    className="segmented wide wm-grid-2"
                    role="radiogroup"
                    aria-label="Época do mapa"
                  >
                    {ERAS.map((e) => (
                      <button
                        key={e.value}
                        type="button"
                        role="radio"
                        title={e.hint}
                        aria-checked={(map.options.era ?? "fantasia") === e.value}
                        onClick={() =>
                          (map.options.era ?? "fantasia") !== e.value &&
                          commit(withEra(map, e.value))
                        }
                      >
                        {e.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="wm-group" role="radiogroup" aria-label="Estilo do mapa">
                  <span className="wm-group-label">Estilo do mapa</span>
                  {(
                    [
                      [
                        "Natureza",
                        [
                          ["satelite", "Satélite"],
                          ["relevo", "Relevo"],
                          ["altitude", "Altitude"],
                          ["temperatura", "Clima"],
                          ["chuva", "Chuva"],
                        ],
                      ],
                      [
                        "Sociedade",
                        [
                          ["politico", "Político"],
                          ["culturas", "Culturas"],
                          ["religioes", "Religiões"],
                          ["economia", "Economia"],
                          ["riqueza", "Riqueza"],
                        ],
                      ],
                    ] as const
                  ).map(([group, items]) => (
                    <div key={group} className="wm-modes-group">
                      <span className="wm-modes-title">{group}</span>
                      <div className="wm-modes">
                        {items.map(([v, l]) => (
                          <button
                            key={v}
                            type="button"
                            role="radio"
                            aria-checked={mode === v}
                            title={v === "temperatura" ? "Temperatura média" : undefined}
                            onClick={() => setMode(v)}
                          >
                            <span className={"wm-mode-dot mode-" + v} aria-hidden="true" />
                            {l}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="wm-group">
                  <span className="wm-group-label">Camadas</span>
                  <div className="wm-layers">
                    {LAYERS.map(([k, l]) => (
                      <label key={k} className="wm-switch">
                        <input
                          type="checkbox"
                          checked={layers[k]}
                          onChange={(e) => setLayers({ ...layers, [k]: e.target.checked })}
                        />
                        <span>{l}</span>
                      </label>
                    ))}
                  </div>
                </div>
                <div className="wm-group wm-views">
                  <span className="wm-group-label">Vistas salvas</span>
                  {map.views?.length ? (
                    <ul>
                      {map.views.map((v, i) => {
                        const on =
                          v.mode === mode &&
                          LAYERS.every(([k]) => (v.layers[k] ?? layers[k]) === layers[k]);
                        return (
                          <li key={i}>
                            <button
                              type="button"
                              className="wm-view-apply"
                              aria-pressed={on}
                              title="Usar esta vista (estilo e camadas)"
                              onClick={() => {
                                if (MAP_MODES.includes(v.mode as MapMode))
                                  setMode(v.mode as MapMode);
                                const next = { ...layers };
                                for (const [k] of LAYERS)
                                  if (typeof v.layers[k] === "boolean") next[k] = v.layers[k];
                                setLayers(next);
                              }}
                            >
                              {v.name}
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              aria-label={`Apagar a vista ${v.name}`}
                              title="Apagar a vista"
                              onClick={() =>
                                commit({
                                  ...map,
                                  views: map.views!.filter((_, j) => j !== i),
                                })
                              }
                            >
                              <Icon name="close" size={12} />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="muted small">
                      Guarde o estilo e as camadas de agora com um nome, para voltar a eles com um
                      clique.
                    </p>
                  )}
                  <form
                    className="wm-view-new"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const input = e.currentTarget.elements.namedItem("vista") as HTMLInputElement;
                      const name = input.value.trim().slice(0, 60);
                      if (!name) return;
                      const views = (map.views ?? []).filter((v) => v.name !== name);
                      commit({
                        ...map,
                        views: [...views, { name, mode, layers: { ...layers } }].slice(-30),
                      });
                      input.value = "";
                    }}
                  >
                    <input
                      name="vista"
                      className="text-input"
                      placeholder="Nome da vista (ex.: Político sem relevo)"
                      aria-label="Nome da vista"
                      maxLength={60}
                    />
                    <button type="submit" className="btn ghost sm">
                      Salvar vista
                    </button>
                  </form>
                </div>
                <div className="wm-actions">
                  <button
                    type="button"
                    className="btn ghost sm"
                    aria-pressed={showClimate}
                    onClick={() => setShowClimate((v) => !v)}
                  >
                    <Icon name="globe" size={14} /> Configurar mundo
                  </button>
                  <button
                    type="button"
                    className="btn ghost sm"
                    onClick={() => setExportOpen(true)}
                  >
                    <Icon name="export" size={14} /> Exportar imagem
                  </button>
                  <button
                    type="button"
                    className="btn ghost sm wm-actions-wide"
                    aria-expanded={showGen}
                    onClick={() => setShowGen((v) => !v)}
                  >
                    <Icon name="refresh" size={14} /> Gerar outro mundo
                  </button>
                </div>
                {showGen && (
                  <div className="wm-gen">
                    <p className="field-hint">
                      Substitui o mapa atual (o relevo, as cidades e os estados). Dá para desfazer
                      com Ctrl+Z.
                    </p>
                    <GenerateForm
                      initial={{ ...map.options }}
                      submitLabel="Gerar"
                      onGenerate={(o) => {
                        // A tela de carregamento aparece antes do cálculo (que trava um instante).
                        setGenerating(true);
                        setSelected(null);
                        setShowGen(false);
                        setTimeout(() => {
                          commit(generateWorld(o, map.name, map.climate));
                          setGenerating(false);
                        }, 40);
                      }}
                    />
                  </div>
                )}
              </section>
              {!burg && !state && (
                <details className="profile-card wm-help">
                  <summary>Como usar</summary>
                  <ul>
                    <li>Roda do mouse aproxima; arraste para mover.</li>
                    <li>Clique numa cidade ou num estado para editar nome, cor e capital.</li>
                    <li>
                      Terreno abre o modo de edição: pincéis de terra, mar, montanha, neve e lago.
                      Rios, lagos, biomas e fronteiras se refazem sozinhos.
                    </li>
                    <li>
                      Cada estado e cidade é um lugar no Mundo: renomear ou apagar de um lado vale
                      para o outro. A ficha do lugar tem “Ver no mapa-múndi”.
                    </li>
                  </ul>
                </details>
              )}
            </>
          )}
          {panelTab === "rotas" && (
            <>
              <section className="profile-card wm-routes">
                <h3>Rotas</h3>
                <ul className="wm-route-legend">
                  {ROUTE_TYPES.map((rt) => (
                    <li key={rt.value}>
                      <span className={"route-swatch " + rt.value} />
                      {rt.label}
                    </li>
                  ))}
                </ul>
                {(map.routes ?? []).length ? (
                  <ul className="wm-route-list">
                    {(map.routes ?? []).map((r) => (
                      <li key={r.id}>
                        <button
                          type="button"
                          className={selected?.id === r.id ? "on" : ""}
                          onClick={() => setSelected({ kind: "route", id: r.id })}
                        >
                          <span className={"route-swatch " + r.type} />
                          {r.name}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="field-hint">
                    As estradas geradas ligam cidades e capitais. Para traçar e dar nome a uma rota
                    sua (uma rodovia, um caminho de romeiros, uma trilha na serra), use a ferramenta
                    Rota.
                  </p>
                )}
                <button type="button" className="btn ghost sm" onClick={() => setTool("rota")}>
                  <Icon name="link" size={14} /> Traçar rota
                </button>
              </section>
            </>
          )}
          {panelTab === "lugares" && (
            <>
              {placing && (
                <section className="profile-card wm-placing">
                  <p>
                    Clique em terra no mapa para pôr{" "}
                    <b>{session.project.notes.find((n) => n.id === placing)?.title}</b>.
                  </p>
                  <button type="button" className="btn ghost sm" onClick={() => setPlacing(null)}>
                    Cancelar
                  </button>
                </section>
              )}
              {offMap.length > 0 && (
                <section className="profile-card wm-offmap">
                  <h3>Lugares fora do mapa</h3>
                  <p className="field-hint">
                    Lugares do Mundo que ainda não estão no mapa. Ponha cada um onde fica.
                  </p>
                  <ul>
                    {offMap.map((n) => (
                      <li key={n.id}>
                        <span>{n.title}</span>
                        <button
                          type="button"
                          className="btn ghost sm"
                          onClick={() => {
                            setPlacing(n.id);
                            setTool("cidade");
                            setSelected(null);
                          }}
                        >
                          <Icon name="pin" size={13} /> Pôr no mapa
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {offMap.length === 0 && !placing && (
                <section className="profile-card">
                  <h3>Lugares fora do mapa</h3>
                  <p className="wm-meta">Todos os lugares do Mundo já estão no mapa.</p>
                </section>
              )}
              <section className="profile-card wm-names">
                <h3>Nomes do mapa</h3>
                <p className="field-hint">
                  Formações, rios, lagos, províncias e religiões que o mapa criou. Troque o nome
                  aqui (ou clique no nome no mapa plano); deixe vazio para voltar ao gerado. Cidades
                  e reinos se renomeiam na ficha deles.
                </p>
                <input
                  className="text-input"
                  type="search"
                  placeholder="Buscar nome ou tipo…"
                  aria-label="Buscar nos nomes do mapa"
                  value={nameQuery}
                  onChange={(e) => setNameQuery(e.target.value)}
                />
                {(() => {
                  const q = nameQuery.trim().toLowerCase();
                  const all = society.names.filter(
                    (t) =>
                      !q ||
                      t.name.toLowerCase().includes(q) ||
                      t.kind.toLowerCase().includes(q) ||
                      t.generated.toLowerCase().includes(q),
                  );
                  const shown = all.slice(0, 80);
                  return (
                    <>
                      <ul>
                        {shown.map((t) => (
                          <li key={t.kind + t.generated}>
                            <span className="wm-names-kind">{t.kind}</span>
                            <input
                              className="text-input"
                              aria-label={`Nome: ${t.name}`}
                              key={t.name}
                              defaultValue={t.name}
                              placeholder={t.generated}
                              onBlur={(e) => setName(t.generated, e.target.value)}
                              onKeyDown={(e) =>
                                e.key === "Enter" && (e.target as HTMLInputElement).blur()
                              }
                            />
                            {t.kind !== "Religião" && (
                              <button
                                type="button"
                                className="btn ghost sm"
                                aria-label={`Ir até ${t.name}`}
                                title="Ir até lá"
                                onClick={() =>
                                  flyTo(
                                    t.x,
                                    t.y,
                                    Math.max(view.s, Math.min(14, fitScale(size) * 5)),
                                  )
                                }
                              >
                                <Icon name="pin" size={13} />
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                      {all.length > shown.length && (
                        <p className="wm-meta">
                          Mostrando {shown.length} de {all.length}. Busque para achar os outros.
                        </p>
                      )}
                    </>
                  );
                })()}
              </section>
            </>
          )}
          {panelTab === "legendas" && (
            <>
              {(map.cultures ?? []).length > 0 && (
                <section className="profile-card wm-legend wm-cultures">
                  <h3>Culturas</h3>
                  <ul>
                    {(map.cultures ?? []).map((c) => (
                      <li
                        key={c.id}
                        title={`Nomes no estilo ${nameBase(c.base).label.toLowerCase()}`}
                      >
                        <span style={{ background: c.color }} />
                        <div>
                          {c.name}
                          <small>
                            {CULTURE_TYPES[c.type]} · {nameBase(c.base).label}
                          </small>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {society.religions.length > 0 && (
                <section className="profile-card wm-legend wm-cultures">
                  <h3>Religiões</h3>
                  <ul>
                    {society.religions.map((r) => (
                      <li key={r.name} title={`Divindade: ${r.deity}`}>
                        <span style={{ background: r.color }} />
                        <div>
                          {r.name}
                          <small>
                            {r.type} · {r.form}
                          </small>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {layers.marcadores && society.markers.length > 0 && (
                <section className="profile-card wm-legend wm-markers">
                  <h3>Marcadores</h3>
                  <ul>
                    {(Object.keys(MARKER_TYPES) as (keyof typeof MARKER_TYPES)[])
                      .filter((k) => society.markers.some((m) => m.type === k))
                      .map((k) => (
                        <li key={k}>
                          <span className="wm-marker-icon">
                            <MarkerGlyph type={k} size={18} />
                          </span>
                          {MARKER_TYPES[k].label}
                        </li>
                      ))}
                  </ul>
                  <button
                    type="button"
                    className="btn ghost sm"
                    onClick={() => setTool("marcador")}
                  >
                    <Icon name="star" size={14} /> Pôr marcador
                  </button>
                </section>
              )}
              <section className="profile-card wm-legend wm-cultures">
                <h3>Riqueza</h3>
                <ul>
                  {(["rico", "medio", "pobre"] as const).map((w) => (
                    <li key={w}>
                      <span style={{ background: WEALTH_COLORS[w] }} />
                      <div>
                        {WEALTH_LABEL[w]}
                        <small>
                          {map.states
                            .filter((s) => economy.states.get(s.id)?.wealth === w)
                            .map((s) => s.name)
                            .join(", ") || "nenhum"}
                        </small>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
              <section className="profile-card wm-legend wm-cultures">
                <h3>Economia (vocação)</h3>
                <ul>
                  {SECTORS.map((s) => (
                    <li key={s}>
                      <span style={{ background: SECTOR_COLORS[s] }} />
                      <div>
                        {sectorLabel(s, map.options.era ?? "fantasia")}
                        <small>
                          {[...economy.cities.values()].filter((c) => c.main === s).length} cidades
                          · {[...economy.states.values()].filter((c) => c.main === s).length}{" "}
                          estados
                        </small>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
              <section className="profile-card wm-legend">
                <h3>Biomas</h3>
                <ul>
                  {BIOMES.slice(
                    1,
                    (map.options.era ?? "fantasia") === "fantasia" ? 14 : undefined,
                  ).map((b) => (
                    <li key={b.name}>
                      <span style={{ background: b.color }} />
                      {b.name}
                    </li>
                  ))}
                </ul>
              </section>
            </>
          )}
        </aside>
      )}
    </div>
  );
}

/** Linha da régua: pontos, trechos e o polígono (quando tem 3 ou mais pontos). */
function drawMeasure(
  ctx: CanvasRenderingContext2D,
  pts: [number, number][],
  view: { s: number; x: number; y: number },
) {
  const scr = pts.map(([x, y]) => [x * view.s + view.x, y * view.s + view.y] as const);
  ctx.save();
  ctx.lineJoin = "round";
  if (scr.length >= 3) {
    ctx.beginPath();
    scr.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fillStyle = "rgba(255, 214, 102, 0.14)";
    ctx.fill();
  }
  ctx.beginPath();
  scr.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.lineWidth = 4;
  ctx.strokeStyle = "rgba(10, 14, 22, 0.6)";
  ctx.stroke();
  ctx.setLineDash([8, 5]);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#ffd666";
  ctx.stroke();
  ctx.setLineDash([]);
  for (const [x, y] of scr) {
    ctx.beginPath();
    ctx.arc(x, y, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = "#ffd666";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#1a1f2b";
    ctx.stroke();
  }
  ctx.restore();
}

/** Resultado da régua: distância, área e tempo de viagem. */
function MeasurePanel(p: {
  pts: [number, number][];
  kmCell: number;
  era: "fantasia" | "atual";
  onClear(): void;
}) {
  const km = pathKm(p.pts, p.kmCell);
  const area = p.pts.length >= 3 ? areaKm2(p.pts, p.kmCell) : 0;
  return (
    <div className="wm-measure" role="status">
      {p.pts.length < 2 ? (
        <span>
          Clique no mapa para marcar pontos. A distância segue o caminho mais curto sobre o planeta;
          com três pontos ou mais, aparece a área. Backspace desfaz, Esc limpa.
        </span>
      ) : (
        <>
          <div className="wm-measure-main">
            <strong>{fmtKm(km)}</strong>
            {area > 0 && <span>área {fmtKm(area, "km²")}</span>}
            <button type="button" className="btn ghost sm" onClick={p.onClear}>
              Limpar
            </button>
          </div>
          <ul className="wm-measure-travel">
            {TRAVEL[p.era].map((t) => (
              <li key={t.label}>
                <span>{t.label}</span>
                <b>{travelTime(km, t)}</b>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

type ExportLayer = "rotulos" | "fronteiras" | "estradas" | "cidades" | "marcadores" | "grade";
interface ExportOptions {
  region: "planeta" | "vista";
  size: number;
  layers: Record<ExportLayer, boolean>;
  furniture: boolean;
}
/** Tamanhos da exportação: pixels por célula (planeta) ou multiplicador da tela (vista). */
const EXPORT_SIZES = [
  { label: "Pequeno", planet: 3, view: 1 },
  { label: "Médio", planet: 6, view: 2 },
  { label: "Grande", planet: 10, view: 3 },
  { label: "Enorme", planet: 14, view: 4 },
];
const EXPORT_LAYERS: [ExportLayer, string][] = [
  ["rotulos", "Nomes"],
  ["fronteiras", "Fronteiras"],
  ["estradas", "Rotas e estradas"],
  ["cidades", "Cidades"],
  ["marcadores", "Marcadores"],
  ["grade", "Grade de coordenadas"],
];

/** Janela "Exportar imagem": região, tamanho e camadas. */
function ExportDialog(p: {
  size: { w: number; h: number };
  layers: Record<string, boolean>;
  onClose(): void;
  onExport(o: ExportOptions): void;
}) {
  const [o, setO] = useState<ExportOptions>(() => ({
    region: "planeta",
    size: 1,
    furniture: true,
    layers: Object.fromEntries(EXPORT_LAYERS.map(([k]) => [k, p.layers[k] !== false])) as Record<
      ExportLayer,
      boolean
    >,
  }));
  const k = EXPORT_SIZES[o.size]!;
  const px =
    o.region === "vista"
      ? [Math.round(p.size.w * k.view), Math.round(p.size.h * k.view)]
      : [COLS * k.planet, ROWS * k.planet];
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && p.onClose()}
    >
      <form
        className="panel modal wm-export"
        role="dialog"
        aria-modal="true"
        aria-labelledby="wm-export-title"
        onSubmit={(e) => {
          e.preventDefault();
          p.onExport(o);
        }}
      >
        <div className="row-title">
          <h2 id="wm-export-title" className="modal-title">
            Exportar imagem
          </h2>
          <button type="button" className="icon-btn" aria-label="Fechar" onClick={p.onClose}>
            <Icon name="close" size={16} />
          </button>
        </div>
        <span className="kicker">Região</span>
        <div className="segmented wide" role="radiogroup" aria-label="Região">
          {(
            [
              ["planeta", "Planeta inteiro"],
              ["vista", "Área visível"],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={o.region === v}
              onClick={() => setO({ ...o, region: v })}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="kicker">Tamanho</span>
        <div className="segmented wide" role="radiogroup" aria-label="Tamanho">
          {EXPORT_SIZES.map((sz, i) => (
            <button
              key={sz.label}
              type="button"
              role="radio"
              aria-checked={o.size === i}
              onClick={() => setO({ ...o, size: i })}
            >
              {sz.label}
            </button>
          ))}
        </div>
        <p className="field-hint">
          {px[0]!.toLocaleString("pt-BR")} × {px[1]!.toLocaleString("pt-BR")} pixels
        </p>
        <span className="kicker">Camadas</span>
        <div className="wm-export-layers">
          {EXPORT_LAYERS.map(([key, label]) => (
            <label key={key}>
              <input
                type="checkbox"
                checked={o.layers[key]}
                onChange={(e) => setO({ ...o, layers: { ...o.layers, [key]: e.target.checked } })}
              />
              {label}
            </label>
          ))}
          <label>
            <input
              type="checkbox"
              checked={o.furniture}
              onChange={(e) => setO({ ...o, furniture: e.target.checked })}
            />
            Rosa dos ventos e escala
          </label>
        </div>
        <div className="wm-export-actions">
          <button type="button" className="btn ghost" onClick={p.onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn primary">
            <Icon name="export" size={14} /> Exportar
          </button>
        </div>
      </form>
    </div>
  );
}
