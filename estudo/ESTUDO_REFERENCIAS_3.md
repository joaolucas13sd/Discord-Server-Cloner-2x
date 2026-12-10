# Estudo 3: 4 anúncios de lojas de jogos (10/12)

Continuação de `ESTUDO_REFERENCIAS.md` e `ESTUDO_REFERENCIAS_2.md`. São 4 vídeos de lojas do mesmo mercado da Rei Dos Nitros:
- Emporium Bux (chaves Steam);
- Aurora Store (gift cards da Riot);
- Blox Realm (Blox Fruits, campanha de Natal);
- Mega Buxx (Blox Fruits, campanha de Natal).

Como antes, ficam aqui só a análise e os números. Nenhum quadro, frase, cupom ou logo deles entra nos nossos vídeos.

Ferramentas:
- `ferramentas/study.py` com `CROP=scale=864:1536` (cortes, movimento, brilho, cor, volume, BPM);
- transcrição local (`maquina/transcreve.py`);
- tom da voz por autocorrelação nas palavras transcritas.

Números brutos: `metricas3.jsonl`.

## 1. Números (medidos)
| Vídeo | Duração | Planos (média) | Movimento | Fundo | Volume | Andamento | Voz |
|---|---|---|---|---|---|---|---|
| Emporium Bux (Steam) | 33,0 s | 3,3 s | 2,3/255 | claro (lavanda) | -17,2 LUFS | 148 BPM | feminina, ~211 Hz, **3,6 palavras/s** |
| Aurora Store (Riot) | 34,2 s | 3,4 s | 3,7/255 | escuro (roxo) | -17,9 LUFS | 108 BPM | feminina, ~258 Hz, 3,3 palavras/s |
| Blox Realm (Natal) | 27,9 s | **1,6 s** | 3,8/255 | claro + vermelho | -18,2 LUFS | 152 BPM | feminina, ~276 Hz, 3,0 palavras/s |
| Mega Buxx (Natal) | 41,5 s | 4,2 s | 3,3/255 | claro + turquesa | -17,5 LUFS | 148 BPM | feminina, ~254 Hz, 2,6 palavras/s |

- **As 4 narrações são femininas,** limpas e com cara de locução de estúdio. No estudo 2, a maioria das vozes era masculina.
- **Poucos cortes secos** (planos de 1,6 a 4,2 s), mas **nada fica parado**: o texto troca a cada frase falada, e o movimento é contínuo dentro do plano. O vídeo não depende de corte para ter ritmo.
- **Volume entre -17 e -18 LUFS,** mais baixo que os nossos -14 (mantemos -14, o padrão das redes).
- **Duração de 28 a 42 s,** mais longa que o nosso limite de 20 s para propaganda.

## 2. O roteiro é o mesmo nos 4 (esqueleto)
| Parte | Emporium | Aurora | Blox Realm | Mega Buxx |
|---|---|---|---|---|
| 1. Gancho de dor (pergunta) | "Cansado de pagar caro nos seus jogos favoritos?" | "Você ainda está pagando o preço cheio…?" | (data) "O Natal chegou… e quem ganha o presente é você!" | "Quer… economizar muito neste Natal?" |
| 2. A marca resolve | "Com a X, você pode…" | "Com a X, você joga mais e paga menos." | — | "o Natal da X chegou com ofertas imperdíveis" |
| 3. Variedade (lista) | grandes sucessos, títulos que você quis | skin no LoL, arsenal no Valorant, campeões no Wild Rift | contas raras, frutas, gamepasses | produtos natalinos, cestas, frutas, itens |
| 4. Confiança | "mais de 3 anos no mercado", suporte | — | compra segura, suporte, **"+20 mil avaliações"** | — |
| 5. Oferta | preços atrativos | gift card com desconto | **cupom NATAL5** | **até 75%** e **a partir de R$ 9,90** |
| 6. Como funciona | escolha, compre, ative na Steam | — | — | — |
| 7. Pergunta de fecho | "Por que gastar mais quando…?" | "Por que pagar mais se…?" | — | "Vai ficar de fora dessa?" |
| 8. Chamada | "Acesse agora [site]" | "Acesse agora…" + slogan | "Clica em Saiba Mais ou no link da bio" | "Acesse agora [site]…" |

