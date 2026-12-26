# Como usar o Realistic Map Creator

O Realistic Map Creator cria um mundo de cima para baixo: uma **galáxia**, um **sistema** dentro dela, a **estrela** e, por fim, os **planetas**, com relevo, rios, clima, biomas e recursos. Tudo é calculado a partir do que você escolhe: a aparência do planeta é consequência dos dados, nunca pintada à mão (exceto no God Mode).

Nada é gerado sem você pedir, e nenhuma escolha é proibida: quando algo não permite vida ou é instável, o programa avisa e, muitas vezes, oferece um botão para corrigir.

## Antes de começar

- Use o **Chrome** ou o **Edge** num computador com placa de vídeo (o programa usa 3D).
- Para abrir o programa a partir do código, siga "Como executar" no [README](README.pt-BR.md).
- O programa **salva sozinho** no navegador. Para guardar uma cópia, use **Baixar galáxia** (veja "Salvar e abrir").

## Controles do mouse

| Onde | Arrastar | Roda do mouse | Clique |
|---|---|---|---|
| Galáxia e sistema | gira a vista | aproxima e afasta | escolhe um sistema ou um planeta |
| Globo | gira o planeta (com uma ferramenta de desenho, arraste fora do planeta ou com o botão direito) | aproxima | mostra os dados do lugar clicado |
| Mapa plano | move o mapa (com uma ferramenta de desenho, use o botão direito) | aproxima | mostra os dados do lugar clicado |

A barra do alto tem sempre a mesma ordem: para onde ir (**Ver galáxia**, **Ver sistema**, **Tela inicial**), **Desfazer** e **Refazer**, como ver (**Girar globo**, **Ver mapa plano**) e **Ajustes**.

## 1. Galáxia

1. Na tela inicial, clique em **Novo**.
2. Escolha o tipo: **espiral**, **elíptica**, **lenticular** ou **irregular**. Cada uma explica como afeta a vida.
3. Ajuste a aparência, o tamanho e os elementos pesados, ou use **Sortear galáxia**. Dê um nome e clique em **Criar galáxia**.

Cada galáxia é um save. Na vista da galáxia, clique num sistema para ver o resumo, com **Abrir sistema**, **Duplicar** e **Excluir**.

## 2. Sistema e estrela

1. Na galáxia, clique em **Criar sistema**. As cores mostram onde a vida é mais favorável. Passe o mouse para ver os motivos e clique para escolher o lugar (ele não muda depois).
2. Clique em **Continuar para a estrela**.
3. Configure a estrela: tipo (estrela, anã branca, estrela de nêutrons ou buraco negro), massa, idade e elementos pesados. Ou use **Usar o Sol** ou **Sortear estrela**. O quadro de baixo, à esquerda, diz se ela permite planetas earthlike.
4. Para sistemas com mais estrelas, use **Adicionar estrela** (até três).
5. Clique em **Criar estrela**.

Depois que há planetas, a estrela fica **bloqueada**, porque mudá-la muda todos eles. Para mexer assim mesmo, use **Desbloquear a edição** e confirme os dois avisos.

### A vista do sistema

- **Criar planeta** abre um planeta novo. A lista mostra os planetas e satélites; clique num deles para ver o resumo e **Abrir planeta**.
- **Órbitas:** **Pausar** e **Continuar**, e a velocidade.
- **Escala:** **Ajustada** (tamanhos e distâncias mudados para caber na tela) ou **Real**.
- **Mostrar a zona habitável:** as faixas verde e amarela em volta de cada estrela.
- **Cinturões e cometas:** **Adicionar cinturão** e **Adicionar cometa**. Em sistemas com várias estrelas, escolha em volta de qual eles giram.
- **Órbita instável:** o programa avisa e oferece **Corrigir**. Se você seguir com **Criar mesmo assim**, a gravidade decide: os planetas podem colidir, cair na estrela ou escapar. **Desfazer** traz tudo de volta.

## 3. Planeta

O painel do planeta tem etapas, feitas em ordem. A marca ✓ mostra as etapas prontas.

1. **Planeta:** escolha o tipo (**Rochoso**, **Gasoso** ou **Anão**), a massa, o núcleo de ferro, a órbita, o giro e o ar. Marque **Só earthlike** para ficar dentro do que permite água líquida e vida, ou use **Usar a Terra** ou **Sortear planeta**. O quadro de baixo, à esquerda, mostra se o planeta é earthlike e se pessoas viveriam nele. Clique em **Criar planeta**.
   - Gasosos e anões param aqui: mostram dados e aparência. Satélites (**Adicionar satélite**) e anéis (**Adicionar anéis**) ficam no fim desta etapa.
