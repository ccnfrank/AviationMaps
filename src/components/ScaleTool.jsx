import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Mountain, Plane } from "lucide-react";
import { useTranslation } from "react-i18next";
import { AERIAL_SCALES, LAND_SCALES, formatScale, parseScale } from "../lib/scale";

// Tipos de mapa: definem as unidades das medidas (aviação em milhas náuticas; terrestre, em metros e km)
// e a lista de escalas que o menu mostra. Sem tipo escolhido, o menu só pede que se escolha um.
const MAP_TYPES = [
  { id: "aviation", labelKey: "scale.aviation", Icon: Plane, titleKey: "scale.aerialCharts", scales: AERIAL_SCALES },
  { id: "land", labelKey: "scale.land", Icon: Mountain, titleKey: "scale.landCharts", scales: LAND_SCALES },
];

// Menu de escalas: largura fixa e a folga até a borda da janela.
const MENU_WIDTH = 200;
const EDGE = 8;

// Escala do mapa: escolhe o tipo e, num menu popup, a escala da carta daquele tipo.
// `type` é o tipo escolhido (ou null) e `text` a escala guardada, como "1:1000000"; quem guarda os dois é quem usa.
export default function ScaleTool({ type, onType, text, onText }) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState(null); // onde o menu fica, acima do botão: { x, bottom, maxHeight }
  const buttonRef = useRef(null);
  const menuRef = useRef(null);
  const menuId = useId();
  const listId = useId();
  const kind = MAP_TYPES.find((m) => m.id === type);
  const denominator = parseScale(text);
  const current = denominator == null ? null : formatScale(denominator, language);

  // O menu abre acima do botão (a barra fica embaixo da janela), centralizado nele e sem sair da tela.
  const openMenu = () => {
    const r = buttonRef.current.getBoundingClientRect();
    const half = MENU_WIDTH / 2;
    setPlace({
      x: Math.min(Math.max(r.left + r.width / 2, half + EDGE), window.innerWidth - half - EDGE),
      bottom: window.innerHeight - r.top + EDGE,
      maxHeight: r.top - 2 * EDGE,
    });
    setOpen(true);
  };

  const choose = (value) => {
    onText(value);
    setOpen(false);
    buttonRef.current?.focus();
  };

  // Ao abrir, o foco vai para a escala atual; sem escala, para a primeira da lista (não para "Sem escala").
  useEffect(() => {
    if (!open) return;
    const menu = menuRef.current;
    const chosen = menu.querySelector('.scale-menu__item[aria-checked="true"]:not(.scale-menu__none)');
    (chosen ?? menu.querySelector('[role="menuitemradio"]'))?.focus();
  }, [open]);

  // Clique fora e mudança de tamanho da janela fecham o menu. O Esc fecha só o menu: é capturado na janela,
  // antes da visualização (que também fecha com Esc), e o foco volta ao botão.
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (buttonRef.current?.contains(e.target) || menuRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      buttonRef.current?.focus();
    };
    const onResize = () => setOpen(false);
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  // Setas sobem e descem entre as escalas. As teclas ficam no menu: ← e → trocam de mapa na janela.
  const onMenuKey = (e) => {
    e.stopPropagation();
    if (e.key === "Tab") {
      e.preventDefault();
      setOpen(false);
      buttonRef.current?.focus();
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = [...menuRef.current.querySelectorAll('[role="menuitemradio"]')];
    const i = items.indexOf(document.activeElement);
    const next = i < 0 ? 0 : (i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
    items[next].focus();
  };

  const scaleItem = (n) => (
    <button
      key={n}
      type="button"
      role="menuitemradio"
      aria-checked={denominator === n}
      className="scale-menu__item"
      onClick={() => choose(`1:${n}`)}
    >
      {formatScale(n, language)}
    </button>
  );

  return (
    <div className="scale-tool" role="group" aria-label={t("scale.group")}>
      <div className="scale-tool__types" role="group" aria-label={t("scale.type")}>
        {MAP_TYPES.map(({ id, labelKey, Icon }) => (
          <button
            key={id}
            type="button"
            className="tool-toggle"
            aria-pressed={type === id}
            aria-label={t(labelKey)}
            title={t(labelKey)}
            onClick={() => onType(type === id ? null : id)}
          >
            <Icon strokeWidth={1.8} aria-hidden="true" />
          </button>
        ))}
      </div>
      <button
        ref={buttonRef}
        type="button"
        className={`scale-tool__button${current ? "" : " is-empty"}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={current ? `${t("scale.label")} ${current}` : t("scale.label")}
        title={t("scale.title")}
        onClick={() => (open ? setOpen(false) : openMenu())}
      >
        <span>{current ?? t("scale.placeholder")}</span>
        <ChevronDown strokeWidth={1.8} aria-hidden="true" />
      </button>
      {/* No corpo da página, e não na barra: a barra esconde o que sai dela, e a janela da visualização cobre a página. */}
      {open && place && createPortal(
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={t("scale.menu")}
          className="scale-menu"
          style={{ left: place.x, bottom: place.bottom, maxHeight: place.maxHeight }}
          onKeyDown={onMenuKey}
        >
          {kind ? (
            <div role="group" aria-labelledby={listId} className="scale-menu__group">
              <div id={listId} className="scale-menu__heading">{t(kind.titleKey)}</div>
              {kind.scales.map(scaleItem)}
            </div>
          ) : (
            <div className="scale-menu__hint">{t("scale.chooseType")}</div>
          )}
          <div role="separator" className="scale-menu__sep" />
          <button
            type="button"
            role="menuitemradio"
            aria-checked={denominator == null}
            className="scale-menu__item scale-menu__none"
            onClick={() => choose("")}
          >
            {t("scale.none")}
          </button>
        </div>,
        document.body,
      )}
    </div>
  );
}
