# Realistic Map Creator

[English](README.md) · **Português**

Crie uma galáxia, um sistema e um planeta inteiro, com relevo, rios, clima, biomas e recursos calculados a partir de dados físicos. O resultado pode ser exportado para outros projetos.

![Planeta depois de 500 milhões de anos de placas tectônicas](docs/imagens/planeta.jpg)

## O que o programa faz

- **Galáxias** espirais, elípticas, lenticulares e irregulares, com as regiões mais e menos favoráveis à vida.
- **Sistemas** com até três estrelas (também anãs brancas, estrelas de nêutrons e buracos negros), planetas rochosos, gasosos e anões, satélites, anéis, cinturões e cometas. As órbitas seguem as leis de Kepler, e órbitas instáveis podem terminar em colisão.
- **Planetas rochosos** em etapas: placas tectônicas desenhadas ou sorteadas, continentes pintados à mão, relevo e rios gerados pelas placas, e clima com estações (temperatura, chuva, ventos, correntes, climas de Köppen-Geiger e biomas).
- **Recursos** no globo: 27 minerais, 15 rochas, 14 gemas, solo, fertilidade e produtividade, ligados à história das placas e ao clima.
- **Linha do tempo:** bilhões de anos em que as placas movem os continentes e a estrela envelhece, com volta a qualquer momento já calculado.
- **God Mode** para tirar os limites físicos e editar montanhas, rios e biomas.
- **Exportação** em zip com mapas (na grade do programa e em latitude e longitude), dados mensais, histórico e imagens.

Os números e as fórmulas vêm de artigos e bases de dados; as escolhas de projeto estão marcadas no código (`src/nucleo/constantes.ts`).

| | |
|---|---|
| ![Tela inicial](docs/imagens/inicio.jpg) | ![Climas de Köppen-Geiger no mapa plano](docs/imagens/climas.jpg) |
| ![Chance de cobre no globo](docs/imagens/recursos.jpg) | ![Gigante gasoso com anéis](docs/imagens/gigante.jpg) |

## Como usar

O [guia de uso](COMO-USAR.md) explica cada tela, passo a passo (em português).

## Como executar

Precisa do [Node.js](https://nodejs.org) 22.12 ou mais novo e de um navegador com WebGL 2 (Chrome ou Edge).

```
npm install
npm run dev
```

Depois, abra http://localhost:5173.

## Programa de PC (Windows)

O mesmo programa também roda numa janela própria, com o [Tauri](https://tauri.app). Além do Node.js, precisa do [Rust](https://rustup.rs) e do Visual Studio com "Desenvolvimento para desktop com C++".

```
npm run pc:montar
```

O instalador e um zip portátil saem em `lancamento`. Os saves do app são separados dos do navegador: para levar uma galáxia, use **Baixar galáxia** num e **Abrir arquivo** no outro.

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | Abre o programa para uso e desenvolvimento |
| `npm test` | Testa os cálculos |
| `npm run test:tela` | Abre o Chrome, usa o programa e mede o desempenho |
| `npm run verificar` | Procura erros de tipo no código |
| `npm run build` | Monta a versão final na pasta `dist` |
| `npm run pc` | Abre a janela do programa de PC, para desenvolvimento |
| `npm run pc:montar` | Monta o instalador e o zip portátil do programa de PC |

## Organização

| Pasta | Conteúdo |
|---|---|
| `src/nucleo` | Fórmulas e simulações, sem depender da tela |
| `src/dados` | Tabelas de radiação usadas pelo clima |
| `src/processos` | Roda os cálculos fora da tela principal |
| `src/estado` | Dados abertos, desfazer e refazer |
| `src/armazenamento` | Formato e arquivo do save. Em `exemplos`, saves das versões 5 e 6 para testar a conversão |
| `src/visual` | 3D (Three.js) |
| `src/telas` | Botões, sliders e avisos (Svelte) |
| `src/textos` | Textos da interface, um arquivo por idioma |
| `src-tauri` | Janela do programa de PC (Tauri) |
| `ferramentas` | Conversão das tabelas originais, montagem do programa de PC e avisos de licença do Rust |
| `testes` | Uso do programa no Chrome, e a Terra reduzida para conferir o clima |

## Saves

O programa salva sozinho no navegador, uma galáxia por save. O botão "Baixar galáxia" gera um arquivo `.galaxia` (um zip com os dados, sem modelos 3D), que pode ser aberto em outro navegador pela tela inicial. Limpar os dados do site apaga as galáxias salvas nele.

## Licença e dados de terceiros

- Código sob a [licença MIT](LICENSE).
- As tabelas de radiação em `src/dados` foram convertidas do [HEXTOR](https://github.com/BlueMarbleSpace/hextor), de Haqq-Misra e Hayworth, com licença MIT. O aviso está em `src/dados/LICENSE-HEXTOR.txt`.
- As bibliotecas e os dados que vão no programa montado (Three.js, fflate, idb e as tabelas do HEXTOR) mantêm as próprias licenças, listadas em [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt). O `npm run build` copia esse arquivo e o `LICENSE` para `dist/`. O instalador do programa de PC leva também `src-tauri/THIRD-PARTY-NOTICES-RUST.txt`, feito por `node ferramentas/avisos-do-rust.mjs`.
- O arquivo de teste `testes/dados/terra.bin` (o programa não o usa) foi reduzido do ETOPO5 (NOAA/NGDC, domínio público) e das médias mensais de temperatura e chuva da Universidade de Delaware, de C. J. Willmott e K. Matsuura: "data provided by the NOAA PSL, Boulder, Colorado, USA, from their website at https://psl.noaa.gov". Detalhes em `testes/dados/LEIAME.md`.
