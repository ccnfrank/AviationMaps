import { invoke } from "@tauri-apps/api/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchAirport, fetchForecastWinds, fetchMetar, fetchTaf, isValidIcao, normalizeIcao } from "./weather";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

describe("código ICAO", () => {
  it("normaliza espaços e maiúsculas", () => {
    expect(normalizeIcao("  sbsp ")).toBe("SBSP");
    expect(normalizeIcao(undefined)).toBe("");
  });

  it("aceita só quatro letras ou números, em maiúsculas", () => {
    expect(isValidIcao("SBSP")).toBe(true);
    expect(isValidIcao("K1G4")).toBe(true);
    expect(isValidIcao("SBS")).toBe(false);
    expect(isValidIcao("SBSPX")).toBe(false);
    expect(isValidIcao("SB SP")).toBe(false);
    expect(isValidIcao("sbsp")).toBe(false);
  });
});

describe("consulta de METAR e TAF", () => {
  beforeEach(() => {
    vi.mocked(invoke).mockReset();
  });

  it("pede o código ao Rust e devolve o primeiro item da lista", async () => {
    vi.mocked(invoke).mockResolvedValueOnce(JSON.stringify([{ icaoId: "SBSP", rawOb: "METAR SBSP" }]));
    expect(await fetchMetar("SBSP")).toEqual({ icaoId: "SBSP", rawOb: "METAR SBSP" });
    expect(invoke).toHaveBeenCalledWith("fetch_metar", { icao: "SBSP" });
  });

  it("corpo vazio (a API não tem dado para o código) devolve null", async () => {
    vi.mocked(invoke).mockResolvedValueOnce("");
    expect(await fetchTaf("ZZZZ")).toBeNull();
    expect(invoke).toHaveBeenCalledWith("fetch_taf", { icao: "ZZZZ" });
  });

  it("lista vazia devolve null", async () => {
    vi.mocked(invoke).mockResolvedValueOnce("[]");
    expect(await fetchMetar("SBSP")).toBeNull();
  });

  it("erro do Rust chega como rejeição", async () => {
    vi.mocked(invoke).mockRejectedValueOnce("HTTP 429 Too Many Requests");
    await expect(fetchMetar("SBSP")).rejects.toBe("HTTP 429 Too Many Requests");
  });
});

describe("aeródromo e previsão de vento", () => {
  beforeEach(() => {
    vi.mocked(invoke).mockReset();
  });

  it("pede o aeródromo ao Rust e devolve o primeiro item (com lat e lon)", async () => {
    vi.mocked(invoke).mockResolvedValueOnce(JSON.stringify([{ icaoId: "SBSP", lat: -23.6285, lon: -46.6549 }]));
    expect(await fetchAirport("SBSP")).toEqual({ icaoId: "SBSP", lat: -23.6285, lon: -46.6549 });
    expect(invoke).toHaveBeenCalledWith("fetch_airport", { icao: "SBSP" });
  });

  it("aeródromo sem dado (corpo vazio) devolve null", async () => {
    vi.mocked(invoke).mockResolvedValueOnce("");
    expect(await fetchAirport("ZZZZ")).toBeNull();
  });

  it("pede a previsão ao Rust com lat e lon, e devolve o JSON parseado", async () => {
    const forecast = { hourly: { time: ["2026-11-29T10:00"] } };
    vi.mocked(invoke).mockResolvedValueOnce(JSON.stringify(forecast));
    expect(await fetchForecastWinds(-23.6, -46.6)).toEqual(forecast);
    expect(invoke).toHaveBeenCalledWith("fetch_forecast_winds", { lat: -23.6, lon: -46.6 });
  });
});
