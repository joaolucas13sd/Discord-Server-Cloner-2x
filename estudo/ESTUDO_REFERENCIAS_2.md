# Estudo 2: 30 anúncios de lojas e serviços (28–29/11)

Continuação de `ESTUDO_REFERENCIAS.md`. São 30 vídeos de outras marcas, quase todos de **lojas digitais e serviços para gamers**: contas e itens de Roblox/Blox Fruits, skins, otimização de PC, hospedagem de FiveM, gateways de pagamento, bots de Discord e lojas de chaves e assinaturas. É o mesmo mercado da Rei Dos Nitros, e alguns são concorrentes diretos.

Como no primeiro estudo, aqui ficam só a análise e os números. Nenhum quadro, texto ou trecho desses vídeos entra nos vídeos da Rei Dos Nitros.

Ferramentas:
- `ferramentas/study.py`: cortes, movimento, cor, som, BPM e cortes na batida. Para vídeo de tela cheia, use `CROP=scale=864:1536`.
- `ferramentas/voz2.py`: quanto do tempo tem voz, o tom e as 3 vozes mais parecidas da biblioteca da ElevenLabs.
- Números brutos: `metricas2.jsonl`.

## 1. O que foi analisado
Formato: todos são verticais (1080×1920; dois em 1024×1820 e um em 910×1620), a 60 ou 25 fps.

| Grupo | Vídeos |
|---|---|
| Lojas de jogos, itens e contas | Atlas Shop, Snoopy BUX, Sombral Blox, megablox, stockshop, jpstore, scalekeys, Return Stock, Nocturn, alterado (SHB) |
| Otimização e "boost" | VKS (3 vídeos), Jotah, Oito Motion, rlkcheats, Vertex |
| Pagamentos e vendas | lofypay, hidespay, ereemby, guit, Ease (comp_final_ease), COMP_FINAL |
| Serviços, bots e sistemas | BrasilHost FiveM, Midia Apps, Onyx Studio, Sprint Development, bs_system, Yuzu, COMP_FINAL_1 |

## 2. Números (medidos)
| Medida | Mediana | Faixa | Comparação com o 1º estudo |
|---|---|---|---|
| Duração | **18,9 s** | 7,8–42,3 s | mais curtos (antes ~30 s) |
| Plano médio | **1,9 s** | 0,7–8,5 s | um pouco mais longo (antes 1,3 s) |
| Movimento quadro a quadro | **5,0/255** | 0,8–8,9 | parecido |
| Tela escura (fração do tempo) | **0,50** | 0–1 | metade escura, metade clara |
| Volume | **-18 LUFS** | -23 a -12,6 | mais baixos que os -14 do padrão de redes |
| Andamento | 100–167 BPM | | mais variado (antes 126–144) |
| Cortes na batida ou na meia batida | ~45% | | igual |

- Os mais rápidos têm planos de 0,7–0,9 s: Onyx, Nocturn e Ease.
- Os mais calmos têm 4–8 s por plano e funcionam com um objeto 3D ou um logo girando: Yuzu, alterado, scalekeys e Midia Apps.

## 3. Voz (medida)
| Achado | Números |
|---|---|
| Têm locução | 26 dos 30 |
| Quase sem voz (provavelmente só música) | os 3 da VKS e o Vertex: menos de 23% do tempo com voz e tom de ~110 Hz, que é o grave da música |
| Mais parecidos com **voz masculina jovem, de anúncio** | 18 |
| Mais parecidos com **voz feminina** | 7 |
| Indefinido | 1 (alterado: voz muito aguda, provavelmente de personagem ou criança) |

Vozes femininas apontadas:
- Fernanda e Evelin: Nocturn e COMP_FINAL_1;
- Elena: Ease;
- Amandinha: Sprint;
- Christine: Yuzu;
- Roberta – Casual Sales: Snoopy BUX, com tom de 271 Hz, claramente feminina.

Vozes masculinas que mais aparecem como as mais parecidas:

| Voz da biblioteca | Primeira em |
|---|---|
| João Pedro | 6 vídeos |
| Marcio – Viral Hook Narrator, Gabriel – Shorts & Reels, Elvis – Social Media | 5 vídeos, somando as três |
| Kaique – VSL Conversational | 1 vídeo, e aparece entre as 3 primeiras em vários |

A voz "Neymar" também aparece, mas está descartada (o nome remete a uma pessoa famosa).

