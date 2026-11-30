# NOTE: Streamings a partir de R$ 1,99 (manual, sem narração)

`final.mp4`: 1080×1920, 30 fps, **15,8 s** (limite: 20 s). Sem voz: os créditos da ElevenLabs acabaram (restam ~40; um roteiro de 20 s gasta ~200). O tempo vem do funk 4 (129 BPM): cada entrada cai numa batida. Som: `python3 maquina/mix_batida.py videos/2026-11-30_streaming` (lê `audio/som.json`).

## Referências (pesquisa de 30/11, 73 vídeos; `maquina/refs/2026-11-30_streaming/`, fora do git)
| Vídeo | Views | Coment. | Estrutura |
|---|---|---|---|
| @jackydea/7507684858416729345 | 2,2 mi | 960 | dor de pagar todas as plataformas + "pago a metade" + passo a passo |
| @explorandowebs/7611852963807546646 | 2,8 mi | 648 | "todas as apps num lugar": lista rápida, uma por corte |
| @natanaquino.ecom/7558939356661173560 | 1,2 mi | 1.330 | notícia do pacote com preço único (R$ 39,90) como golpe |

Levei: **gancho de preço absurdo em forma de pergunta**, **lista rápida um por batida** e o **preço como golpe**. Ângulo diferente do vídeo de 29/11 (que comparava "de/por" de cada serviço).

## Roteiro na tela (batidas de 0,464 s)
| Batida | Tela |
|---|---|
| 0–8 | "Netflix por R$ 1,99?" com a capa girando; o selo R$ 1,99 cai na batida 3; "Padrão com anúncios · antes R$ 25,90" |
| 8–18 | "E não é só ela.": Disney (Padrão com anúncios), HBO Max (Básico com anúncios), Prime Video (Premium semanal) e Crunchyroll (Mega Fan semanal), um por batida, todos R$ 1,99 |
| 18–27 | "Quer o Premium?": Netflix Premium R$ 12,99 (antes R$ 71,90), Disney Premium R$ 12,99 (antes R$ 69,90), HBO Max Platinum R$ 10,99 (antes R$ 55,90) |
| 27–fim | "Rei Dos Nitros" e a pílula "Streamings a partir de R$ 1,99" |

## O que é real
Todos os preços e nomes de plano são do catálogo da loja de 30/11 (`maquina/catalogo.json`). As capas são as imagens dos produtos. O nome de cada plano aparece na tela, para não vender o semanal ou o com anúncios como se fosse mensal ou premium.

## Gates
G0 PASS (15,80 s, 474 quadros, áudio) · G2 PASS · G3 PASS (repouso final 1,40 s, no limite; último plano 21%) · G5 PASS (`lint.mjs`) · G1/G4 por olho: um herói por batida (capa, grade 2×2 que se completa, linhas). Movimento 1,6/255: abaixo da faixa humana (texto e cartões sobre fundo escuro). Áudio -14,2 LUFS, pico -3,2 dBFS.

## O que eu melhoraria
Narração (João Pedro) quando houver créditos; um trecho de série/filme real de cada serviço não entra (direitos).
