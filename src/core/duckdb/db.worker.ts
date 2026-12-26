import * as duckdb from "@duckdb/duckdb-wasm";
import { quoteLiteral } from "../query/aggregate";
import { tableToRows } from "./arrowRows";

const selfWorker = self as unknown as Worker;

let db: duckdb.AsyncDuckDB | null = null;
let conn: duckdb.AsyncDuckDBConnection | null = null;

/**
 * Inicializa DuckDB en el worker.
 */
const init = async () => {
  const JSDELIVR_BUNDLES = duckdb.getJsDelivrBundles();
  const bundle = await duckdb.selectBundle(JSDELIVR_BUNDLES);
  const logger = new duckdb.ConsoleLogger(duckdb.LogLevel.WARNING);

  if (!bundle.mainWorker) {
    throw new Error("No se pudo cargar el bundle principal de DuckDB.");
  }

  const worker = await duckdb.createWorker(bundle.mainWorker);
  db = new duckdb.AsyncDuckDB(logger, worker);
  await db.instantiate(bundle.mainModule, bundle.pthreadWorker);
  conn = await db.connect();
};

/**
 * Registra el archivo y devuelve sus columnas. Si ya había uno con el mismo nombre, lo reemplaza.
 */
const insertFile = async (file: File) => {
  await db!.registerFileHandle(
    file.name,
    file,
    duckdb.DuckDBDataProtocol.BROWSER_FILEREADER,
    true
  );
  const result = await conn!.query(`DESCRIBE SELECT * FROM ${quoteLiteral(file.name)}`);
  return tableToRows(result);
};

/**
 * Manejador de mensajes del worker.
 */
self.onmessage = async (e: MessageEvent) => {
  const { type, payload, id } = e.data;

  try {
    if (type === "INIT") {
      await init();
      selfWorker.postMessage({ type: "INIT_DONE", id });
      return;
    }

    if (!db || !conn) throw new Error("El motor de datos todavía no está listo.");

    switch (type) {
      case "QUERY":
        selfWorker.postMessage({ type: "QUERY_DONE", payload: tableToRows(await conn.query(payload)), id });
        break;
      case "INSERT_FILE":
        selfWorker.postMessage({ type: "INSERT_FILE_DONE", payload: await insertFile(payload), id });
        break;
    }
  } catch (err) {
    console.error("DuckDB Error:", err);
    selfWorker.postMessage({ type: "ERROR", payload: err instanceof Error ? err.message : String(err), id });
  }
};
