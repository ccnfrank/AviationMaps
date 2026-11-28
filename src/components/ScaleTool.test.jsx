import { render, screen, fireEvent, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import ScaleTool from "./ScaleTool";

// Guarda o estado como o Preview faz, para as escolhas aparecerem no botão e no tipo.
function Harness() {
  const [type, setType] = useState(null);
  const [text, setText] = useState("");
  return <ScaleTool type={type} onType={setType} text={text} onText={setText} />;
}

const optionsOf = (group) => within(group).getAllByRole("menuitemradio").map((o) => o.textContent);
const openScale = () => fireEvent.click(screen.getByRole("button", { name: /Map scale/ }));
const pickType = (name) => fireEvent.click(screen.getByRole("button", { name }));

describe("ferramenta da escala", () => {
  it("tem só os dois tipos de mapa, aviação e terrestre, sem nenhum escolhido no início", () => {
    render(<Harness />);
    expect(screen.getByRole("button", { name: "Aviation" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Land" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByRole("button", { name: "Nautical" })).toBeNull();
  });

  it("escolher um tipo marca o botão, e clicar de novo desmarca", () => {
    render(<Harness />);
    const aviation = screen.getByRole("button", { name: "Aviation" });
    fireEvent.click(aviation);
    expect(aviation).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(aviation);
    expect(aviation).toHaveAttribute("aria-pressed", "false");
  });

  it("não tem mais campo para digitar a escala", () => {
    render(<Harness />);
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("sem tipo escolhido, o menu só pede o tipo, sem nenhuma escala", () => {
    render(<Harness />);
    openScale();
    expect(screen.getByText("Choose the map type to see its scales")).toBeInTheDocument();
    expect(screen.queryAllByRole("menuitemradio")).toHaveLength(1);
    expect(screen.getByRole("menuitemradio", { name: "No scale" })).toBeInTheDocument();
  });

  it("com o tipo aviação, o menu lista só as cartas aéreas", () => {
    render(<Harness />);
    pickType("Aviation");
    openScale();
    expect(optionsOf(screen.getByRole("group", { name: "Aeronautical charts" }))).toEqual([
      "1:250,000", "1:500,000", "1:1,000,000", "1:2,000,000",
    ]);
    expect(screen.queryByRole("group", { name: "Land charts" })).toBeNull();
  });

  it("com o tipo terrestre, o menu lista só as cartas terrestres", () => {
    render(<Harness />);
    pickType("Land");
    openScale();
    expect(optionsOf(screen.getByRole("group", { name: "Land charts" }))).toEqual([
      "1:2,000", "1:5,000", "1:10,000", "1:25,000", "1:50,000", "1:100,000",
      "1:250,000", "1:500,000", "1:1,000,000", "1:2,500,000", "1:5,000,000",
    ]);
    expect(screen.queryByRole("group", { name: "Aeronautical charts" })).toBeNull();
  });

  it("escolher uma escala fecha o menu e mostra a escala no botão", () => {
    render(<Harness />);
    pickType("Aviation");
    openScale();
    fireEvent.click(screen.getByRole("menuitemradio", { name: "1:500,000" }));
    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.getByRole("button", { name: "Map scale 1:500,000" })).toHaveTextContent("1:500,000");
  });

  it("a escala escolhida vem marcada no menu, e as outras não", () => {
    render(<Harness />);
    pickType("Land");
    openScale();
    fireEvent.click(screen.getByRole("menuitemradio", { name: "1:25,000" }));
    openScale();
    expect(screen.getByRole("menuitemradio", { name: "1:25,000" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("menuitemradio", { name: "1:50,000" })).toHaveAttribute("aria-checked", "false");
  });

  it("trocar o tipo não apaga a escala já escolhida", () => {
    render(<Harness />);
    pickType("Land");
    openScale();
    fireEvent.click(screen.getByRole("menuitemradio", { name: "1:25,000" }));
    pickType("Aviation");
    expect(screen.getByRole("button", { name: "Map scale 1:25,000" })).toHaveTextContent("1:25,000");
  });

  it("Sem escala, no fim do menu, limpa a escala", () => {
    render(<Harness />);
    pickType("Aviation");
    openScale();
    fireEvent.click(screen.getByRole("menuitemradio", { name: "1:250,000" }));
    openScale();
    fireEvent.click(screen.getByRole("menuitemradio", { name: "No scale" }));
    expect(screen.getByRole("button", { name: "Map scale" })).toHaveTextContent("Scale");
  });

  it("uma escala guardada em outro formato aparece normalizada no botão", () => {
    render(<ScaleTool type={null} onType={() => {}} text="2:100000" onText={() => {}} />);
    expect(screen.getByRole("button", { name: "Map scale 1:50,000" })).toHaveTextContent("1:50,000");
  });

  it("Esc fecha o menu e devolve o foco ao botão", () => {
    render(<Harness />);
    pickType("Aviation");
    const button = screen.getByRole("button", { name: "Map scale" });
    openScale();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(button).toHaveFocus();
  });

  it("clicar fora do menu fecha o menu", () => {
    render(<Harness />);
    pickType("Aviation");
    openScale();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("ao abrir, o foco vai para a primeira escala, e as setas levam entre elas", () => {
    render(<Harness />);
    pickType("Aviation");
    openScale();
    const aerial = screen.getByRole("group", { name: "Aeronautical charts" });
    expect(within(aerial).getByRole("menuitemradio", { name: "1:250,000" })).toHaveFocus();
    fireEvent.keyDown(document.activeElement, { key: "ArrowDown" });
    expect(within(aerial).getByRole("menuitemradio", { name: "1:500,000" })).toHaveFocus();
    fireEvent.keyDown(document.activeElement, { key: "ArrowUp" });
    expect(within(aerial).getByRole("menuitemradio", { name: "1:250,000" })).toHaveFocus();
  });

  it("as setas ← e → não chegam à janela, para não trocar de mapa", () => {
    const onWindowKey = vi.fn();
    window.addEventListener("keydown", onWindowKey);
    try {
      render(<Harness />);
      pickType("Aviation");
      openScale();
      fireEvent.keyDown(document.activeElement, { key: "ArrowRight" });
      expect(onWindowKey).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener("keydown", onWindowKey);
    }
  });
});
