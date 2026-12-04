/**
 * Faixas que rolam para o lado (abas, barras de botões): a roda do mouse, que só
 * anda para cima e para baixo, passa a rolá-las na horizontal quando não cabem.
 */
const SELECTOR = ".settings-tabs, [data-hscroll]";

export function installWheelScroll(root: Document = document) {
  const onWheel = (e: WheelEvent) => {
    if (e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
    const el = (e.target as Element | null)?.closest?.(SELECTOR) as HTMLElement | null;
    if (!el || el.scrollWidth <= el.clientWidth + 1) return;
    const before = el.scrollLeft;
    el.scrollLeft += e.deltaY;
    if (el.scrollLeft !== before) e.preventDefault();
  };
  root.addEventListener("wheel", onWheel, { passive: false });
  return () => root.removeEventListener("wheel", onWheel);
}
