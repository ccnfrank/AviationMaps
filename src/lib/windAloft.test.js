import { beforeEach, describe, expect, it, vi } from "vitest";
import { PRESSURE_LEVELS_HPA, WIND_API_SOURCE, feetToMeters, fetchWindAloft, pickHourIndex, windAtAltitude, windFromForecast } from "./windAloft";
import { fetchAirport, fetchForecastWinds } from "./weather";

// Só a consulta à rede é trocada; normalizeIcao e isValidIcao seguem os de verdade.
vi.mock("./weather", async (importOriginal) => ({
  ...(await importOriginal()),
  fetchAirport: vi.fn(),
  fetchForecastWinds: vi.fn(),
}));

// Horas de uma grade de previsão, em GMT, no formato da Open-Meteo ("YYYY-MM-DDTHH:MM").
const hours = (start = "2026-11-29T00:00", count = 48) => {
  const base = Date.parse(`${start}:00Z`);
  return Array.from({ length: count }, (_, i) => new Date(base + i * 3600e3).toISOString().slice(0, 16));
};

// Alturas geopotenciais (m) dos 16 níveis, do chão para o alto, na mesma ordem de PRESSURE_LEVELS_HPA.
const HEIGHTS = [141, 330, 500, 807, 1000, 1527, 2000, 3164, 4200, 5883, 7605, 9150, 10987, 12472, 14278, 16679];

// Previsão sintética: o mesmo vento (velocidade em nós, direção de onde sopra) em todos os níveis e horas.
const forecastWith = ({ times = hours(), speed = 20, dir = 270 } = {}) => {
  const hourly = { time: times };
  PRESSURE_LEVELS_HPA.forEach((p, i) => {
    hourly[`wind_speed_${p}hPa`] = times.map(() => speed);
    hourly[`wind_direction_${p}hPa`] = times.map(() => dir);
    hourly[`geopotential_height_${p}hPa`] = times.map(() => HEIGHTS[i]);
  });
  return { hourly };
};

describe("altura", () => {
  it("converte pés em metros", () => {
    expect(feetToMeters(3000)).toBeCloseTo(914.4, 1);
  });
});

describe("escolha da hora", () => {
  it("pega a hora cheia mais perto de agora", () => {
    expect(pickHourIndex(hours(), Date.parse("2026-11-29T10:20Z"), 0)).toBe(10);
    expect(pickHourIndex(hours(), Date.parse("2026-11-29T10:40Z"), 0)).toBe(11);
  });

  // Review Focus 4: +24 h cabe nos dois dias de previsão.
  it("+24 h a partir de 23:40 cai na hora 23:00 do dia seguinte, dentro da grade", () => {
    expect(pickHourIndex(hours(), Date.parse("2026-11-29T23:40Z"), 24)).toBe(47);
  });

  it("sem horários, devolve -1", () => {
    expect(pickHourIndex([], Date.parse("2026-11-29T10:00Z"), 0)).toBe(-1);
  });
});

describe("vento na altura pedida", () => {
  it("interpola velocidade e direção entre os dois níveis que cercam a altura", () => {
    const r = windAtAltitude(
      [
        { height: 1000, speed: 10, dir: 270 },
        { height: 2000, speed: 20, dir: 270 },
      ],
      1500,
    );
    expect(r.speed).toBeCloseTo(15, 6);
    expect(r.dir).toBeCloseTo(270, 6);
  });

  it("altura fora dos níveis devolve null", () => {
    const levels = [
      { height: 1000, speed: 10, dir: 270 },
      { height: 2000, speed: 20, dir: 270 },
    ];
    expect(windAtAltitude(levels, 500)).toBeNull();
    expect(windAtAltitude(levels, 2500)).toBeNull();
  });

  // Review Focus 5: a média passa por 0°; a direção não pode sair como 360.
  it("direção perto de 0° sai em [0, 360), sem 360", () => {
    const r = windAtAltitude(
      [
        { height: 1000, speed: 10, dir: 350 },
        { height: 2000, speed: 10, dir: 10 },
      ],
      1500,
    );
    expect(r.dir).toBeGreaterThanOrEqual(0);
    expect(r.dir).toBeLessThan(360);
    expect(Math.min(r.dir, 360 - r.dir)).toBeLessThan(0.01);
    expect(r.speed).toBeCloseTo(9.85, 1);
  });

  // Review Focus 5: vento calmo não quebra a conversão.
  it("vento calmo dá velocidade zero e direção finita", () => {
    const r = windAtAltitude(
      [
        { height: 1000, speed: 0, dir: 90 },
        { height: 2000, speed: 0, dir: 90 },
      ],
      1500,
    );
    expect(r.speed).toBe(0);
    expect(Number.isFinite(r.dir)).toBe(true);
    expect(r.dir).toBeGreaterThanOrEqual(0);
    expect(r.dir).toBeLessThan(360);
  });
});

