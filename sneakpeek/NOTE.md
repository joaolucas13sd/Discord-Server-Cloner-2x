# NOTE: sneak peek da atualização do site (Rei Dos Nitros)

`final.mp4`: 1080×1920 (9:16), 30 fps, **78,9 s** (limite pedido: 1:30), narrado, em 4 partes.
- Fonte editável: `index.html` (usa o runtime de `../comofunciona/runtime/`).
- Telas: `python3 make_screens.py` tira os quadros das 9 gravações de 29/11 (17:47–17:52) e borra o código do link de afiliado.
- Som: `cd audio && python3 mix.py`.

## Ideia
O próprio site é a prova. Cada novidade aparece **na tela de verdade**, numa janela que flutua em 3D sobre o preto com o brilho laranja da identidade nova. A câmera aproxima no que a voz cita, o item acende com um contorno `#FF422A` e um emoji 3D cai do lado na palavra certa.
- **Abertura:** as 4 telas (home, produto, Steam, afiliados) giram numa roda e param lado a lado, numeradas de 1 a 4, em "quatro partes".
- **Cada parte** abre com o número gigante caindo de 3,5× e o título falado. A janela sai voando e volta de baixo, girando.
- **Fim:** "Rei Dos Nitros" e a pílula "Aguarde para mais prévias" (as palavras acendem com a fala), no corte seco da música.

## Identidade nova
- Cores: `#FF422A`, `#FFFFFF` e `#000000`; fundo preto com brilho laranja subindo do chão e pílula em degradê laranja, como a referência visual enviada.
- Fonte: **Montserrat** 900/800, a sans geométrica pesada dos vídeos de referência (a Baloo 2 saiu). Arquivos em `assets/fonts/` (licença OFL).
- Os emojis 3D são os que vocês mandaram, recortados do fundo (`assets/emoji/`, 21 deles). Ficaram de fora os que tinham marca d'água (pngtree, Adobe Stock, dreamstime, "PLASTIC 3D ICONS") ou fundo xadrez "falso".

## Roteiro (a voz manda no tempo)
Voz "João Pedro" (ElevenLabs, eleven_v4), a mais parecida com as vozes masculinas de anúncio das referências. 226 palavras, 76,8 s.

| Segundo da voz | A voz diz | Na tela (gravação) |
|---|---|---|
| 0,0 | "O site da Rei Dos Nitros mudou inteiro. Bora ver tudo em quatro partes." | roda das 4 telas → 4 telas numeradas |
| 4,5 | "Parte um: a home nova." | número 1 |
| 6,4 | "Lá no topo, as ofertas do dia, tipo Red Dead Redemption 2 por 15,99." | carrossel do topo; preço R$ 15,99 (de R$ 299,90) acende; 🔥 |
| 11,9 | "Pix na hora, entrega automática, 4% de cashback e suporte humano." | os 4 selos acendem um a um, cada um com o seu emoji |
| 16,7 | "Os produtos que você viu ficam salvos," | "Vistos recentemente" |
| 18,8 | "as categorias ganharam ícones novos," | "O que você procura hoje?" |
| 21,0 | "e tem até os filmes em alta nos streamings." | "Em alta nos streamings" (pôster com nota) |
| 23,5 | "Parte dois: a página do produto." | número 2 |
| 26,0 | "Vídeo oficial, estoque, e o desconto na cara:" | player "Vídeo oficial"; "40 em estoque / entrega automática" |
| 29,3 | "Nitro 3 meses por 17,99, 76% off." | R$ 17,99, -76% OFF; % |
| 34,4 | "Você já vê o saldo que volta pra você," | "Ganhe R$ 0,71 em saldo nesta compra" |
| 36,5 | "compara as opções e pode até presentear um amigo." | "Qual Nitro é para você?" → "Presentear um amigo"; 🎁 |
| 39,3 | "Parte três: jogos da Steam." | número 3 |
| 41,6 | "São 180 jogos, com leve 3, pague 2." | "Todos 180" → "Leve 3, pague 2"; 🎮 |
| 45,0 | "Tem jogo relâmpago com cronômetro, filtro por franquia, requisitos do sistema," | "Relâmpago" com o relógio; "Franquias"; "Requisitos do sistema"; ⏳ |
| 49,7 | "e o botão 'não sei o que jogar', que sorteia um pra você." | "Não sei o que jogar"; 🎯 |
| 52,5 | "Não achou a conta que queria? Pede do seu jeito." | "Não achou? Peça a conta do seu jeito" → o formulário; 🔍 |
| 55,6 | "Parte quatro: o programa de afiliados." | número 4 |
| 58,2 | "Divulga o seu link e ganha 20% de cada venda, com saque no Pix." | "Indique a Rei dos Nitros e ganhe 20%"; 💰 💵 |
| 62,7 | "Tem simulador de ganhos, guia de onde divulgar" | "Quanto dá pra ganhar" (R$ 118,39 com 30 vendas); "Onde divulgar" com as dicas **borradas**; 📈 📣 |
| 65,5 | "e painel com carteira e links personalizados." | "Carteira"; "Links personalizados" |
| 68,3 | "E ainda tem a competição de 2027: PC gamer de 5 mil, iPhone 15 e PS5." | "Competição 2027": 1º, 2º e 3º lugar acendem com a fala; 🏆. Em "PC gamer" a janela encolhe para a esquerda e as fotos do PC, do iPhone e do PS5 caem, cada uma ao lado da sua linha, na palavra dita |
| 74,7 | "Rei Dos Nitros. Aguarde para mais prévias." | nome e pílula "Aguarde para mais prévias" |