2. **Placas:** desenhe os limites com **Desenhar**, ou use **Sortear placas**. Com **Movimento**, escolha a direção e a velocidade de cada placa; **Juntar** une duas vizinhas. Quem prefere um planeta sem placas escolhe **Crosta única**.
3. **Continentes:** pinte com **Terra** e **Mar**, ou use **Sortear terras**. **Ajeitar as costas** deixa as bordas irregulares como costas reais, com baías, cabos e ilhas, sem mudar o formato nem a área de terra (cada clique sorteia um jeito; **Desfazer** volta). O desenho sempre vale; se a água do planeta não combinar com ele, o programa avisa e oferece **Ajustar a água ao desenho**.
4. **Relevo:** clique em **Gerar planeta**. O programa calcula montanhas, fossas, rios, lagos e o clima (até uns 15 segundos). Em **Visualização**, dá para exagerar o relevo e mostrar os limites e o movimento das placas.
5. **Clima:** escolha a camada: **Natural**, **Altitude**, **Temperatura**, **Chuva**, **Ventos**, **Correntes**, **Climas** (Köppen-Geiger), **Biomas** ou **Furacões**. Clique no planeta para ver o clima do lugar, com o gráfico do ano. **Vegetação que o clima permite** alterna entre o planeta com vegetação e o planeta estéril.
6. **Recursos:** quatro telas no globo: **Minerais** (27), **Rochas** (15), **Gemas** (14) e **Fertilidade** (fertilidade, produtividade e solo). Escolha um mineral ou uma gema para ver onde há chance de achá-lo. São chances, não certezas: mostram onde a geologia favorece cada recurso.
7. **Tempo:** escolha quanto avançar e clique em **Avançar no tempo**. As placas andam, os continentes se juntam e se separam, e a estrela e o ar envelhecem. Dá para voltar a qualquer momento já calculado com o controle **Momento**.

**Ver mapa plano** mostra o mesmo planeta em latitude e longitude, com os mesmos dados. Também dá para desenhar as placas e os continentes no mapa plano; só a prévia da etapa Planeta fica no globo.

A **barra de escala**, no canto de baixo à esquerda, mostra quanto vale um trecho da tela no planeta aberto e muda com o zoom. No globo, ela vale no centro, porque perto das bordas o globo encolhe as distâncias. No mapa plano, ela mede de leste a oeste na latitude do centro da tela, porque o mapa estica as terras longe do equador; de norte a sul, a escala é a mesma em todo o mapa. Longe do equador, a barra diz em que latitude a medida vale.

### Mudar o passado

Editar as placas ou os continentes depois de avançar no tempo recalcula tudo o que vem depois. O programa avisa antes.

## God Mode

Em **Ajustes**, marque **Ativar o God Mode**. Ele:

- tira os limites físicos dos controles do planeta e da estrela, e solta a luz e a temperatura da estrela;
- libera a etapa **Editar**, com as ferramentas **Subir**, **Descer**, **Nivelar**, **Rio**, **Bioma**, **Borracha** e **Girar**, no globo e no mapa plano;
- permite **Considerar earthlike** um planeta que o cálculo não considera.

Fora dos limites físicos, as fórmulas perdem a confiança. Os avisos continuam aparecendo, mas nada é impedido. As edições valem para o momento da linha do tempo em que foram feitas.

## Desfazer, duplicar e excluir

- **Desfazer** e **Refazer** valem para cada sistema, enquanto a página está aberta.
- **Duplicar** existe para planetas, sistemas e galáxias. A cópia de um planeta vai para uma órbita livre, sem os satélites. A cópia de um planeta ou de um sistema volta ao começo da linha do tempo; a de uma galáxia leva tudo, inclusive a história.
- **Excluir** pede confirmação. Excluir um sistema ou uma galáxia não tem Desfazer: baixe a galáxia antes, se quiser guardar uma cópia.

## Salvar e abrir

- O programa salva sozinho neste navegador; "Salvo", na barra do alto, confirma.
- **Baixar galáxia** gera um arquivo `.galaxia`, a sua cópia de segurança.
- Na tela inicial, **Carregar** lista as galáxias salvas e **Abrir arquivo** abre um `.galaxia`.
- Limpar os dados do site no navegador **apaga** as galáxias salvas nele.
- No **programa de PC**, os saves ficam no computador, separados dos do navegador, e os arquivos baixados vão para a pasta **Downloads**. Para levar uma galáxia de um para o outro, use **Baixar galáxia** e **Abrir arquivo**.
- O arquivo guarda os dados, não os modelos 3D: relevo e clima são recalculados ao abrir.

## Exportar um planeta

Abra um planeta rochoso já gerado, vá em **Ajustes** e use **Exportar planeta**. Escolha a largura dos mapas (512, 1024, 2048 ou 8192 pontos; em 8192, só as imagens ficam maiores, e os mapas em números continuam em 2048). O zip traz:

- mapas na grade do programa e em latitude e longitude: altura, rios e lagos, clima, biomas, solo, fertilidade, produtividade, rocha, 27 minerais e 14 gemas;
- temperatura e chuva de cada mês;
- o histórico da linha do tempo;
- imagens PNG com as cores do globo;
- `planeta.json` com os dados gerais e a descrição de cada arquivo, e um `LEIA-ME.txt`.

## Ajustes

- **God Mode** (veja acima).
- **Qualidade do visual:** baixe se o computador estiver lento. Os cálculos não mudam.
- **Órbitas ao abrir um sistema:** paradas, devagar, normais ou depressa.
- **Unidades:** métricas ou americanas. Só muda a tela; o save e a exportação continuam em unidades métricas.
- **Mostrar a zona habitável no sistema.**
- **Idioma:** por enquanto, só português.

## Problemas comuns

| O que acontece | O que fazer |
|---|---|
| "Este navegador não conseguiu iniciar o 3D" | Use o Chrome ou o Edge atualizado e confira se a aceleração por hardware está ligada. |
| O programa está lento | Em **Ajustes**, baixe a **Qualidade do visual**. |
| As galáxias sumiram | O navegador pode ter limpado os dados do site. Abra a cópia com **Abrir arquivo**. |
| "Este planeta foi gerado com fórmulas antigas" | O programa mudou um cálculo. **Recalcular** refaz relevo e clima com o mesmo desenho. |
| Um botão está apagado | Falta uma etapa anterior; o painel diz qual. |
