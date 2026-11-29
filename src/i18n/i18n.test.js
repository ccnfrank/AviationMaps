import { afterEach, describe, expect, it } from "vitest";
import i18n, { LANGUAGES, readLanguage, setLanguage } from "./index";

describe("idioma", () => {
  afterEach(() => setLanguage("en"));

  it("oferece inglês e português", () => {
    expect(LANGUAGES.map((l) => l.code)).toEqual(["en", "pt"]);
  });

  it("troca os textos e guarda a escolha", () => {
    setLanguage("pt");
    expect(i18n.t("app.loadFolder")).toBe("Carregar diretório de mapas");
    expect(localStorage.getItem("mapareader.language")).toBe("pt");
    expect(readLanguage()).toBe("pt");
  });
});

describe("textos do vento", () => {
  it("vento tem as mesmas chaves em inglês e português", async () => {
    const en = (await import("./locales/en.json")).default;
    const pt = (await import("./locales/pt.json")).default;
    expect(Object.keys(pt.wind).sort()).toEqual(Object.keys(en.wind).sort());
  });
});
