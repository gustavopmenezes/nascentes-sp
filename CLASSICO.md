# Nascentes de São Paulo em um arquivo

Um atlas para explorar a relação entre o relevo, os caminhos da água e as **270.637 declarações de nascentes** na extração paulista do Cadastro Ambiental Rural de 2021. A luz que aparece ao lado de uma represa ou no fundo do vale indica uma célula com registros no cadastro. Clique nela para consultar a contagem e a altitude aproximada no centro da célula.

[![Vista em perspectiva da Serra da Mantiqueira, com relevo, água e registros do CAR](docs/atlas.jpg)](docs/classico.html)

## Abrir o mapa

Baixe [docs/classico.html](docs/classico.html) pelo botão de download do arquivo e abra a cópia local em um navegador atualizado. Esse único arquivo contém a interface, as cinco grades e o motor gráfico. Funciona sem conexão e sem chave de API. Para consultar as páginas das fontes é preciso estar conectado.

1. Comece pela **Mantiqueira**. Arraste o relevo, aproxime com a roda do mouse e clique em uma luz.
2. Em **Camadas**, alterne a água e os feixes, ative as curvas de nível e mude o mínimo de registros. Ajuste o exagero vertical para perceber o efeito da escala.
3. Escolha **Estado de SP** e aproxime. O agrupamento muda com a escala. Em **Dados** é possível baixar todas as células ocupadas do recorte em CSV, inclusive as que ficaram abaixo do filtro.

| Ação | Mouse ou toque | Teclado |
| --- | --- | --- |
| Girar e inclinar | Arrastar | Setas |
| Deslocar | Arrastar com Shift ou com dois dedos | Shift e setas |
| Aproximar e afastar | Roda ou pinça | + e − |
| Vista superior ou perspectiva | Botão de vista | V |
| Norte para cima | Bússola | N |
| Recentrar | Mira | R |
| Iniciar ou parar a órbita | Botão de órbita | Espaço |
| Fechar leitura ou painel | Botão de fechar | Esc |

O navegador precisa descompactar gzip com `DecompressionStream`. O modo 3D usa WebGL 2. Se a aceleração gráfica não estiver disponível, o atlas oferece uma vista superior em 2D. Os atalhos `?planta#sp` e `?fixo#saocarlos` abrem, respectivamente, o estado em planta e um recorte sem animação ambiente.

## O que cada vista mede

Existem 267.852 pares de coordenadas distintas na extração de 2021. A contagem preserva os registros coincidentes. Uma declaração pode descrever a mesma nascente que outra. A confirmação de presença, posição e vazão depende de trabalho de campo. Áreas escuras podem conter nascentes sem registro.

| Vista | Registros | Células ocupadas | Lado aproximado da célula de contagem |
| --- | ---: | ---: | ---: |
| Serra da Mantiqueira | 2.005 | 1.668 | 236 m |
| Sistema Cantareira | 2.529 | 2.021 | 236 m |
| São Carlos e entorno | 1.014 | 847 | 278 m |
| Serra do Mar | 1.400 | 1.144 | 275 m |
| Estado de São Paulo | 270.637 | 91.744 | 1.182 m |

As quatro vistas locais são janelas retangulares dentro da extensão estadual. Somá-las ao estado contaria os mesmos registros outra vez. Uma janela de São Carlos inclui áreas vizinhas. Os lados aproximados acima usam a latitude central de cada recorte. A projeção Web Mercator distorce as distâncias.

O CSV contém o ano, a longitude e a latitude do centro da célula em graus, o passo nominal em EPSG:3857 e a quantidade de registros. Os pontos exatos, os polígonos dos imóveis, os identificadores cadastrais e os dados de proprietários ficaram fora do pacote. A altura dos feixes é ilustrativa. No estado, as luzes agrupam células vizinhas para manter a leitura em diferentes escalas.

## Como a paisagem foi construída

