"""
Converte as tabelas de radiação do HEXTOR (HDF5) para os arquivos de src/dados.

Uso: python converterRadiacao.py PASTA_DOS_H5 src/dados     (precisa de h5py e numpy)
Origem: https://github.com/BlueMarbleSpace/hextor (licença MIT, cópia em src/dados).

Cada arquivo .bin é comprimido com zlib e contém: tamanho do cabeçalho (uint32),
cabeçalho JSON com os eixos, e os números em little-endian.
"""
import json, sys, zlib
import h5py
import numpy as np

T_MAX = 370  # acima disso o modelo não é usado


def gravar(caminho, cabecalho, numeros):
    texto = json.dumps(cabecalho, separators=(",", ":")).encode()
    texto += b" " * (-len(texto) % 4)
    bruto = len(texto).to_bytes(4, "little") + texto + numeros.tobytes()
    dados = zlib.compress(bruto, 9)
    open(caminho, "wb").write(dados)
    print(caminho, len(dados) // 1024, "KB", numeros.shape)


def eixo(valores):
    return [float(f"{v:.6g}") for v in valores]


def quantizar(albedo):
    return np.round(np.clip(albedo, 0, 1) * 65535).astype("<u2")


def estrela_fria(origem, destino, nome):
    with h5py.File(f"{origem}/radiation_N2_CO2_{nome}_p.h5") as h:
        t = h["temperature"][()]
        usar = t <= T_MAX
        eixos = {"pressao": eixo(h["pressure"][()]), "co2": eixo(h["fco2"][()]), "temperatura": eixo(t[usar])}
        luz = {**eixos, "zenite": eixo(h["zenith"][()]), "superficie": eixo(h["surfalb"][()])}
        gravar(f"{destino}/luz-{nome}.bin", luz, quantizar(h["palb"][()][:, :, usar]))
        if nome == "3000K":  # cobre mais pressões e não depende da estrela
            gravar(f"{destino}/calor.bin", eixos, (h["olr"][()][:, :, usar] / 1000).astype("<f4"))


def sol(origem, destino):
    """Só existe para 1 bar de N2. Os vazios (-1), em ar frio e rico em CO2, usam a temperatura válida mais próxima."""
    with h5py.File(f"{origem}/radiation_N2_CO2_Sun.h5") as h:
        p = h["palb"][()]
    t, z, s = (np.unique(p[:, c]) for c in (2, 3, 4))
    co2 = np.unique(p[:, 1])
    alvo = np.geomspace(co2[0], co2[-1], 24)
    escolhidos = sorted({int(np.abs(np.log(co2 / a)).argmin()) for a in alvo})
    tabela = np.full((1, len(escolhidos), len(t), len(z), len(s)), -1.0)
    posicao = {co2[c]: i for i, c in enumerate(escolhidos)}
    for _, c, tt, zz, ss, a in p:
        if c in posicao:
            tabela[0, posicao[c], np.searchsorted(t, tt), np.searchsorted(z, zz), np.searchsorted(s, ss)] = a
    vazios = int((tabela < 0).sum())
    for i in range(len(t) - 2, -1, -1):
        tabela[:, :, i] = np.where(tabela[:, :, i] < 0, tabela[:, :, i + 1], tabela[:, :, i])
    assert (tabela >= 0).all()
    print("vazios preenchidos:", vazios, "de", tabela.size)
    cabecalho = {"pressao": [1.0], "co2": eixo(co2[escolhidos]), "temperatura": eixo(t), "zenite": eixo(z), "superficie": eixo(s)}
    gravar(f"{destino}/luz-Sol.bin", cabecalho, quantizar(tabela))


if __name__ == "__main__":
    origem, destino = sys.argv[1:3]
    for nome in ("2600K", "3000K"):
        estrela_fria(origem, destino, nome)
    sol(origem, destino)
