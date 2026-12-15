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
| `src/dados` | Tabelas de radiação usadas pelo clima |
| `src/processos` | Roda os cálculos fora da tela principal |
| `src/estado` | Dados abertos, desfazer e refazer |
| `src/armazenamento` | Formato e arquivo do save. Em `exemplos`, um save da versão 5 para testar a conversão |
| `src/visual` | 3D |
| `src/telas` | Botões, sliders e avisos |
| `src/textos` | Textos da interface, um arquivo por idioma |
| `ferramentas` | Conversão das tabelas originais |
| `testes` | Uso do programa no Chrome, e a Terra reduzida para conferir o clima |

## Saves

O programa salva sozinho no navegador, uma galáxia por save. O botão "Baixar galáxia" gera um arquivo `.galaxia` (um zip com os dados, sem modelos 3D), que pode ser aberto em outro navegador pela tela inicial. Limpar os dados do site apaga as galáxias salvas nele.

## Dados de terceiros

- As tabelas de radiação em `src/dados` foram convertidas do [HEXTOR](https://github.com/BlueMarbleSpace/hextor), de Haqq-Misra e Hayworth, com licença MIT. O aviso está em `src/dados/LICENSE-HEXTOR.txt`.
- A origem de `testes/dados/terra.bin` está em `testes/dados/LEIAME.md`.