describe("vento a partir da previsão", () => {
  const now = Date.parse("2026-11-29T10:20Z");

  it("6000 ft na hora atual: direção e velocidade do vento, e a hora da previsão", () => {
    const r = windFromForecast(forecastWith(), { altitudeFt: 6000, hoursAhead: 0, nowMs: now });
    expect(r.dir).toBe(270);
    expect(r.speed).toBeCloseTo(20, 6);
    expect(r.validAt).toBe("2026-11-29T10:00Z");
  });

  it("+6 h usa a hora de 16:00", () => {
    const r = windFromForecast(forecastWith(), { altitudeFt: 6000, hoursAhead: 6, nowMs: now });
    expect(r.validAt).toBe("2026-11-29T16:00Z");
  });

  // Review Focus 5: a direção sai inteira e no intervalo [0, 360).
  it("direção de 359,7° sai como 0 (inteira, sem 360)", () => {
    const r = windFromForecast(forecastWith({ dir: 359.7 }), { altitudeFt: 6000, hoursAhead: 0, nowMs: now });
    expect(Number.isInteger(r.dir)).toBe(true);
    expect(r.dir).toBe(0);
  });

  it("previsão sem horários devolve null", () => {
    expect(windFromForecast(forecastWith({ times: [] }), { altitudeFt: 6000, hoursAhead: 0, nowMs: now })).toBeNull();
  });

  it("previsão sem um dos níveis devolve null", () => {
    const f = forecastWith();
    delete f.hourly["wind_speed_500hPa"];
    expect(windFromForecast(f, { altitudeFt: 6000, hoursAhead: 0, nowMs: now })).toBeNull();
  });
});

describe("consulta completa do vento em altitude", () => {
  const now = Date.parse("2026-11-29T10:20Z");
  const request = { icao: "SBSP", altitudeFt: 6000, hoursAhead: 0, nowMs: now };

  beforeEach(() => {
    vi.mocked(fetchAirport).mockReset();
    vi.mocked(fetchForecastWinds).mockReset();
  });

  it("aeródromo e previsão de vento: devolve direção, velocidade, hora e origem", async () => {
    vi.mocked(fetchAirport).mockResolvedValueOnce({ lat: -23.6285, lon: -46.6549 });
    vi.mocked(fetchForecastWinds).mockResolvedValueOnce(forecastWith());
    const r = await fetchWindAloft(request);
    expect(r.dir).toBe(270);
    expect(r.speed).toBeCloseTo(20, 6);
    expect(r.validAt).toBe("2026-11-29T10:00Z");
    expect(r.source).toBe(WIND_API_SOURCE);
    expect(fetchForecastWinds).toHaveBeenCalledWith(-23.6285, -46.6549);
  });

  // Review Focus 1: ICAO inválido não chega à rede.
  it("ICAO com espaço é recusado antes de qualquer consulta", async () => {
    await expect(fetchWindAloft({ ...request, icao: "SB SP" })).rejects.toThrow("INVALID_ICAO");
    expect(fetchAirport).not.toHaveBeenCalled();
    expect(fetchForecastWinds).not.toHaveBeenCalled();
  });

  it("ICAO com espaços e minúsculas é normalizado e segue", async () => {
    vi.mocked(fetchAirport).mockResolvedValueOnce({ lat: -23.6285, lon: -46.6549 });
    vi.mocked(fetchForecastWinds).mockResolvedValueOnce(forecastWith());
    await fetchWindAloft({ ...request, icao: " sbsp " });
    expect(fetchAirport).toHaveBeenCalledWith("SBSP");
  });

  // Review Focus 2: aeródromo que a AWC não conhece.
  it("aeródromo não encontrado: erro nomeado e nenhuma previsão pedida", async () => {
    vi.mocked(fetchAirport).mockResolvedValueOnce(null);
    await expect(fetchWindAloft({ ...request, icao: "ZZZZ" })).rejects.toThrow("AIRPORT_NOT_FOUND");
    expect(fetchForecastWinds).not.toHaveBeenCalled();
  });

  // Review Focus 3: falha de rede da Open-Meteo chega ao formulário sem mudança.
  it("erro de rede da previsão é repassado", async () => {
    vi.mocked(fetchAirport).mockResolvedValueOnce({ lat: -23.6285, lon: -46.6549 });
    vi.mocked(fetchForecastWinds).mockRejectedValueOnce(new Error("HTTP 400"));
    await expect(fetchWindAloft(request)).rejects.toThrow("HTTP 400");
  });

  it("previsão sem horários: erro NO_DATA", async () => {
    vi.mocked(fetchAirport).mockResolvedValueOnce({ lat: -23.6285, lon: -46.6549 });
    vi.mocked(fetchForecastWinds).mockResolvedValueOnce(forecastWith({ times: [] }));
    await expect(fetchWindAloft(request)).rejects.toThrow("NO_DATA");
  });
});
