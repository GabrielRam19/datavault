export type ChartType = "bar" | "line" | "area" | "pie";

export type Aggregation =
  | "SUM"
  | "AVG"
  | "COUNT"
  | "COUNT_DISTINCT"
  | "MIN"
  | "MAX"
  | "MEDIAN"
  | "STDDEV"
  | "VARIANCE";

export interface Column {
  name: string;
  type: string;
}

export const AGGREGATIONS: Record<Aggregation, string> = {
  SUM: "Suma",
  AVG: "Promedio",
  COUNT: "Conteo de filas",
  COUNT_DISTINCT: "Valores únicos",
  MIN: "Mínimo",
  MAX: "Máximo",
  MEDIAN: "Mediana",
  STDDEV: "Desviación estándar",
  VARIANCE: "Varianza",
};

/** Grupos que caben en cada gráfica antes de recortar (y avisar). */
export const LIMITS: Record<ChartType, number> = {
  bar: 20,
  line: 2000,
  area: 2000,
  pie: 8,
};

export const quoteIdent = (name: string) => `"${name.replace(/"/g, '""')}"`;
export const quoteLiteral = (text: string) => `'${text.replace(/'/g, "''")}'`;

/** Tipos numéricos de DuckDB. El ancla final descarta listas como INTEGER[]. */
export const isNumeric = (type: string) =>
  /^(U?(TINYINT|SMALLINT|INTEGER|BIGINT|HUGEINT)|FLOAT|REAL|DOUBLE|DECIMAL(\(.*\))?)$/i.test(type);

export const isTemporal = (type: string) => /^(DATE|TIME|TIMESTAMP)/i.test(type);

/** Solo estas operaciones se pueden sumar entre grupos, y por tanto repartir en un pastel. */
export const isAdditive = (agg: Aggregation) => agg === "SUM" || agg === "COUNT";

/** COUNT cuenta filas: no necesita columna de valor. */
export const needsMetric = (agg: Aggregation) => agg !== "COUNT";

export interface AggregateRequest {
  fileName: string;
  dimension: Column;
  metric?: string;
  agg: Aggregation;
  chartType: ChartType;
}

const aggregateExpression = (agg: Aggregation, metric?: string) => {
  if (agg === "COUNT") return "COUNT(*)";
  if (!metric) throw new Error("Selecciona una columna de valor.");
  if (agg === "COUNT_DISTINCT") return `COUNT(DISTINCT ${quoteIdent(metric)})`;
  return `${agg}(${quoteIdent(metric)})`;
};

/** Las líneas, las áreas y cualquier eje de fechas van en orden de X; el resto, de mayor a menor. */
export const isOrderedByDimension = ({ chartType, dimension }: AggregateRequest) =>
  chartType === "line" || chartType === "area" || isTemporal(dimension.type);

/**
 * Genera la consulta del constructor visual. Devuelve `name`, `value` y `grupos`
 * (cuántos grupos hay en total, para poder avisar cuando no se muestran todos).
 */
export const buildAggregateQuery = (request: AggregateRequest): string => {
  const { fileName, dimension, metric, agg, chartType } = request;
  if (chartType === "pie" && !isAdditive(agg)) {
    throw new Error("La gráfica de pastel solo admite sumas y conteos.");
  }

  // En el pastel importa el tamaño, aunque la dimensión sea una fecha.
  const order =
    chartType !== "pie" && isOrderedByDimension(request) ? "clave ASC NULLS LAST" : "valor DESC NULLS LAST, clave";
  const limit = LIMITS[chartType];

  const ranked = `
WITH agrupado AS (
  SELECT ${quoteIdent(dimension.name)} AS clave,
         CAST(${aggregateExpression(agg, metric)} AS DOUBLE) AS valor
  FROM ${quoteLiteral(fileName)}
  GROUP BY 1
), ordenado AS (
  SELECT COALESCE(CAST(clave AS VARCHAR), '(vacío)') AS nombre,
         valor,
         ROW_NUMBER() OVER (ORDER BY ${order}) AS pos,
         COUNT(*) OVER () AS grupos
  FROM agrupado
)`;

  if (chartType !== "pie") {
    return `${ranked}
SELECT nombre AS name, valor AS value, grupos
FROM ordenado
WHERE pos <= ${limit}
ORDER BY pos`;
  }

  // El pastel junta lo que no cabe para que los porcentajes sean sobre el total real.
  return `${ranked}, partes AS (
  SELECT CASE WHEN pos <= ${limit} THEN nombre ELSE 'Otros (' || (grupos - ${limit}) || ')' END AS nombre,
         valor, grupos, LEAST(pos, ${limit + 1}) AS pos
  FROM ordenado
)
SELECT ANY_VALUE(nombre) AS name, SUM(valor) AS value, ANY_VALUE(grupos) AS grupos
FROM partes
GROUP BY pos
ORDER BY pos`;
};

/** Nombre legible de la serie, p. ej. «Suma de ventas». */
export const metricLabel = (agg: Aggregation, metric?: string) =>
  needsMetric(agg) ? `${AGGREGATIONS[agg]} de ${metric}` : AGGREGATIONS[agg];

/** Aviso cuando la gráfica no muestra todos los grupos; null si están todos. */
export const truncationNotice = (request: AggregateRequest, groups: number): string | null => {
  const { chartType, dimension } = request;
  const limit = LIMITS[chartType];
  if (groups <= limit) return null;
  const total = groups.toLocaleString("es-GT");
  if (chartType === "pie") {
    return `Se muestran los ${limit} grupos más grandes de ${total}; el resto está sumado en «Otros».`;
  }
  return isOrderedByDimension(request)
    ? `Se muestran los primeros ${limit.toLocaleString("es-GT")} valores de «${dimension.name}» de un total de ${total}.`
    : `Se muestran los ${limit} valores más altos de ${total}.`;
};
