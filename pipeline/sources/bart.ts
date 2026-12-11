/**
 * BART: the official station list (public API key published by BART) and monthly ridership,
 * read from the latest "Ridership_YYYYMM.xlsx" linked on bart.gov's ridership reports page.
 */
import ExcelJS from "exceljs";
import { fetchBuffer, fetchJson, fetchText } from "../http";
import type { Candidate } from "../types";

const STATIONS_URL = "https://api.bart.gov/api/stn.aspx?cmd=stns&key=MW9S-E7SL-26DU-VV8V&json=y";
const REPORTS_URL = "https://www.bart.gov/about/reports/ridership";

/**
 * The ridership workbook uses 2-letter codes; the station API uses 4-letter ones.
 * BART publishes no mapping, so this table is maintained by hand (50 stations, Dec 2026).
 */
export const RIDERSHIP_CODE_TO_ABBR: Record<string, string> = {
  RM: "RICH", EN: "DELN", EP: "PLZA", NB: "NBRK", BK: "DBRK", AS: "ASHB", MA: "MCAR", "19": "19TH", "12": "12TH",
  LM: "LAKE", FV: "FTVL", CL: "COLS", SL: "SANL", BF: "BAYF", HY: "HAYW", SH: "SHAY", UC: "UCTY", FM: "FRMT",
  CN: "CONC", PH: "PHIL", WC: "WCRK", LF: "LAFY", OR: "ORIN", RR: "ROCK", OW: "WOAK", EM: "EMBR", MT: "MONT",
  PL: "POWL", CC: "CIVC", "16": "16TH", "24": "24TH", GP: "GLEN", BP: "BALB", DC: "DALY", CM: "COLM", CV: "CAST",
  ED: "DUBL", NC: "NCON", WP: "PITT", SS: "SSAN", SB: "SBRN", SO: "SFIA", MB: "MLBR", WD: "WDUB", OA: "OAKL",
  WS: "WARM", PC: "PCTR", AN: "ANTC", ML: "MLPT", BE: "BERY",
};

interface StationsResponse {
  root: { stations: { station: { name: string; abbr: string; city: string }[] } };
}

export async function bartStations(): Promise<Candidate[]> {
  const json = await fetchJson<StationsResponse>(STATIONS_URL, { ttlDays: 30 });
  return json.root.stations.station.map((s) => ({
    name: s.name,
    // "12th St./Oakland City Center" is also said as "12th Street" or "Oakland City Center".
    aliases: s.name.includes("/") ? s.name.split("/").map((p) => p.trim()) : [],
    ids: { bart: s.abbr },
    attrs: { city: s.city },
    sourceUrl: "https://www.bart.gov/stations",
  }));
}

/** Pure: total exits per 4-letter station abbr from the "Total Trips" sheet's Grand Total row. */
export function parseRidership(rows: (string | number | null)[][]): Record<string, number> {
  const header = rows.find((r) => r.includes("Exit Station Two-Letter Code"));
  const total = rows.find((r) => r.includes("Grand Total"));
  if (!header || !total) throw new Error("Ridership workbook layout changed: no code header or Grand Total row");
  const codeStart = header.indexOf("Exit Station Two-Letter Code") + 1;
  const out: Record<string, number> = {};
  for (let i = codeStart; i < header.length; i++) {
    const abbr = RIDERSHIP_CODE_TO_ABBR[String(header[i])];
    const n = Number(total[i]);
    if (abbr && Number.isFinite(n)) out[abbr] = n;
  }
  return out;
}

/** Monthly exits per station from the newest workbook linked on bart.gov. */
export async function bartRidership(): Promise<{ month: string; exits: Record<string, number> }> {
  const page = await fetchText(REPORTS_URL, { ttlDays: 7 });
  const link = page.match(/https:\/\/www\.bart\.gov\/sites\/default\/files\/[^"]*Ridership_(\d{6})\.xlsx/);
  if (!link) throw new Error("No ridership workbook link found on bart.gov");
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await fetchBuffer(link[0], { ttlDays: 60 })) as unknown as Parameters<typeof wb.xlsx.load>[0]);
  const ws = wb.getWorksheet("Total Trips");
  if (!ws) throw new Error("Ridership workbook has no 'Total Trips' sheet");
  const rows: (string | number | null)[][] = [];
  ws.eachRow((row) => rows.push((row.values as (string | number | null)[]).map((v) => (v == null ? null : (v as string | number)))));
  return { month: link[1], exits: parseRidership(rows) };
}
