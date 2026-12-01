import { useRef } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { Icon } from "../ui/Icon";
import { useSettings } from "../state/settings";
import { useApp } from "../state/store";
import { TextStyleButton } from "./TextStylePanel";
import { useComments } from "../state/comments";
import {
  BLOCK_STYLES,
  blockStyle,
  clearFormatting,
  MARKS,
  setBlockStyle,
  shortcut,
  toggleMark,
  type BlockStyle,
} from "./formatting";

export function Toolbar({
  editor,
  onAttach,
  onComment,
}: {
  editor: Editor | null;
  onAttach(files: File[]): void;
  onComment(): void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? {
            style: blockStyle(e),
            bold: e.isActive("bold"),
            italic: e.isActive("italic"),
            strike: e.isActive("strike"),
            highlight: e.isActive("highlight"),
            bullet: e.isActive("bulletList"),
            ordered: e.isActive("orderedList"),
            quote: e.isActive("blockquote"),
            selected: !e.state.selection.empty,
            align:
              (["center", "right", "justify"] as const).find((a) => e.isActive({ textAlign: a })) ??
              ("left" as const),
            canIndent: e.can().sinkListItem("listItem"),
            canOutdent: e.can().liftListItem("listItem"),
          }
        : null,
  });
  const minimap = useSettings((s) => s.minimap);
  const bookView = useSettings((s) => s.bookView);
  const commentsOpen = useComments((s) => s.panelOpen);
  const openComments = useComments((s) => s.comments.filter((c) => !c.resolved).length);
  const setSettings = useSettings((s) => s.set);
  if (!editor || !state) return <div className="toolbar" />;
  const chain = () => editor.chain().focus();

  const blocks = [
    {
      id: "bullet",
      label: "Lista com marcadores",
      icon: "list",
      on: state.bullet,
      run: () => chain().toggleBulletList().run(),
    },
    {
      id: "ordered",
      label: "Lista numerada",
      icon: "listOrdered",
      on: state.ordered,
      run: () => chain().toggleOrderedList().run(),
    },
    {
      id: "indent",
      label: "Aumentar recuo do item da lista (Tab)",
      icon: "indent",
      on: false,
      disabled: !state.canIndent,
      run: () => chain().sinkListItem("listItem").run(),
    },
    {
      id: "outdent",
      label: "Diminuir recuo do item da lista (Shift+Tab)",
      icon: "outdent",
      on: false,
      disabled: !state.canOutdent,
      run: () => chain().liftListItem("listItem").run(),
    },
    {
      id: "quote",
      label: "Citação",
      icon: "quote",
      on: state.quote,
      run: () => chain().toggleBlockquote().run(),
    },
    {
      id: "break",
      label: "Separador de cena (* * *)",
      icon: "separator",
      on: false,
      run: () => chain().setHorizontalRule().run(),
    },
  ];

  return (
    <div className="toolbar" role="toolbar" aria-label="Formatação">
      <select
        className="tool-select"
        aria-label="Estilo do parágrafo"
        value={state.style}
        onChange={(e) => setBlockStyle(editor, e.target.value as BlockStyle)}
      >
        {BLOCK_STYLES.map((s) => (
          <option key={s.id} value={s.id}>
            {s.label}
          </option>
        ))}
      </select>
      <TextStyleButton />
      <span className="toolbar-sep" />
      {MARKS.map((m) => (
        <ToolButton
          key={m.id}
          label={`${m.label} (${m.keys})`}
          icon={m.icon}
          on={state[m.id]}
          run={() => toggleMark(editor, m.id)}
        />
      ))}
      <span className="toolbar-sep" />
      {(
        [
          ["left", "alignLeft", "Alinhar à esquerda", "Mod+Shift+L"],
          ["center", "alignCenter", "Centralizar", "Mod+Shift+E"],
          ["justify", "alignJustify", "Justificar", "Mod+Shift+J"],
          ["right", "alignRight", "Alinhar à direita", "Mod+Shift+R"],
        ] as const
      ).map(([a, icon, label, keys]) => (
        <ToolButton
          key={a}
          label={`${label} (${shortcut(keys)})`}
          icon={icon}
          on={state.align === a}
          run={() => chain().setTextAlign(a).run()}
        />
      ))}
      <span className="toolbar-sep" />
      {blocks.map((t) => (
        <ToolButton
          key={t.id}
          label={t.label}
          icon={t.icon}
          on={t.on}
          disabled={"disabled" in t ? t.disabled : false}
          run={t.run}
        />
      ))}
      <ToolButton label="Limpar formatação" icon="clear" run={() => clearFormatting(editor)} />
      <span className="toolbar-sep" />
      <ToolButton
        label="Inserir imagem. Também dá para arrastar ou colar no texto."
        icon="image"
        run={() => imageInput.current?.click()}
      />
      <input
        ref={imageInput}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/avif"
        multiple
        hidden
        onChange={(e) => {
          onAttach([...(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />
      <ToolButton
        label="Anexar arquivo (imagem, vídeo, áudio…). Também dá para arrastar ou colar no texto."
        icon="paperclip"
        run={() => fileInput.current?.click()}
      />
      <input
        ref={fileInput}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          onAttach([...(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />
      <span className="toolbar-sep" />
      <ToolButton
        label={`Desfazer (${shortcut("Mod+Z")})`}
        icon="undo"
        run={() => editor.commands.undo()}
      />
      <ToolButton
        label={`Refazer (${shortcut("Mod+Shift+Z")})`}
        icon="redo"
        run={() => editor.commands.redo()}
      />
      <span className="toolbar-sep" />
      <button
        type="button"
        className="tool tool-text"
        title={`Comentar o trecho selecionado (${shortcut("Mod+Alt+M")})`}
        disabled={!state.selected}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onComment}
      >
        <Icon name="comment" /> Comentar
      </button>
      <span className="toolbar-spacer" />
      <button
        type="button"
        className="tool tool-count"
        title={commentsOpen ? "Esconder comentários" : "Mostrar comentários"}
        aria-label={`Comentários (${openComments})`}
        aria-pressed={commentsOpen}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => useComments.getState().setPanel(!commentsOpen)}
      >
        <Icon name="comment" />
        {openComments > 0 && <span className="tool-badge">{openComments}</span>}
      </button>
      <ToolButton
        label="Histórico de versões"
        icon="history"
        run={() => useApp.getState().setView("history")}
      />
      <ToolButton
        label={bookView ? "Fechar o livro diagramado" : "Ver o livro diagramado (páginas duplas)"}
        icon="book"
        on={bookView}
        run={() => setSettings({ bookView: !bookView })}
      />
      <ToolButton
        label={minimap ? "Esconder minimapa" : "Mostrar minimapa"}
        icon="star"
        on={minimap}
        run={() => setSettings({ minimap: !minimap })}
      />
    </div>
  );
}

function ToolButton({
  label,
  icon,
  on,
  disabled,
  run,
}: {
  label: string;
  icon: string;
  on?: boolean;
  disabled?: boolean;
  run: () => void;
}) {
  return (
    <button
      type="button"
      className="tool"
      title={label}
      aria-label={label}
      aria-pressed={on}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={run}
    >
      <Icon name={icon} />
    </button>
  );
}
