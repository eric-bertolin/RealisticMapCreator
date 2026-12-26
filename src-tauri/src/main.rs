// Sem esta linha, o Windows abriria um terminal junto com o programa.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

/// A janela só mostra o programa: os cálculos e o save continuam no TypeScript.
fn main() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("a janela do programa não abriu");
}
