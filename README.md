# Realistic Map Creator

Simulador para criar planetas com relevo, climas e biomas, dentro de sistemas e galáxias. Em construção.

## Como executar

Precisa do [Node.js](https://nodejs.org) 22.12 ou mais novo.

```
npm install
npm run dev
```

Depois, abra http://localhost:5173 no Chrome ou no Edge.

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | Abre o programa para uso e desenvolvimento |
| `npm test` | Testa os cálculos |
| `npm run test:tela` | Abre o Chrome, usa o programa e mede o desempenho |
| `npm run verificar` | Procura erros de tipo no código |
| `npm run build` | Monta a versão final na pasta `dist` |

## Organização

| Pasta | Conteúdo |
|---|---|
| `src/nucleo` | Fórmulas e simulações, sem depender da tela |
| `src/processos` | Roda os cálculos fora da tela principal |
| `src/estado` | Dados abertos, desfazer e refazer |
| `src/armazenamento` | Formato e arquivo do save |
| `src/visual` | 3D |
| `src/telas` | Botões, sliders e avisos |
| `src/textos` | Textos da interface, um arquivo por idioma |
