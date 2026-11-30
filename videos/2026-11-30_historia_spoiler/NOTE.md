# NOTE: história "O último sem spoiler" (HBO Max Platinum, sem narração)

`final.mp4`: 1080×1920, 30 fps, **26,3 s** (limite das histórias: 35 s). Roteiro D de `maquina/historias/roteiros.md`.
- Ritmo rápido (pedido do cliente): **29 planos, um a cada 0,91 s em média**; o trecho mais parado tem 0,83 s.
- Trilha calma própria, lo-fi a 96 BPM, com batida desde o início: `python3 maquina/historias/trilha.py videos/2026-11-30_historia_spoiler/audio/trilha.wav 26.3 18 96 1` (triste até 11,25 s, alegre depois).
- Som: `python3 maquina/mix_batida.py videos/2026-11-30_historia_spoiler`.

| s | Narrador (tela) | O que acontece |
|---|---|---|
| 0,0 | "O Caio é o único que não viu o final da série." | Escola; a Ana e o Leo já falando, com os balões tarjados de preto |
| 2,5 | "E todo mundo quer contar." | eles chegam perto; o Caio tapa os ouvidos, assustado |
| 4,4 | "No grupo da sala…" | o celular vibra e chovem mensagens com spoiler borrado |
| 6,6 | "…no ônibus…" | o Leo: "você não vai acreditar quando o…"; o Caio pula pela janela |
| 9,1 | "E a assinatura? R$ 55,90." | ele cai de volta; a etiqueta cai na cabeça (amassa, sua) |
| 11,3 | "Aí o Caio achou a Rei Dos Nitros." | clarão e coroa (a música vira) |
| 13,4 | "HBO Max Platinum" | **R$ 10,99** cai gigante; "antes R$ 55,90" riscado |
| 15,9 | "Maratonou numa noite." | episódios EP 1 a EP 10 passando, relógio girando, a noite vira dia |
| 19,4 | "No dia seguinte…" | ele volta à escola, de coroa |
| 21,6 | "…quem conta spoiler agora é ele." | o balão dele, tarjado; a Ana e o Leo tapam os ouvidos (callback) |
| 24,1 | Rei Dos Nitros | pílula "HBO Max Platinum · R$ 10,99" |

**Real:** HBO Max Plano Platinum R$ 10,99 (de R$ 55,90), do catálogo de 30/11. Personagens e cenários desenhados no vídeo. O spoiler é tarjado/borrado (texto inventado de série genérica, sem nomear obra).

Gates: G0 PASS (26,30 s, 789 quadros, áudio) · G2 PASS · G3 PASS (repouso 0,50 s; último plano 8%) · G5 PASS · G1/G4 por olho. Movimento 1,6/255 (desenho sobre fundo escuro). Áudio -14,2 LUFS, pico -3,4 dBFS.
