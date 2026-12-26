import { beforeAll, describe, expect, it } from "vitest";
import {
  buildAggregateQuery, isNumeric, truncationNotice,
  type AggregateRequest, type Column,
} from "../src/core/query/aggregate";
import { openDuckDB } from "./duckdb";

let db: Awaited<ReturnType<typeof openDuckDB>>;

const fecha: Column = { name: "fecha", type: "DATE" };
const cliente: Column = { name: "cliente", type: "VARCHAR" };
const base: AggregateRequest = {
  fileName: "ventas.csv", dimension: cliente, metric: "monto", agg: "SUM", chartType: "bar",
};
const run = (request: Partial<AggregateRequest>) => db.query(buildAggregateQuery({ ...base, ...request })) as any[];

beforeAll(async () => {
  db = await openDuckDB();
  // 40 días y 40 clientes; el monto sube y baja para que el orden por valor no coincida con el de fecha.
  const rows = Array.from({ length: 40 }, (_, d) => {
    const day = new Date(Date.UTC(2026, 0, 1 + d)).toISOString().slice(0, 10);
    return `${day},C${String(d).padStart(2, "0")},${100 + ((d * 37) % 50)}`;
  });
  db.addFile("ventas.csv", ["fecha,cliente,monto", ...rows].join("\n"));
  db.addFile("texto.csv", "ciudad,pais\nXela,GT\nCobán,GT\nXela,GT\n,GT");
  db.addFile("it's.csv", 'a "b",n\nx,1\ny,2');
});

describe("orden", () => {
  it.each(["line", "area"] as const)("%s: sigue el orden de la fecha y muestra todos los días", (chartType) => {
    const names = run({ dimension: fecha, chartType }).map((r) => r.name);
    expect(names).toHaveLength(40);
    expect(names).toEqual([...names].sort());
  });

  it("barras por fecha también van en orden", () => {
    const names = run({ dimension: fecha }).map((r) => r.name);
    expect(names).toEqual([...names].sort());
  });

  it("barras por categoría van de mayor a menor", () => {
    const values = run({}).map((r) => r.value);
    expect(values).toEqual([...values].sort((a, b) => b - a));
  });
});

describe("grupos que no caben", () => {
  it("las barras avisan que faltan grupos", () => {
    const rows = run({});
    expect(rows).toHaveLength(20);
    expect(truncationNotice(base, rows[0].grupos)).toBe("Se muestran los 20 valores más altos de 40.");
  });

  it("no avisa cuando están todos", () => {
    expect(truncationNotice(base, 20)).toBeNull();
  });

  it("el pastel suma el total real juntando el resto en Otros", () => {
    const rows = run({ chartType: "pie" });
    const [{ total }] = db.query("SELECT SUM(monto) AS total FROM 'ventas.csv'") as any[];
    expect(rows).toHaveLength(9);
    expect(rows.at(-1).name).toBe("Otros (32)");
    expect(rows.reduce((sum, r) => sum + r.value, 0)).toBe(total);
  });

  it("el pastel rechaza operaciones que no se pueden repartir", () => {
    expect(() => buildAggregateQuery({ ...base, chartType: "pie", agg: "AVG" })).toThrow(/pastel/);
  });
});

describe("operaciones", () => {
  const ciudad = { fileName: "texto.csv", dimension: { name: "ciudad", type: "VARCHAR" }, metric: undefined };

  it("cuenta filas en un archivo solo de texto, incluidas las vacías", () => {
    const rows = run({ ...ciudad, agg: "COUNT" }).map((r) => [r.name, r.value]);
    expect(Object.fromEntries(rows)).toEqual({ Xela: 2, Cobán: 1, "(vacío)": 1 });
  });

  it("cuenta valores únicos de una columna de texto", () => {
    const rows = run({ ...ciudad, dimension: { name: "pais", type: "VARCHAR" }, metric: "ciudad", agg: "COUNT_DISTINCT" });
    expect(rows.map((r) => r.value)).toEqual([2]);
  });

  it("deja vacío lo que no se puede calcular, en vez de mostrar 0", () => {
    // La desviación estándar de una sola fila no existe.
    expect(run({ agg: "STDDEV" })[0].value).toBeNull();
  });

  it("admite comillas en el nombre del archivo y de las columnas", () => {
    const rows = run({ fileName: "it's.csv", dimension: { name: 'a "b"', type: "VARCHAR" }, metric: "n" });
    expect(rows.map((r) => r.name)).toEqual(["y", "x"]);
  });
});

it("reconoce los tipos numéricos, no las listas ni los textos", () => {
  for (const type of ["BIGINT", "FLOAT", "SMALLINT", "UINTEGER", "DECIMAL(10,2)"]) expect(isNumeric(type)).toBe(true);
  for (const type of ["VARCHAR", "INTEGER[]", "DATE", "STRUCT(a INTEGER)"]) expect(isNumeric(type)).toBe(false);
});
