import { describe, expect, it } from "vitest";
import { KeyValueFs, MemoryStore } from "../platform/kvFs";
import {
  EMPTY_BOARD,
  PLOT_FILE,
  addCard,
  addLink,
  arrangeByDate,
  boardBounds,
  duplicateCards,
  edgePoint,
  groupCards,
  reparent,
  withContents,
  loadPlot,
  mergePlot,
  moveCards,
  parsePlot,
  removeItems,
  sanitizePlot,
  savePlot,
  updateCard,
  updateLink,
} from "./board";

function sample() {
  let b = EMPTY_BOARD;
  const a = addCard(b, { x: 0, y: 0, title: "Início" });
  b = a.board;
  const c = addCard(b, { x: 300, y: 0, title: "Conflito", color: "vermelho" });
  b = c.board;
  const l = addLink(b, a.card.id, c.card.id);
  return { b: l.board, a: a.card, c: c.card, link: l.link! };
}

describe("enredo", () => {
  it("cria cartões e liga sem repetir nem ligar a si mesmo", () => {
    const { b, a, c, link } = sample();
    expect(b.cards.map((x) => x.title)).toEqual(["Início", "Conflito"]);
    expect(link).toMatchObject({ from: a.id, to: c.id, style: "seta", label: "" });
    expect(addLink(b, c.id, a.id).board).toBe(b);
    expect(addLink(b, a.id, a.id).link).toBeNull();
    expect(addLink(b, a.id, "cd_naoexiste").link).toBeNull();
  });

  it("move, edita, duplica e apaga (com as ligações)", () => {
    const { b, a, c, link } = sample();
    const moved = moveCards(b, [a.id], 10.4, -5);
    expect(moved.cards[0]).toMatchObject({ x: 10, y: -5 });
    expect(moved.cards[1]).toMatchObject({ x: 300, y: 0 });
    const edited = updateLink(updateCard(b, c.id, { text: "Ela some." }), link.id, {
      label: "causa",
    });
    expect(edited.cards[1]!.text).toBe("Ela some.");
    expect(edited.links[0]!.label).toBe("causa");
    const dup = duplicateCards(b, [a.id, c.id]);
    expect(dup.board.cards).toHaveLength(4);
    expect(dup.board.links).toHaveLength(2);
    expect(dup.board.links[1]).toMatchObject({ from: dup.ids[0], to: dup.ids[1] });
    const gone = removeItems(b, [a.id]);
    expect(gone.cards.map((x) => x.id)).toEqual([c.id]);
    expect(gone.links).toEqual([]);
    expect(removeItems(b, [link.id]).cards).toHaveLength(2);
  });

  it("grava e lê o arquivo, e confere o que veio de fora", async () => {
    const fs = new KeyValueFs(new MemoryStore(), "browser:teste");
    expect(await loadPlot(fs)).toEqual(EMPTY_BOARD);
    const { b } = sample();
    await savePlot(fs, b);
    expect(await loadPlot(fs)).toEqual(b);
    await fs.writeText(PLOT_FILE, "{quebrado");
    expect(await loadPlot(fs)).toEqual(EMPTY_BOARD);

    const dirty = sanitizePlot({
      cards: [
        { id: "cd_1", x: "a", y: 1e12, w: 5, title: 7, text: "x".repeat(9000), color: "rosa" },
        { id: "cd_1", x: 0, y: 0 },
        { id: "../mal", x: 0, y: 0 },
        { id: "cd_2", x: 1, y: 2, docId: "sc_abc" },
      ],
      links: [
        { id: "lk_1", from: "cd_1", to: "cd_2", style: "zigue", label: 3 },
        { id: "lk_2", from: "cd_1", to: "cd_1" },
        { id: "lk_3", from: "cd_1", to: "cd_9" },
      ],
    });
    expect(dirty.cards).toHaveLength(2);
    expect(dirty.cards[0]).toEqual({
      id: "cd_1",
      x: 0,
      y: 1e6,
      w: 120,
      title: "",
      text: "x".repeat(5000),
      color: "padrao",
    });
    expect(dirty.cards[1]!.docId).toBe("sc_abc");
    expect(dirty.links).toEqual([
      { id: "lk_1", from: "cd_1", to: "cd_2", label: "", style: "seta" },
    ]);
    expect(parsePlot("[]")).toEqual(EMPTY_BOARD);
  });

  it("junta as versões de dois computadores sem perder nada", () => {
    const { b, a } = sample();
    const local = updateCard(b, a.id, { title: "Começo" });
    const remoteNew = addCard(b, { x: 0, y: 200, title: "Do outro computador" });
    const remote = addLink(remoteNew.board, remoteNew.card.id, a.id).board;
    const merged = mergePlot(local, updateCard(remote, a.id, { title: "Outro nome" }));
    expect(merged.cards.map((c) => c.title)).toEqual(["Começo", "Conflito", "Do outro computador"]);
    expect(merged.links).toHaveLength(2);
  });

  it("guarda a data e ordena os cartões por ela", () => {
    const { b, a, c } = sample();
    const dated = updateCard(updateCard(b, a.id, { day: 40 }), c.id, { day: -3 });
    const extra = addCard(dated, { x: 50, y: 400, title: "Sem data" });
    const read = sanitizePlot(JSON.parse(JSON.stringify(extra.board)));
    expect(read.cards.map((x) => x.day)).toEqual([40, -3, undefined]);
    expect(
      sanitizePlot({ cards: [{ id: "cd_1", day: 1.5, eventId: "6f1c-ab" }] }).cards[0],
    ).toMatchObject({
      eventId: "6f1c-ab",
    });
    const ids = extra.board.cards.map((x) => x.id);
    const row = arrangeByDate(extra.board, ids, (x) => x.day ?? null);
    expect(row.cards.map((x) => [x.title, x.x, x.y])).toEqual([
      ["Início", 260, 0],
      ["Conflito", 0, 0],
      ["Sem data", 50, 400],
    ]);
  });

  it("guarda o tipo e a imagem do cartão (só de anexos/)", () => {
    const read = sanitizePlot({
      cards: [
        { id: "cd_1", type: "personagens", image: "anexos/lucas.png" },
        { id: "cd_2", type: "livre", image: "../segredo.png" },
        { id: "cd_3", type: "dragao", image: "anexos/a/b.png" },
        { id: "cd_4", type: "capitulo", image: "anexos/..png" },
      ],
    });
    expect(read.cards.map((c) => [c.type, c.image])).toEqual([
      ["personagens", "anexos/lucas.png"],
      [undefined, undefined],
      [undefined, undefined],
      ["capitulo", undefined],
    ]);
  });

  it("agrupa: o grupo leva o que tem dentro, cresce e solta sem perder nada", () => {
    const { b, a, c, link } = sample();
    const g = groupCards(b, [a.id, c.id], {}, "Ato 1");
    const group = g.card!;
    expect(group).toMatchObject({ group: true, title: "Ato 1", x: -24, y: -52, w: 548, h: 166 });
    expect(g.board.cards.filter((x) => x.parent === group.id)).toHaveLength(2);
    // Ligação do grupo com um cartão de dentro e com um de fora, e a antiga continua.
    const out = addCard(g.board, { x: 900, y: 0, title: "Fora" });
    let bb = addLink(out.board, group.id, out.card.id).board;
    bb = addLink(bb, a.id, out.card.id).board;
    expect(bb.links).toHaveLength(3);
    expect(bb.links[0]).toEqual(link);
    // Mover o grupo move o que está dentro.
    const moved = moveCards(bb, [group.id], 100, 10);
    expect(moved.cards.find((x) => x.id === a.id)).toMatchObject({ x: 100, y: 10 });
    expect(moved.cards.find((x) => x.id === out.card.id)).toMatchObject({ x: 900 });
    // Arrastar o cartão de fora para dentro: entra e o grupo cresce.
    const inside = reparent(moveCards(bb, [out.card.id], -700, 40), [out.card.id]);
    expect(inside.cards.find((x) => x.id === out.card.id)!.parent).toBe(group.id);
    expect(inside.cards.find((x) => x.id === group.id)!.h).toBe(40 + 90 + 24 + 52);
    // ...e para fora de novo: sai.
    const outside = reparent(moveCards(inside, [out.card.id], 2000, 0), [out.card.id]);
    expect(outside.cards.find((x) => x.id === out.card.id)!.parent).toBeUndefined();
    expect([...withContents(inside, [group.id])].sort()).toEqual(
      [group.id, a.id, c.id, out.card.id].sort(),
    );
    // Duplicar o grupo duplica o que tem dentro, ligado ao grupo novo.
    const dup = duplicateCards(bb, [group.id]);
    expect(dup.ids).toHaveLength(1);
    expect(dup.board.cards.filter((x) => x.parent === dup.ids[0])).toHaveLength(2);
    // Desfazer o grupo: os cartões ficam, sem grupo; as ligações deles também.
    const ungrouped = removeItems(bb, [group.id]);
    expect(ungrouped.cards.map((x) => x.parent)).toEqual([undefined, undefined, undefined]);
    expect(ungrouped.links).toHaveLength(2);
    // Arquivo de fora: grupo inexistente ou ciclo saem.
    const read = sanitizePlot({
      cards: [
        { id: "g1", group: true, h: 50, parent: "g2" },
        { id: "g2", group: true, parent: "g1" },
        { id: "c1", parent: "c2" },
        { id: "c2", parent: "g1" },
      ],
    });
    expect(read.cards.map((x) => [x.id, x.parent ?? null, x.h ?? null])).toEqual([
      ["g1", null, 120],
      ["g2", "g1", 300],
      ["c1", null, null],
      ["c2", "g1", null],
    ]);
  });

  it("calcula os limites e o ponto na borda", () => {
    const { b } = sample();
    expect(boardBounds(b)).toEqual({ x: 0, y: 0, w: 500, h: 90 });
    expect(boardBounds(EMPTY_BOARD)).toBeNull();
    const r = { x: 0, y: 0, w: 200, h: 100 };
    expect(edgePoint(r, { x: 1000, y: 50 })).toEqual({ x: 200, y: 50 });
    expect(edgePoint(r, { x: 100, y: -500 })).toEqual({ x: 100, y: 0 });
  });
});
