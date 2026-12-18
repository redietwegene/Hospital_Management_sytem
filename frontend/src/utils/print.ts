// Opens a document in a new window and prints it. The print is started from here, not by a script
// inside the document: the production security policy (CSP) blocks inline scripts, and the new
// window inherits it. False when the browser blocked the pop-up.
export const printDocument = (html: string, width: number) => {
  const win = window.open("", "_blank", `width=${width},height=720`);
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  // Let the browser lay the page out (fonts, tables) before the print dialog opens.
  win.setTimeout(() => {
    win.focus();
    win.print();
  }, 250);
  return true;
};
