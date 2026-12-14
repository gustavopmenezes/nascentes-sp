# Nascentes de São Paulo

[**Abrir o atlas 3D**](https://gustavopmenezes.github.io/nascentes-sp/)  /  [Estado inteiro](https://gustavopmenezes.github.io/nascentes-sp/?vista=sp)  /  [Cubo de Ourinhos](https://gustavopmenezes.github.io/nascentes-sp/?cubo=1)  /  [Contar imagens](https://gustavopmenezes.github.io/nascentes-sp/?cubo=passagens)  /  [Como treinar](https://gustavopmenezes.github.io/nascentes-sp/?cubo=treino)

Explore **270.637 declarações de nascentes** na extração paulista de 2021 do [Cadastro Ambiental Rural](https://consulta.car.gov.br/). Busque qualquer um dos 645 municípios, selecione um feixe azul e acompanhe o relevo até a drenagem. As linhas amarelas são ligações hipotéticas para verificar em campo. A ausência de registro deixa em aberto a presença de uma nascente.

## Exploração

- Use a roda ou a pinça para aproximar, arraste para mover e segure Shift ao arrastar para inclinar e girar. A tecla `/` abre a busca. Para ir direto a uma cidade, use o [código IBGE](https://gustavopmenezes.github.io/nascentes-sp/?municipio=3548906).
- **Nascentes próximas** ordena as posições por distância geodésica sobre a esfera. Avance com as setas, filtre pelo município ou toque em **Nova origem** para reordenar a lista a partir do ponto selecionado.
- A ficha exibe coordenadas, relevo e o nome do curso de destino quando a junção é inequívoca. No canto inferior direito, alterne entre 19 camadas e compare o pixel com os 24 vizinhos. O CSV traz valores, resolução e origem. Com internet, a ficha solicita a extensão do recorte ao [DataGEO](https://datageo.ambiente.sp.gov.br/geoportal/catalog/search/resource/details.page?uuid=%7B7665C108-A2FF-49D8-A1EF-A6968BA6016A%7D) para sobrepor a ortofoto do IGC-SP de 2023/24, de 25 cm na origem. Essa imagem é de outra época.
- **Histórico** aparece nas 140 posições de Ourinhos. Escolha uma data e uma banda para ver a janela de 5 × 5. Alterne entre a grade de cada produto e uma base comum de 60 m. Baixe os dados selecionados em CSV.

## O que os totais representam

A extração do CAR contém 267.852 posições distintas antes do arredondamento. Para o mapa, as coordenadas foram quantizadas em unidades de 1 m em EPSG:3857. Isso deixa **267.722 posições**. A resolução de armazenamento não determina a precisão do cadastro. Os feixes nas vistas amplas são amostras. A contagem municipal usa a interseção das posições com a [malha municipal do IBGE de 2021](https://www.ibge.gov.br/geociencias/organizacao-do-territorio/malhas-territoriais/15774-malhas.html) antes da simplificação visual. O total estadual inclui 105 registros fora dessas interseções.

Os **perímetros do CAR** são uma camada posterior, de [16/07/2026](https://source.coop/tristangruppwri/cadastral/brazil-car-area-imovel). Os arquivos contêm as linhas de contorno recortadas, sem nomes de declarantes ou identificadores de imóveis. Cadastros cancelados foram excluídos. Os limites são declaratórios e podem ter mudado desde a extração dos pontos. Não comprovam propriedade nem vínculo entre uma declaração de nascente e um imóvel.

O modelo segue o escoamento por oito vizinhos em terreno com depressões preenchidas até alcançar trechos da [hidrografia de São Paulo](https://dadosabertos.sp.gov.br/dataset/hidrografia). Das 225.277 ligações calculadas, 225.169 permanecem após o agrupamento de pontos coincidentes. A rede traz 644.645 trechos, dos quais 159.998 têm nome, com 5.833 nomes distintos. Os traçados representam hipóteses de drenagem superficial. Delimitar aquíferos ou estimar o nível freático requer observações hidrogeológicas.

## Cubo multissensor

O recorte estadual contém uma imagem [Sentinel-2 L2A](https://developers.google.com/earth-engine/datasets/catalog/COPERNICUS_S2_SR_HARMONIZED) por posição, selecionada entre abril e setembro de 2021. Os 145 grânulos fornecem doze bandas de reflectância e a classificação de cena (SCL). Entre os centros, 126 ficaram fora das classes 4, 5 e 6. Uma cena pode conter nuvens ou células ausentes.

Em Ourinhos o cubo cobre 84 meses de 2019 a 2025, com até uma cena por missão e mês. O registro de passagens guarda as datas disponíveis no pixel antes desse recorte mensal. Os totais dependem do local, da banda, da órbita e das máscaras.

| Produto | Canais | Grade do produto | Meses com cena |
| --- | ---: | --- | ---: |
| [Sentinel-2](https://developers.google.com/earth-engine/datasets/catalog/COPERNICUS_S2_SR_HARMONIZED) | 12 | 10, 20 e 60 m | 84 |
| [Sentinel-1](https://developers.google.com/earth-engine/datasets/catalog/COPERNICUS_S1_GRD), VV e VH, órbita 24 descendente | 2 | 10 m | 45 |
| [Landsat 8](https://developers.google.com/earth-engine/datasets/catalog/LANDSAT_LC08_C02_T1_L2) | 8 | 30 m | 80 |
| [Landsat 9](https://developers.google.com/earth-engine/datasets/catalog/LANDSAT_LC09_C02_T1_L2) | 8 | 30 m | 48 |

Cada posição admite 84 × 30 × 5 × 5 = **63.000 valores** por grade. Na grade comum, 6.503.663 de 8.820.000 valores são válidos nas 140 posições. A janela mede 300 × 300 m. A agregação usa cobertura válida mínima de 75% e média em potência linear para radar. O Landsat disponibiliza a temperatura em grade de 30 m a partir de uma medição térmica de 100 m. Valores ausentes ficam separados de zeros. Em `h/`, cada arquivo contém duas grades em sequência, original e comum, em inteiros de 16 bits, mês × canal × linha × coluna. O marcador de ausência é −32768. Divida por 10.000 para obter reflectância e por 100 para dB e °C.

A demonstração de treino separa as declarações dos locais sem rótulo. Para prever o cadastro de 2021, comece com 2019 e 2020 e reserve bacias inteiras para o teste. O aplicativo ilustra a montagem das entradas. A avaliação do modelo depende de dados de campo independentes.

## Uso local e testes

O navegador precisa de WebGL 2 e descompressão gzip. O site baixa os arquivos conforme a região visitada. Para trabalhar localmente, baixe a pasta `docs/` inteira e abra `docs/index.html`. A [versão compacta](CLASSICO.md) reúne cinco grades agregadas em [um arquivo HTML](https://gustavopmenezes.github.io/nascentes-sp/classico.html).

```sh
npm ci
npm run check
npm run verify
npm run export
```

Com Node 20 ou posterior, `check` testa a lógica e valida 5.227 pacotes, posições, amostras espectrais, rios e cubos. `verify` executa a navegação com Chrome. `export` atualiza os HTML e copia os dados verificados para o Pages. O código usa as camadas processadas de `docs/`. Os scripts em `scripts/` tratam da versão compacta. Os formatos detalhados ficam em [blocos.mjs](src/explorar/blocos.mjs), [matriz.mjs](src/explorar/matriz.mjs) e [serie.mjs](src/explorar/serie.mjs).

## Créditos

Relevo [SRTM](https://www.earthdata.nasa.gov/data/instruments/srtm) via [Mapzen](https://registry.opendata.aws/terrain-tiles/). Ocupação urbana por [GHSL 2020](https://human-settlement.emergency.copernicus.eu/ghs_buS2023.php) e [ESA WorldCover 2021](https://esa-worldcover.org/en/data-access). Água superficial por [EC JRC/Google, Pekel et al.](https://doi.org/10.1038/nature20584). Contém dados modificados do Copernicus Sentinel e dados Landsat do USGS. O [código original usa a licença MIT](LICENSE). Cada base mantém as condições de seu produtor. Os HTML incorporam a licença do Three.js.