Itens comentados: **24** (ofertas do topo, 4 selos, vistos recentemente, categorias, em alta nos streamings, vídeo oficial, estoque, desconto, saldo de volta, comparar opções, presentear, 180 jogos, leve 3 pague 2, relâmpago, franquias, requisitos, não sei o que jogar, peça a conta, 20% de comissão e saque Pix, simulador, onde divulgar, carteira, links, competição).

Ficaram fora por tempo: comunidade no Discord e suporte via WhatsApp, "Ganhe divulgando este produto" na página do produto, "Quem leva este também leva", banner de cashback com níveis, perguntas frequentes, "Como vender" em 3 passos. Prêmios Surpresa e Conteúdo +18 ficaram fora de propósito (regra da máquina).

## O que é real e o que foi feito para o vídeo
- **Real:** todas as telas são quadros das suas 9 gravações; preços, textos e prêmios são os que aparecem nelas.
- **Borrado:** as dicas do guia "Onde divulgar" (a pedido: só o título e a frase de cima aparecem); o código do link de afiliado (o nome no chip e o fim do endereço `?pid=`). Os dados de saque já vinham ocultos pelo site. Não usei os quadros em que o teclado sugeria nome e telefone de uma pessoa nem o nome da conta logada.
- **Fotos dos prêmios** (enviadas por vocês, recortadas do fundo em `assets/premios/`): a do PC tem a marca d'água "Vecteezy", que aparece fraca sobre o gabinete. Para anúncio, troquem por uma foto sem marca d'água (ou com licença) e eu substituo.
- **Feito para o vídeo:** janela 3D, câmera, contornos, números das partes, roda de abertura, legendas e final.
- **Gerado:** a narração (ElevenLabs, 1.212 créditos), mais a fala final nova (42 créditos). O fim "link na bio" foi trocado por "Aguarde para mais prévias": `audio/emenda.py` corta a fala original (`vo_v1.mp3`) na pausa depois de "PS5" e encaixa `fim_v2.mp3`.
- **Música:** os funks 1 a 4 da prévia (mesmo andamento), um por parte. A troca acontece no golpe do número, depois de 0,35 s de silêncio. A música abaixa 10 dB sob a voz.

## Gates (`look.py final.mp4 --expect 77.3 --expect-audio`, `lint.mjs index.html`)
| Gate | Resultado | Número |
|---|---|---|
| G0 o render existe | PASS | 78,90 s, 2.367 quadros, áudio presente |
| G1 provas legíveis | por olho | A tela fica ampliada de 1,04× a 1,66×. O item citado ganha contorno laranja e aparece grande; o texto miúdo do site continua pequeno, como no celular. |
| G2 nenhum quadro vazio | PASS | nenhuma sequência com mais de 3 quadros sem mudança |
| G3 final curto | PASS | repouso final de 1,23 s; último plano de 3,6 s = 5% |
| G4 um herói por quadro | por olho | uma janela por vez; nos selos, os 4 contornos acendem um a um com a fala |
| G5 sem elementos de página | PASS | `lint.mjs`. O rascunho tinha "PARTE" em caixa alta espaçada (C2); virou "Parte". |
| Movimento | 1,5/255 | **abaixo** da faixa humana (4,4 a 9,8): é um vídeo de interface sobre telas paradas. A vida vem da janela 3D que muda de lado a cada corte, da câmera, dos emojis e das legendas. Nenhum trecho fica congelado por 0,6 s ou mais. |
| Áudio | **-14,1 LUFS**, pico verdadeiro -2,8 dBFS | 22 de 75 cortes a ±80 ms de um ataque de som (29%); 0,5 s de silêncio no fim, depois de "prévias" |

Render: em pedaços em paralelo (`render.mjs --from/--to --grain 0.03`), juntos com `ffmpeg concat`; as emendas foram conferidas quadro a quadro. Sem `--shutter`, para caber no tempo.

## Quadros da folha (`look-final/sheet.jpg`)
1. 2,4 s: "O site da Rei Dos Nitros mudou inteiro." no alto; a roda das telas gira embaixo.
2. 7,2 s: a home com o Red Dead no topo; legenda "Lá no topo".
3. 12,1 s: a câmera aproxima no preço R$ 15,99 (de R$ 299,90), com contorno.
4. 16,9 s: os 4 selos contornados, com dinheiro, raio, carteira e atendente em volta.
5. 21,7 s: "Em alta nos streamings", com o pôster contornado.
6. 26,6 s: o player "Vídeo oficial" do Discord Nitro, contornado.
7. 31,4 s: R$ 17,99 e -76% OFF contornados; legenda "por R$ 17,99".
8. 36,2 s: "Ganhe R$ 0,71 em saldo", com moedas.
9. 41,0 s: "Parte 3" e o título "Jogos da Steam" entrando.
10. 45,9 s: a linha "Relâmpago" com o relógio, contornada.
11. 50,7 s: "Não sei o que jogar", contornado.
12. 55,5 s: o formulário "Peça a conta do seu jeito".
13. 60,4 s: "ganhe 20%" contornado, com o saco de dinheiro.
14. 65,2 s: "Onde divulgar", com o megafone.
15. 70,0 s: "Competição 2027", com o troféu.
16. 74,9 s: os três prêmios contornados.

## O que eu ainda melhoraria
- **Telas paradas:** a janela mostra quadros das gravações. Com os trechos de vídeo (rolagem real), teria ainda mais movimento.
- **Logo:** o logo que tenho é o verde-água antigo, então fechei com o nome escrito. Com o logo na identidade nova, ele entra no fim.
