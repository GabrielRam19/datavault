import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import * as duckdb from "@duckdb/duckdb-wasm/dist/duckdb-node-blocking.cjs";
import { tableToRows, type ArrowTable, type Row } from "../src/core/duckdb/arrowRows";

/** El mismo motor que usa la aplicación, pero corriendo en Node. */
export const openDuckDB = async () => {
  const dist = dirname(createRequire(import.meta.url).resolve("@duckdb/duckdb-wasm"));
  const bundle = (kind: string) => ({
    mainModule: join(dist, `duckdb-${kind}.wasm`),
    mainWorker: join(dist, `duckdb-node-${kind}.worker.cjs`),
  });
  const db = await duckdb.createDuckDB(
    { mvp: bundle("mvp"), eh: bundle("eh") },
    new duckdb.VoidLogger(),
    duckdb.NODE_RUNTIME
  );
  await db.instantiate();
  const conn = db.connect();
  return {
    addFile: (name: string, text: string) => db.registerFileText(name, text),
    query: (sql: string): Row[] => tableToRows(conn.query(sql) as unknown as ArrowTable),
  };
};
