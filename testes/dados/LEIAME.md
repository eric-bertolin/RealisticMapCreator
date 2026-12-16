# terra.bin

A Terra real, reduzida para os testes do clima. Serve só para conferir as fórmulas; o programa não usa este arquivo.

Comprimido com zlib. São 6 × 128 × 128 pontos, na ordem de `src/nucleo/grade.ts`:

1. Altura em metros, inteiros de 16 bits. Zero ou menos é mar. Reduzida do ETOPO5 (NOAA/NGDC, domínio público).
2. Clima de Köppen-Geiger, um número de 8 bits, na ordem de `CLIMAS`. Zero onde não há dado. Calculado com as médias mensais de temperatura e chuva de Willmott e Matsuura, da Universidade de Delaware, fornecidas pelo NOAA PSL em https://psl.noaa.gov.

## Créditos

- ETOPO5: NOAA National Geophysical Data Center (1988). *Digital relief of the surface of the Earth*. Domínio público.
- Willmott, C. J.; Matsuura, K. *Terrestrial Air Temperature and Precipitation: Monthly and Annual Climatologies*, versão 5.01, Universidade de Delaware. Data provided by the NOAA PSL, Boulder, Colorado, USA, from their website at https://psl.noaa.gov.