**O que isso muda:**
- No 1º estudo (SaaS e serviços), a maioria das vozes era feminina e conversada.
- Neste, que é o mercado da Rei Dos Nitros, **a maioria é masculina, jovem e com energia de anúncio**.
- Para vídeos de produto e de oferta, uma voz como João Pedro ou Marcio combina mais com o nicho.
- A Fernanda continua boa para explicação e tutorial.

## 4. Padrões que se repetem
1. **Gancho de dor em 1–2 s, escrito grande e falado ao mesmo tempo.** Exemplos: "Está precisando de…", "FPS caindo?", "Demora pra abrir", "Chega de sofrer", "Pagar caro não faz sentido", "Sem gastar…", "Não sabe…".
2. **Interface real inclinada em 3D.**
   - Painéis do site ou do Discord girando no espaço (Nocturn, Atlas Shop, Return Stock, BrasilHost, Onyx).
   - Às vezes uma grade inteira de produtos que a câmera atravessa.
3. **Prova social do Discord.**
   - O canal de feedbacks rolando, com notas "10/10" e comentários (Snoopy BUX, Yuzu, Return Stock).
   - Canais de atendimento e tickets mostrados de verdade (jpstore, bs_system).
4. **O momento "Pix enviado".** Um comprovante ou a tela de pagamento aprovado com check verde (lofypay, Ease, COMP_FINAL). É o "deu certo" do vídeo.
5. **Objetos 3D com brilho no lugar de texto.** Saco de dinheiro, ampulheta, escudo com check, carteira, cartão (hidespay, ereemby, Sprint).
6. **Logo em 3D com volume.** Letras grossas, cromadas ou neon, que entram girando e voltam no fim (SCALE KEYS, STOCK, MEGA BLOX, SHB, RLK, VKS).
7. **Cupom e preço como golpe.** "cupom: hexa26", "por apenas", "DE R$ 40,00", "R$ 34". O preço entra numa batida forte, às vezes riscado.
8. **Jogo de fundo, desfocado.** Valorant, CS, Rocket League, GTA/FiveM e Roblox atrás do texto ou do produto.
9. **Uma cor de destaque por marca, sempre neon.** Roxo (Nocturn, lofypay, Snoopy), vermelho (rlkcheats, guit, Midia Apps, VKS), verde (megablox, VKS Otimizar), azul (scalekeys, BrasilHost).
10. **Chamada final curta.** Link do Discord ou do site escrito na tela, "Link na bio", ou um botão "Saiba mais"/"Comprar agora" que um cursor clica.

## 5. Como aplicar nos próximos vídeos da Rei Dos Nitros
1. **Anúncios de 15–20 s, um produto por vídeo.** Exemplo: Nitro 3 meses por R$ 17,99. Roteiro: gancho de dor, a interface real com o preço, o momento "pagamento confirmado" (da própria loja, como no tutorial), um cupom real se houver, logo e o convite do Discord.
2. **Mural de feedbacks.** Com uma gravação ou captura do canal de avaliações do Discord da Rei Dos Nitros, dá para fazer o trecho de prova social, com as mensagens reais rolando e algumas aproximando. Nada inventado.
3. **Logo 3D da marca.** Dá para modelar o "Rei Dos Nitros" com volume e brilho verde no próprio vídeo (o hero3d da skill) para abrir e fechar os anúncios.
4. **Voz:**
   - masculina jovem para anúncio de produto (João Pedro ou Marcio);
   - Fernanda para explicação e tutorial;
   - antes de gerar, um teste curto das duas para vocês escolherem.
5. **Volume:** -14 LUFS continua o certo para Reels, TikTok e Shorts (as plataformas abaixam o que passa disso). Muitos desses vídeos estão mais baixos, entre -18 e -23.

## 6. Pontos de atenção
- **Concorrentes:** várias são lojas do mesmo nicho (Roblox, skins, chaves). Não copiar frase, cupom, nome, logo ou sequência de ninguém.
- **Jogo de fundo:** imagem de jogo tem dono. Para anúncio pago, o mais seguro é usar a própria interface da loja, imagens dos produtos que vocês já usam no site e cenas feitas no vídeo.
- **Números e feedbacks:** só os reais da loja (preço, estoque, avaliações do canal). Nunca comprovante ou avaliação inventados.
- **Regras da skill que essas referências quebram:** links e "@" no canto, contadores e muitas frases soltas. Como no primeiro estudo, uso com moderação e aviso no NOTE de cada vídeo.
