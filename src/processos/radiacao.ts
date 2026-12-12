/** Busca as tabelas de radiação, só quando são usadas pela primeira vez. */
import { unzlibSync } from 'fflate';
import { lerTabela, type TabelasDeRadiacao } from '../nucleo/radiacao';
import calor from '../dados/calor.bin?url';
import luz from '../dados/luz-Sol.bin?url';

let pedido: Promise<TabelasDeRadiacao> | undefined;

/** Por enquanto, só a luz do Sol. As das estrelas frias, já convertidas, entram com a escolha da estrela. */
export function buscarTabelas(): Promise<TabelasDeRadiacao> {
  return (pedido ??= Promise.all([calor, luz].map(async (endereco) => {
    const resposta = await fetch(endereco);
    if (!resposta.ok) throw new Error(`${resposta.status} ${endereco}`);
    return unzlibSync(new Uint8Array(await resposta.arrayBuffer()));
  })).then(([c, l]) => ({ calor: lerTabela(c!, 'calor'), luz: lerTabela(l!, 'luz') }))
    .catch((erro: unknown) => { pedido = undefined; throw erro; }));
}
