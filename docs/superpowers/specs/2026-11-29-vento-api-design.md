# Vento pela API no lugar do windtemp

Data: 2026-11-29. Status: rascunho, aguardando aprovação.

## Intenção

Na ferramenta Vento, plotar o vento em altitude também a partir de dados de uma API, além do modo manual que já existe. A fonte original (`aviationweather.gov/api/data/windtemp`) foi desativada: retorna HTTP 400 com "Wind/temp tables have been discontinued with the retirement of the NAM model". Os boletins FD (FB) dos EUA em `tgftp.nws.noaa.gov/data/raw/fd/` também não são atualizados desde 3/nov/2026 (última modificação dos arquivos `fdus08`–`fdus16`). A decisão já tomada: trocar por outra API.

## Objetivos

- Na ferramenta Vento, plotar uma seta de vento a partir de uma API, informando aeródromo (ICAO), altitude e horário.
- Manter o modo manual exatamente como está.
- Deixar claro, na seta e no formulário, que o dado veio da API, de qual modelo e para qual hora.

## Não-objetivos

- Reproduzir o boletim FD da NWS. A fonte nova é uma previsão de modelo em pontos, não o boletim.
- Cache persistente entre sessões.
- Buscar vento de muitos pontos de uma vez.

## Antimetas

- Apresentar o dado da API como boletim oficial ou como observação medida.
- Fazer o usuário digitar coordenadas para um aeródromo que já tem ICAO.

## Restrições

- **Fonte:** Open-Meteo, modelo `gfs_seamless`, sem chave. Pelos termos oficiais, o plano gratuito é só para uso não comercial, tem limite de 10.000 chamadas por dia, e exige atribuição (CC BY 4.0). Os termos podem mudar.
- **Coordenadas:** `aviationweather.gov/api/data/airport?ids=ICAO&format=json` devolve `lat` e `lon`. Testado com SBSP: funciona sem chave, e o app já usa essa API para METAR.
- **Mapa sem georreferência:** a imagem do mapa não tem coordenadas. A seta vai no ponto que o usuário clicar, como já acontece com a ferramenta Vento e com as estações METAR. A coordenada do aeródromo só alimenta a consulta.
- **Tauri:** a chamada HTTP sai pelo Rust, como fazem METAR e AISWEB (`src-tauri/src/lib.rs`).

## Abordagens

1. **Open-Meteo (GFS) no ponto do aeródromo. Recomendada.** Vento em níveis de pressão, convertido para a altitude pedida pela altura geopotencial. Pontos fortes: sem chave, cobre o mundo todo (inclusive o Brasil), JSON simples. Trade-offs: é previsão de modelo, não o boletim; o plano gratuito é só não comercial; exige atribuição.
2. **GFS direto do NOMADS (GRIB2).** Sem depender de terceiro, mas exige decodificar GRIB2 no Rust. Trabalho bem maior para o mesmo resultado.
3. **Outras APIs** (REDEMET, provedores pagos). Não verifiquei endpoints nem preços. Costumam exigir chave ou plano pago.

## Desenho

### Formulário da ferramenta Vento

- O formulário ganha um seletor de origem: **Manual** (como hoje) e **API**.
- No modo API, os campos são:
  - **ICAO:** quatro letras, validado como no METAR.
  - **Altitude:** 3000, 6000, 9000, 12000, 18000, 24000, 30000, 34000 e 39000 ft (as mesmas do FD).
  - **Quando:** agora, +6 h, +12 h ou +24 h (as mesmas do FD).
- O clique no mapa continua definindo o ponto da seta, como no modo manual.
- Ao confirmar, o app busca o vento e cria a seta no ponto clicado. O campo TAS segue disponível em ambos os modos.
- Erros aparecem no próprio formulário: ICAO não encontrado, falha de rede, resposta sem dados.

### Dados e cálculo

- **Comando Rust `fetch_winds_aloft(icao)`:** busca o aeródromo (`lat`, `lon`) e depois chama o Open-Meteo com `models=gfs_seamless`, `wind_speed_unit=kn`, `hourly` com vento (velocidade e direção) e altura geopotencial nos níveis de pressão. Devolve o JSON cru, no mesmo padrão de `fetch_metar`.
- **Módulo JS `src/lib/windAloft.js` (função pura, testável):**
  - escolhe a hora mais próxima de agora ou de agora + N horas;
  - interpola u e v entre os dois níveis de pressão que cercam a altitude pedida, usando a altura geopotencial de cada um;
  - converte de volta para direção (de onde sopra) e velocidade, em nós.
- Como o FD era em altitude-padrão, a conversão pela altura geopotencial é a referência. O resultado é aproximado, e isso fica explícito na interface.

### Exibição

- A seta e o rótulo são os mesmos do modo manual: `dir° · vel kt`.
- A seta guarda `source` ("API · GFS") e `validAt` (hora UTC da previsão). Esses dados aparecem no formulário de edição (duplo clique) e no `title` da seta.
- Atribuição obrigatória ("Dados: Open-Meteo, CC BY 4.0") no rodapé do formulário, quando o modo API está ativo.
- Textos em pt e en no i18n, como o resto da ferramenta.

## Testes

- `windAloft.js`: escolha da hora, interpolação entre níveis, conversão de direção e velocidade, altitude fora da faixa.
- Parser da resposta do Open-Meteo, com um JSON de exemplo.
- Componente `WindForm` no modo API, com `invoke` mockado: confirmação, erro de ICAO inválido, erro de rede, atribuição visível.
- Os testes atuais do modo manual continuam passando sem mudança.

## Decisões minhas (para revisar)

- Altitudes e horários iguais aos do FD, para o formulário ficar familiar.
- Busca pelo Rust, por consistência com METAR e AISWEB.
- Interpolação pela altura geopotencial, em vez de pegar o nível de pressão mais próximo.
- Seta criada no clique, e não no aeródromo, porque o mapa não tem georreferência.

## Fica com quem constrói

- Tabela exata de níveis de pressão e alturas de referência.
- Mensagens de erro e textos de i18n.
- Layout do seletor de origem dentro do formulário atual.

## Pergunta em aberto

- Aceitar que o dado é uma previsão de modelo (GFS), não o boletim oficial, e que o plano gratuito do Open-Meteo só vale para uso não comercial.