- **Relevo.** [NASA SRTM, versão 3](https://developers.google.com/earth-engine/datasets/catalog/USGS_SRTMGL1_003), reamostrado com interpolação bilinear. Cada malha usa a extensão em [data/atlas.json](data/atlas.json). O controle de exagero vertical afeta apenas a visualização.
- **Água.** [Global Surface Water v1.4](https://developers.google.com/earth-engine/datasets/catalog/JRC_GSW1_4_GlobalSurfaceWater), banda de ocorrência de 1984 a 2021. A máscara usa o limiar de 65%. A vista estadual usa o máximo por célula e o recorte litorâneo também marca cotas de até zero metro.
- **Drenagem potencial.** O processamento suaviza o relevo, preenche depressões por Priority-Flood e conduz cada célula a um vizinho por D8. As bordas e a máscara de água recebem a contribuição a montante. A intensidade aumenta com o logaritmo da acumulação. A imagem é uma aproximação da drenagem superficial que depende da escala e dos limites de cada recorte. Para localizar rios oficialmente mapeados é preciso consultar a hidrografia de referência.
- **Nascentes declaradas.** [Cadastro Ambiental Rural](https://consulta.car.gov.br/), extração de São Paulo de 2021. O atlas distribui as declarações em células e exibe os centros ocupados sobre o relevo. A base atual do portal pode ter mudado.
- **Limite de São Paulo.** [IBGE, serviço de malhas da API v3](https://servicodados.ibge.gov.br/api/docs/malhas?versao=3), UF 35 em qualidade intermediária. A máscara atenua o terreno fora do estado. A contagem estadual utiliza a extração do CAR.

O atlas é exploratório. O método de drenagem não estima vazão, risco de inundação ou a probabilidade de existir uma nascente.

## Desenvolvimento

Para testar o atlas com os dados que acompanham o código, instale Node.js 20 ou superior e execute na raiz do projeto.

```sh
npm ci
npm run check
```

O resultado fica em `dist/index.html`. O build confere o SHA-256 de cada grade e embute todos os dados. A cópia da versão compacta fica em `docs/classico.html`. Para atualizar essa cópia depois de alterar o código, execute `npm run export`.

`npm run verify` testa a navegação, a seleção de pontos, a exportação do CSV e as vistas para computador e celular com o Chrome instalado. Para usar outro canal do Chromium, configure a variável `BROWSER_CHANNEL`. Os testes de navegador bloqueiam a rede e salvam as capturas em `review/`.

### Recalcular as grades

Este passo é opcional. As grades entregues bastam para executar a aplicação. Para reproduzir o processamento com uma extração própria de 2021, use Python 3.12, um projeto habilitado para o Earth Engine e um CSV local de coordenadas WGS84 com o cabeçalho `longitude,latitude` em graus decimais. Use uma linha por registro, mesmo que duas coordenadas coincidam. O processo utiliza a tabela de pontos apenas no computador local.

```sh
python -m pip install -r scripts/requirements.txt
earthengine authenticate
python scripts/fetch.py --project SEU_PROJETO --out raw
python scripts/prepare.py --rasters raw --points raw/nascentes.csv --out review/grades
```

O primeiro script obtém somente os rasters e o contorno estadual. O segundo transforma as coordenadas e grava cinco grades compactadas e seus metadados. Compare as somas e os hashes de `review/grades/atlas.json` com [os dados publicados](data/atlas.json). Os pontos originais da extração histórica não acompanham o repositório. Para usar outro ano, atualize a identificação da edição, a interface, os créditos e os testes.

### Formato das grades

Cada arquivo `.grid.gz` contém, após descompressão, quatro matrizes em ordem de linhas, de norte para sul. O canto superior esquerdo de cada grade está indicado por `x0` e `y0`. Os inteiros de 16 bits usam little-endian.

| Campo | Tipo | Dimensões |
| --- | --- | --- |
| Cotas em metros, diferenças horizontais módulo 65.536, reiniciadas por linha | uint16 | h × w |
| Intensidade da drenagem e máscara de água | uint8 | h × w |
| Máscara do contorno | uint8 | h × w |
| Contagem de declarações | uint16 | rows × cols |

[O decodificador](src/atlas.mjs) confere o tamanho, os limites das cotas e a soma das contagens. [Os testes](tests/atlas.test.mjs) também conferem a conservação dessas somas em diferentes níveis de agrupamento.

## Créditos e condições de uso

O código original é disponibilizado sob a [licença MIT](LICENSE). As bases e as bibliotecas mantêm os termos de seus produtores. O arquivo HTML inclui a licença do [Three.js](https://threejs.org/).

Global Surface Water. **Source: EC JRC/Google**. Jean-François Pekel, Andrew Cottam, Noel Gorelick e Alan S. Belward. [High-resolution mapping of global surface water and its long-term changes](https://doi.org/10.1038/nature20584). Nature 540, 418–422 (2016).
