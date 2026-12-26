import { readFileSync } from "node:fs";
import * as XLSX from "@e965/xlsx";
import { describe, expect, it } from "vitest";
import { toCSV } from "../src/utils/csv";
import { flattenRow, prepareFile, safeFileName } from "../src/utils/fileParser";
import { openDuckDB } from "./duckdb";

const load = async (file: File) => {
  const ready = await prepareFile(file);
  const db = await openDuckDB();
  db.addFile(ready.name, await ready.text());
  return {
    rows: db.query(`SELECT * FROM '${ready.name}'`),
    types: Object.fromEntries(
      db.query(`DESCRIBE SELECT * FROM '${ready.name}'`).map((c) => [c.column_name, c.column_type])
    ),
  };
};

describe("nombres de archivo", () => {
  it.each([
    ["Ventas Año 2026.csv", "ventas_ano_2026.csv"],
    ["ventas.XLSX", "ventas_xlsx.csv"],
    ["datos.parquet", "datos.parquet"],
  ])("%s → %s", (original, safe) => expect(safeFileName(original)).toBe(safe));
});

it("Parquet pasa sin modificarse", async () => {
  const bytes = readFileSync("tests/fixtures/ventas.parquet");
  const ready = await prepareFile(new File([bytes], "Ventas.parquet"));
  expect(ready.name).toBe("ventas.parquet");
  expect(Buffer.from(await ready.arrayBuffer()).equals(bytes)).toBe(true);
});

it("rechaza otros formatos", async () => {
  await expect(prepareFile(new File([""], "foto.png"))).rejects.toThrow(/no soportado/);
});

describe("JSON", () => {
  const json = (data: unknown) => new File([JSON.stringify(data)], "datos.json");

  it("separa los objetos anidados en columnas", async () => {
    const { rows } = await load(json([
      { id: 1, cliente: { nombre: "Ana", ciudad: "Xela" } },
      { id: 2, cliente: { nombre: "Luis", ciudad: "Cobán" }, extra: true },
    ]));
    expect(rows).toMatchObject([
      { id: 1, "cliente.nombre": "Ana", "cliente.ciudad": "Xela", extra: null },
      { id: 2, "cliente.nombre": "Luis", "cliente.ciudad": "Cobán", extra: true },
    ]);
  });

  it("conserva las listas como texto JSON", () => {
    expect(flattenRow({ a: [1, 2] })).toEqual({ a: [1, 2] });
    expect(toCSV([{ a: [1, 2] }])).toBe('a\r\n"[1,2]"');
  });

  it("explica cuando el archivo está dañado", async () => {
    await expect(prepareFile(new File(["{mal"], "x.json"))).rejects.toThrow("El archivo JSON no es válido.");
  });
});

it("Excel: los montos con formato y las fechas conservan su tipo", async () => {
  const sheet = XLSX.utils.aoa_to_sheet([["fecha", "monto", "producto"]]);
  sheet.A2 = { t: "n", v: 46053, z: "dd/mm/yyyy" }; // 31 de enero de 2026
  sheet.B2 = { t: "n", v: 1234.5, z: '"Q"#,##0.00' };
  sheet.C2 = { t: "s", v: "Café, molido" };
  sheet["!ref"] = "A1:C2";
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Hoja1");
  const bytes = XLSX.write(book, { type: "array", bookType: "xlsx" });

  const { rows, types } = await load(new File([bytes], "ventas.xlsx"));
  expect(rows).toEqual([{ fecha: "2026-01-31", monto: 1234.5, producto: "Café, molido" }]);
  expect(types).toMatchObject({ fecha: "DATE", monto: "DOUBLE" });
});

describe("exportar CSV", () => {
  it("lo exportado se vuelve a leer igual", async () => {
    const rows = [
      { nota: 'dice "hola"', lugar: "Xela, GT", n: 1 },
      { nota: "dos\nlíneas", lugar: "Cobán", n: 2 },
    ];
    expect((await load(new File([toCSV(rows)], "x.csv"))).rows).toEqual(rows);
  });

  it("usa los títulos visibles y omite las columnas internas", () => {
    expect(toCSV([{ name: "a", value: null, grupos: 1 }], { name: "ciudad", value: "Suma de ventas" }))
      .toBe("ciudad,Suma de ventas\r\na,");
  });
});
