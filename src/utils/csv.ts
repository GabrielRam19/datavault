const toText = (value: unknown): string => {
  if (value === null || value === undefined) return "";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
};

const escapeCell = (value: unknown): string => {
  const text = toText(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** CSV según RFC 4180: las comillas internas se duplican. */
export const toCSV = (rows: Record<string, unknown>[], headers?: Record<string, string>): string => {
  if (rows.length === 0) return "";
  const keys = headers ? Object.keys(headers) : Object.keys(rows[0]);
  return [
    keys.map((key) => escapeCell(headers?.[key] ?? key)).join(","),
    ...rows.map((row) => keys.map((key) => escapeCell(row[key])).join(",")),
  ].join("\r\n");
};

export const downloadCSV = (csv: string, fileName: string) => {
  // El BOM hace que Excel reconozca las tildes.
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
