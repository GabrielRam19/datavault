/**
 * Convierte resultados de Arrow a objetos planos que se pueden enviar entre el
 * worker y la interfaz. Arrow entrega los decimales y las sumas como arreglos de
 * enteros de 32 bits, y las listas como objetos que postMessage no puede clonar.
 */

/** Identificadores de tipo de Apache Arrow. */
const T = {
  Dictionary: -1,
  Binary: 4,
  Decimal: 7,
  Date: 8,
  Time: 9,
  Timestamp: 10,
  List: 12,
  Struct: 13,
  FixedSizeBinary: 15,
  FixedSizeList: 16,
  Map: 17,
} as const;

interface ArrowType {
  typeId: number;
  scale?: number;
  unit?: number;
  dictionary?: ArrowType;
  children?: ArrowField[] | null;
}

interface ArrowField {
  name: string;
  type: ArrowType;
}

export interface ArrowTable {
  schema: { fields: ArrowField[] };
  numRows: number;
  getChildAt(index: number): { get(row: number): unknown } | null;
}

export type Row = Record<string, unknown>;

/** Un entero que no cabe en Number sin perder dígitos (p. ej. un ID largo) se deja como texto. */
const fromBigInt = (value: bigint): number | string => {
  const n = Number(value);
  return Number.isSafeInteger(n) ? n : value.toString();
};

const fromDecimal = (words: ArrayLike<number>, scale: number): number | string => {
  let value = 0n;
  for (let i = words.length - 1; i >= 0; i--) value = (value << 32n) | BigInt(words[i] >>> 0);
  value = BigInt.asIntN(words.length * 32, value);
  if (scale === 0) return fromBigInt(value);

  const negative = value < 0n;
  const digits = (negative ? -value : value).toString().padStart(scale + 1, "0");
  const text = `${negative ? "-" : ""}${digits.slice(0, -scale)}.${digits.slice(-scale)}`;
  // Number conserva 15 cifras significativas; con más, el texto es lo exacto.
  return digits.replace(/^0+/, "").length <= 15 ? Number(text) : text;
};

const fromDate = (value: unknown, withTime: boolean): unknown => {
  const date = value instanceof Date ? value : new Date(Number(value));
  if (isNaN(date.getTime())) return String(value);
  const iso = date.toISOString();
  return withTime ? iso.replace("T", " ").replace(/(\.000)?Z$/, "") : iso.split("T")[0];
};

/** Unidades de Arrow: 0 segundos, 1 milisegundos, 2 microsegundos, 3 nanosegundos. */
const fromTime = (value: number | bigint, unit = 2): string => {
  const seconds = Math.floor(Number(value) / 1000 ** unit);
  return [seconds / 3600, (seconds / 60) % 60, seconds % 60]
    .map((part) => String(Math.floor(part)).padStart(2, "0"))
    .join(":");
};

export const toPlain = (value: unknown, type: ArrowType): unknown => {
  if (value === null || value === undefined) return null;

  switch (type.typeId) {
    case T.Dictionary:
      return type.dictionary ? toPlain(value, type.dictionary) : value;
    case T.Decimal:
      return fromDecimal(value as ArrayLike<number>, type.scale ?? 0);
    case T.Date:
      return fromDate(value, false);
    case T.Timestamp:
      return fromDate(value, true);
    case T.Time:
      return fromTime(value as number | bigint, type.unit);
    case T.List:
    case T.FixedSizeList: {
      const itemType = type.children![0].type;
      return Array.from(value as Iterable<unknown>, (item) => toPlain(item, itemType));
    }
    case T.Struct: {
      const struct = value as Record<string, unknown>;
      return Object.fromEntries(type.children!.map((f) => [f.name, toPlain(struct[f.name], f.type)]));
    }
    case T.Map: {
      const [, valueField] = type.children![0].type.children!;
      return Object.fromEntries(
        Array.from(value as Iterable<[unknown, unknown]>, ([k, v]) => [String(k), toPlain(v, valueField.type)])
      );
    }
    case T.Binary:
    case T.FixedSizeBinary:
      return Array.from(value as Uint8Array, (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  if (typeof value === "bigint") return fromBigInt(value);
  // Intervalos y otros tipos poco comunes: mejor un texto que un error al clonar.
  if (typeof value === "object") return String(value);
  return value;
};

export const tableToRows = (table: ArrowTable): Row[] => {
  const columns = table.schema.fields.map((field, i) => ({ field, vector: table.getChildAt(i) }));
  return Array.from({ length: table.numRows }, (_, r) => {
    const row: Row = {};
    for (const { field, vector } of columns) row[field.name] = toPlain(vector?.get(r), field.type);
    return row;
  });
};
