import { toCSV } from "./csv";

type Row = Record<string, unknown>;

/** Nombre seguro para usarlo como tabla en SQL: «Ventas Año.csv» → «ventas_ano.csv». */
export const safeFileName = (name: string): string =>
  name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9.]/g, "_")
    // Conserva el formato de origen para que ventas.xlsx no reemplace a ventas.csv
    .replace(/\.(xlsx|xls|json)$/, "_$1.csv");

/** Aplana objetos anidados: { cliente: { nombre } } → { "cliente.nombre" }. Las listas quedan como JSON. */
export const flattenRow = (value: unknown, prefix = ""): Row => {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return { [prefix || "valor"]: value };
  }
  const row: Row = {};
  for (const [key, item] of Object.entries(value)) {
    Object.assign(row, flattenRow(item, prefix ? `${prefix}.${key}` : key));
  }
  return row;
};

export const jsonToCSV = (text: string): string => {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("El archivo JSON no es válido.");
  }
  const rows = (Array.isArray(data) ? data : [data]).map((item) => flattenRow(item));
  // No todas las filas traen las mismas columnas: se usan las de todas.
  const headers: Record<string, string> = {};
  for (const row of rows) for (const key of Object.keys(row)) headers[key] = key;
  if (Object.keys(headers).length === 0) throw new Error("El archivo JSON no tiene datos.");
  return toCSV(rows, headers);
};

export const excelToCSV = async (data: ArrayBuffer): Promise<string> => {
  // Se descarga solo cuando hace falta: es una librería pesada.
  const XLSX = await import("@e965/xlsx");
  const workbook = XLSX.read(data, { cellDates: true, UTC: true });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  // rawNumbers: sin esto «Q1,234.50» llegaría como texto y no se podría sumar.
  const csv = XLSX.utils.sheet_to_csv(sheet, { rawNumbers: true, dateNF: "yyyy-mm-dd", blankrows: false });
  if (!csv.trim()) throw new Error("La primera hoja del archivo está vacía.");
  return csv;
};

/**
 * Prepara el archivo para DuckDB. CSV y Parquet pasan tal cual; Excel y JSON se convierten a CSV.
 */
export const prepareFile = async (file: File): Promise<File> => {
  const name = safeFileName(file.name);
  const extension = file.name.toLowerCase().split(".").pop();

  switch (extension) {
    case "csv":
    case "parquet":
      return new File([file], name, { type: file.type });
    case "json":
      return new File([jsonToCSV(await file.text())], name, { type: "text/csv" });
    case "xlsx":
    case "xls":
      return new File([await excelToCSV(await file.arrayBuffer())], name, { type: "text/csv" });
    default:
      throw new Error("Formato no soportado. Usa CSV, Parquet, Excel o JSON.");
  }
};
