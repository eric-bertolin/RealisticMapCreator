/** O mesmo programa roda no navegador e na janela do Tauri; só alguns avisos mudam. */
export const noPC = '__TAURI_INTERNALS__' in globalThis;
