# Biblioteca de ícones "disco branco" (mesmo estilo dos ícones que o cliente mandou em 10/12)

Disco branco com degradê, desenho cinza `#7A7D82` e sombra longa na diagonal (embaixo e à esquerda), em PNG de 600×600 com **fundo transparente**. Feito para os vídeos de fundo claro (`#F6F6F8`).
- **Ver todos:** `folha.png`.
- **Usar num vídeo:** `<img src="../../maquina/icones/png/<nome>.png">`, com `filter: drop-shadow(...)` se quiser mais profundidade.
- **Gerar de novo ou acrescentar:**
  1. Ponha um SVG em `svg/` (`m_<nome>.svg` do Material, `s_<nome>.svg` do Simple Icons).
  2. Rode `node maquina/icones/gerar.cjs && python3 maquina/icones/folha.py`.

## Onde usar (sugestões)
| Assunto | Ícones |
|---|---|
| Compra e preço | shopping_cart, sell, percent, attach_money, payments, savings, account_balance_wallet, redeem (presente), pix, qr_code_2 |
| Afiliados e dinheiro | handshake, trending_up, bar_chart, share, add_link, link, person_add, groups, campaign (divulgar) |
| Entrega e confiança | bolt (entrega rápida), local_shipping, check_circle, verified_user (compra segura), workspace_premium, lock, lock_open, key, support_agent, headset_mic (suporte) |
| Tempo e oferta | schedule, timer, calendar_month, local_fire_department (oferta quente), notifications, celebration, auto_awesome |
| Conteúdo | movie, live_tv, play_circle, music_note, sports_esports, computer, smartphone, photo_camera, brush, download, search, chat, forum, mail, star, favorite, thumb_up, emoji_events (troféu), diamond (Nitro), rocket_launch, speed (otimização), cancel |
| Marcas (só para citar o produto vendido) | discord, whatsapp, instagram, tiktok, youtube, steam, spotify, netflix, playstation, twitch, roblox |

## Licenças
- **Desenhos gerais:** Material Icons do Google, licença **Apache 2.0** (pacote `@material-design-icons/svg@0.14.13`). Uso comercial livre.
- **Logos de marcas:** Simple Icons, **CC0** (pacote `simple-icons@13.21.0`).
  - O arquivo é livre, mas a marca continua sendo do dono.
  - Use só para identificar o serviço que a loja vende (como as capas dos produtos), nunca para sugerir parceria.
  - O Xbox não existe mais no Simple Icons, a pedido da Microsoft.
- **A montagem** (disco, sombra e degradê) foi feita aqui, por `gerar.cjs`.
- **Ícones enviados pelo cliente:** os da série original (Pixabay) estão em `videos/2026-12-10_afiliados/assets/ic/`. A leva com marca d'água "VectorStock" não foi usada.
- **Pixabay:** o site bloqueia acesso automatizado (403) e a API exige chave. Por isso a biblioteca foi gerada aqui, em vez de baixada de lá.
