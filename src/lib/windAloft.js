// Vento em altitude a partir da previsão da Open-Meteo (modelo GFS). Funções puras: a consulta fica em weather.js.
// A direção é de onde o vento sopra, em graus, como no METAR. A velocidade vem em nós.
import { fetchAirport, fetchForecastWinds, isValidIcao, normalizeIcao } from "./weather";

// Altitudes que o formulário oferece, em pés (as mesmas do FD).
export const ALTITUDES_FT = [3000, 6000, 9000, 12000, 18000, 24000, 30000, 34000, 39000];
// Horas à frente de agora que o formulário oferece.
export const HOURS_AHEAD = [0, 6, 12, 24];
// Níveis de pressão da previsão, do chão para o alto (hPa). Mesma ordem usada no Rust.
export const PRESSURE_LEVELS_HPA = [1000, 975, 950, 925, 900, 850, 800, 700, 600, 500, 400, 300, 250, 200, 150, 100];
// Origem mostrada na seta e no formulário.
export const WIND_API_SOURCE = "API · GFS";

export function feetToMeters(ft) {
  return ft * 0.3048;
}

// Índice da hora mais perto de `nowMs + hoursAhead` horas. `times` vem em GMT ("YYYY-MM-DDTHH:MM"). Sem horários, -1.
export function pickHourIndex(times, nowMs, hoursAhead) {
  const target = nowMs + hoursAhead * 3600e3;
  let best = -1;
  let bestDiff = Infinity;
  times.forEach((time, i) => {
    const diff = Math.abs(Date.parse(`${time}:00Z`) - target);
    if (diff < bestDiff) {
      best = i;
      bestDiff = diff;
    }
  });
  return best;
}

// Componentes (leste, norte) de um vento: velocidade e direção de onde sopra.
const toVector = ({ speed, dir }) => {
  const rad = (dir * Math.PI) / 180;
  return { u: -speed * Math.sin(rad), v: -speed * Math.cos(rad) };
};

// Vento na altura `heightM` (metros), interpolando entre os dois níveis que a cercam. `levels` em ordem crescente de altura.
// Interpola as componentes, não a direção, para que 350° e 10° deem 0° e não 180°. Fora dos níveis, null.
export function windAtAltitude(levels, heightM) {
  if (levels.length < 2) return null;
  if (heightM < levels[0].height || heightM > levels[levels.length - 1].height) return null;
  let i = 1;
  while (i < levels.length - 1 && levels[i].height < heightM) i += 1;
  const a = levels[i - 1];
  const b = levels[i];
  const t = b.height === a.height ? 0 : (heightM - a.height) / (b.height - a.height);
  const va = toVector(a);
  const vb = toVector(b);
  const u = va.u + (vb.u - va.u) * t;
  const v = va.v + (vb.v - va.v) * t;
  const dir = ((((Math.atan2(-u, -v) * 180) / Math.PI) % 360) + 360) % 360;
  return { dir, speed: Math.hypot(u, v) };
}

// Vento na altitude e na hora pedidas, a partir da resposta da Open-Meteo. Direção inteira, em [0, 360).
// `validAt` é a hora da previsão, em GMT ("YYYY-MM-DDTHH:MMZ"). Sem horários, ou com algum nível faltando, null.
export function windFromForecast(forecast, { altitudeFt, hoursAhead, nowMs }) {
  const hourly = forecast?.hourly;
  if (!hourly || !Array.isArray(hourly.time)) return null;
  const index = pickHourIndex(hourly.time, nowMs, hoursAhead);
  if (index < 0) return null;
  const levels = [];
  for (const p of PRESSURE_LEVELS_HPA) {
    const height = hourly[`geopotential_height_${p}hPa`]?.[index];
    const speed = hourly[`wind_speed_${p}hPa`]?.[index];
    const dir = hourly[`wind_direction_${p}hPa`]?.[index];
    if (![height, speed, dir].every(Number.isFinite)) return null;
    levels.push({ height, speed, dir });
  }
  levels.sort((a, b) => a.height - b.height);
  const wind = windAtAltitude(levels, feetToMeters(altitudeFt));
  if (!wind) return null;
  return { dir: Math.round(wind.dir) % 360, speed: wind.speed, validAt: `${hourly.time[index]}Z` };
}

// Vento em altitude de um aeródromo, na altitude e na hora pedidas. Rejeita com um Error cuja mensagem é um código:
// INVALID_ICAO (código mal formado; nada é consultado), AIRPORT_NOT_FOUND (a AWC não conhece o código) ou
// NO_DATA (a previsão não tem o horário ou o nível). Erros de rede passam sem mudança.
export async function fetchWindAloft({ icao, altitudeFt, hoursAhead, nowMs = Date.now() }) {
  const code = normalizeIcao(icao);
  if (!isValidIcao(code)) throw new Error("INVALID_ICAO");
  const airport = await fetchAirport(code);
  if (!airport) throw new Error("AIRPORT_NOT_FOUND");
  const forecast = await fetchForecastWinds(airport.lat, airport.lon);
  const wind = windFromForecast(forecast, { altitudeFt, hoursAhead, nowMs });
  if (!wind) throw new Error("NO_DATA");
  return { dir: wind.dir, speed: wind.speed, validAt: wind.validAt, source: WIND_API_SOURCE };
}
