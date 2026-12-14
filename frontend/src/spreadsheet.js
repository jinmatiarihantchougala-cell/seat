import Papa from 'papaparse';

export async function readSpreadsheet(file) {
  if (file.name.toLowerCase().endsWith('.csv')) {
    const result = await new Promise((resolve, reject) => {
      Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        complete: resolve,
        error: reject,
      });
    });
    if (result.errors.length) throw new Error(result.errors[0].message);
    return result.data;
  }

  const XLSX = await import('@e965/xlsx');
  const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const firstSheet = workbook.SheetNames[0];
  if (!firstSheet) throw new Error('The spreadsheet does not contain a worksheet.');
  return XLSX.utils.sheet_to_json(workbook.Sheets[firstSheet], { defval: '' });
}

export async function downloadSpreadsheet(rows, filename, worksheetName) {
  let blob;
  if (filename.toLowerCase().endsWith('.csv')) {
    blob = new Blob([Papa.unparse(rows)], { type: 'text/csv;charset=utf-8' });
  } else {
    const XLSX = await import('@e965/xlsx');
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(rows), worksheetName.slice(0, 31));
    const buffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
    blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