## 3. O que se repete na imagem
1. **Texto que acompanha a voz, frase por frase.**
   - A frase falada aparece no centro, em fonte pequena a média, e troca na hora da próxima frase.
   - A palavra-chave vem em destaque: cor da marca, pílula colorida ou sublinhado ("preços", "economizar", "skin", "descontos").
   - É legenda e título ao mesmo tempo.
2. **Pedaços da própria loja recortados:** cartões de produto com preço riscado, a biblioteca Steam se enchendo, um celular com a loja e a busca com "Jogos encontrados".
3. **Cursor (mãozinha) clicando:** pílulas de jogo (LoL, Valorant, Wild Rift), "Ver jogos", "Copiar cupom", um botão de desconto que liga.
4. **Transição com a cor da marca enchendo a tela** (roxo, vermelho, turquesa), por onda ou círculo, para marcar a mudança de parte.
5. **Números que sobem:** "+19.335 → +20.000" avaliações, com 5 estrelas.
6. **Cupom como objeto:** cartão "CUPOM DE NATAL" e o botão "Copiar cupom" sendo clicado.
7. **Chamada com o endereço digitado numa barra de busca** ("Acesse agora" + o site sendo digitado + a seta). Aparece em 3 dos 4.
8. **Logo no fim com um arco desenhado em volta** e o site embaixo (3 dos 4).
9. **Data comemorativa:** gorro de Papai Noel no logo, caixa de presente e "ofertas de Natal". Aparece em 2 dos 4.
10. **Fundo claro na maioria** (3 de 4), com desfoque suave e a cor da marca só como destaque.

## 4. Como aplicar na Rei Dos Nitros
1. **Campanha de Natal, a de maior oportunidade.** Hoje é 10/12. Um vídeo "O Natal chegou na Rei Dos Nitros" com:
   - preços reais do catálogo;
   - um cupom de Natal **real** (precisa vir da loja: não invento cupom);
   - o gorro no logo e uma caixa de presente que abre e revela o produto.
2. **Roteiro "pergunta de dor → marca → variedade → confiança → oferta → pergunta → site".**
   - É o esqueleto dos 4, para propaganda.
   - Em 20 s cabe enxuto: dor (2 s), marca e variedade (5 s), confiança (3 s), oferta (5 s), pergunta e chamada (4 s).
3. **Confiança com número real:** quantas avaliações tem o canal de feedback do Discord? Esse número sobe na tela com as estrelas. Só com o número de verdade.
4. **Texto que acompanha a narração, frase por frase,** com a palavra-chave numa pílula `#FF422A`. É o próximo passo das nossas legendas.
5. **Transição com o laranja `#FF422A` enchendo a tela** entre as partes (como o vermelho da Blox Realm), mantendo o fundo preto da identidade.
6. **Cursor clicando no site real:** "Comprar agora", "Copiar cupom", as pílulas de categoria. Isso usa as gravações do site que vocês já mandaram.
7. **Voz feminina para esse formato.** Fernanda (já usada) ou uma voz feminina de vendas da biblioteca. Teste quando houver créditos.
8. **Chamada com o site digitado.** Qual endereço vocês querem mostrar? A loja aparece como `reidosnitros.com` nas imagens dos produtos e como `blast.erbystores.com` no navegador. Isso precisa ser confirmado.

## 5. Pontos de atenção
- **Concorrentes:** são lojas do mesmo nicho. Não usamos frase, cupom, slogan, sequência ou visual deles.
- **Números:** "+20 mil avaliações", "3 anos", "até 75%" são deles. Os nossos só entram se forem reais e comprovados.
- **Duração:** eles usam de 28 a 42 s, e o nosso limite de propaganda é 20 s. O mesmo esqueleto cabe se cada parte tiver uma frase só.
