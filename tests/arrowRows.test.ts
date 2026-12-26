import { beforeAll, expect, it } from "vitest";
import { openDuckDB } from "./duckdb";

let db: Awaited<ReturnType<typeof openDuckDB>>;
beforeAll(async () => {
  db = await openDuckDB();
});

const value = (expression: string) => db.query(`SELECT ${expression} AS v`)[0].v;

it.each([
  ["SUM de enteros", "(SELECT SUM(i) FROM range(10) t(i))", 45],
  ["SUM negativa", "(SELECT SUM(-i) FROM range(10) t(i))", -45],
  ["decimal", "CAST(1.5 AS DECIMAL(10,2))", 1.5],
  ["decimal negativo menor que 1", "CAST(-0.05 AS DECIMAL(10,2))", -0.05],
  ["SUM de decimales", "(SELECT SUM(CAST(i AS DECIMAL(10,2)) / 4) FROM range(3) t(i))", 0.75],
  ["entero largo sin perder dígitos", "9007199254740993::BIGINT", "9007199254740993"],
  ["decimal largo sin perder dígitos", "CAST('12345678901234567.89' AS DECIMAL(20,2))", "12345678901234567.89"],
  ["fecha", "DATE '2026-01-31'", "2026-01-31"],
  ["fecha y hora", "TIMESTAMP '2026-01-01 10:30:00'", "2026-01-01 10:30:00"],
  ["hora", "TIME '10:05:09'", "10:05:09"],
  ["nulo", "NULL::INTEGER", null],
  ["lista", "[1, 2, 3]", [1, 2, 3]],
  ["objeto con decimal", "{'a': CAST(1.25 AS DECIMAL(4,2)), 'b': [DATE '2026-01-01']}", { a: 1.25, b: ["2026-01-01"] }],
  ["mapa", "MAP {'x': 1}", { x: 1 }],
  ["enum", "'a'::ENUM('a', 'b')", "a"],
])("convierte %s", (_, expression, expected) => {
  expect(value(expression)).toEqual(expected);
});

it("el resultado siempre se puede enviar desde el worker", () => {
  const rows = db.query("SELECT [1] AS a, {'b': 1} AS b, INTERVAL 1 DAY AS c, 'x'::BLOB AS d, uuid() AS e");
  expect(() => structuredClone(rows)).not.toThrow();
});
