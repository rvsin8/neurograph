/** Hand a text file to the browser's download manager. */
export function download(name: string, text: string, type = 'text/plain'): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  // Some browsers fetch the data only after this function has returned.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
