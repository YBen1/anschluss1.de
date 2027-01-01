// Excel interprets leading control characters and operators even in quoted CSV cells.
function quote(input) {
  const text = String(input ?? '').replace(/[\r\n\t]/g, ' ');
  const prefix = /^[\s\uFEFF]*[=+@\-]/u.test(text) ? "'" : '';
  return '"' + prefix + text.replaceAll('"', '""') + '"';
}
export function csvFile(columns, rows) {
  return (
    '\uFEFF' +
    [columns, ...rows]
      .map((row) => row.map((v) => (typeof v === 'number' ? v : quote(v))).join(';'))
      .join('\r\n') +
    '\r\n'
  );
}

export function download(name, file) {
  const link = document.createElement('a');
  link.download = name;
  const url = URL.createObjectURL(new Blob([file], { type: 'text/csv;charset=utf-8' }));
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
