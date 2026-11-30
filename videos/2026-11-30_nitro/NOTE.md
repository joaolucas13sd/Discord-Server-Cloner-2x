# NOTE: Discord Nitro 3 meses (vídeo 1 da máquina, manual)

`final.mp4`: 1080×1920, 30 fps, **14,3 s** (limite: 20 s), narrado. Fonte: `index.html`; som: `cd audio && python3 mix.py`.

## Referências (pesquisa de 30/11)
64 vídeos do TikTok, ranqueados por views, comentários e curtidas (`maquina/refs/2026-11-30_nitro/ranking.json`, fora do git). Os 3 melhores, baixados só para estudo:

| Vídeo | Views | Comentários | Estrutura desmontada |
|---|---|---|---|
| @nickiplexx/7669150188275027207 | 695.800 | 840 | Gancho de condição + prêmio em 2 s ("se você tem placa NVIDIA, tem 3 meses de Nitro grátis"); passos rápidos com a tela real; urgência ("termina dia 24"); "salva o vídeo" e "me segue". Legenda amarela palavra por palavra e objetos 3D. |
| @discord/7156689124613786923 | 585.100 | 601 | Gancho de lançamento com humor; benefícios em sequência, cada um com a sua imagem; golpe final na comparação de preço ($2,99 × $9,99). |
| @heretic0004/7608102831911963911 | 324.000 | 410 | Sem voz: meme de presente de Nitro num chat, só imagem e música. |

O que levei (sem copiar frase): **dor + número no gancho**, **prova na tela real** e **o golpe do preço** como momento herói.

## Roteiro (voz João Pedro, ElevenLabs eleven_v4, 203 créditos, 12,8 s)
| Segundo | Voz | Tela |
|---|---|---|
| 0,0 | "Ainda paga 25 reais por mês no Nitro?" | "R$ 24,99" cai de 3,2× e é riscado em "Nitro?"; a capa do Nitro gira em 3D |
| 3,2 | "Na Rei Dos Nitros, 3 meses saem por 17,99." | a página real entra de baixo; "Código Nitro 3 Meses + Ativação" acende |
| 5,3 | (17,99) | a página escurece e "R$ 17,99" cai gigante; "3 meses · antes R$ 74,97" |
| 7,1 | "É menos de 6 reais por mês," | "menos de R$ 6 por mês" (17,99 ÷ 3 = 5,997) |
| 9,1 | "com ativação inclusa e pagamento no Pix." | a opção com "+ Ativação" e o selo "Pix na hora" acendem |
| 11,7 | "Rei Dos Nitros." | nome e pílula "Nitro 3 meses · R$ 17,99" |

## O que é real
- Preços do catálogo de 30/11 (API da loja): Código Nitro 3 Meses + Ativação **R$ 17,99**, "de" **R$ 74,97**; 1 mês "de" **R$ 24,99** (o "25 reais por mês" do gancho).
- A tela é um quadro da gravação da página do produto (29/11); a capa é a imagem do produto no catálogo.
- Feito para o vídeo: janela 3D, contornos, preço gigante, emojis (moedas, check, dinheiro) e o final.

## Gates (`look.py final.mp4 --expect 14.3 --expect-audio`, `lint.mjs`)
| Gate | Resultado | Número |
|---|---|---|
| G0 | PASS | 14,30 s, 429 quadros, áudio presente |
| G1 | por olho | a página aparece ampliada de 1,15× a 1,5×; o item citado ganha contorno |
| G2 | PASS | nenhum trecho com mais de 3 quadros parados |
| G3 | PASS | repouso final de 0,73 s; último plano 2,33 s = 16% |
| G4 | por olho | um herói por quadro (preço gigante com a página escurecida atrás) |
| G5 | PASS | `lint.mjs` |
| Movimento | 2,4/255 | abaixo da faixa humana; parado 0,9 s no preço gigante (respiro planejado) |
| Áudio | -14,1 LUFS, pico -3,1 dBFS | a música para seco no logo; 1,1 s final só com a voz e o impacto (aviso do look.py) |

## O que eu ainda melhoraria
- Usar trechos de vídeo da página (rolagem real) em vez de um quadro parado.
- Mais golpes de som nos cortes (só 1 de 12 cai junto de um ataque de som).
