# NOTE: "Ganhe dinheiro com a sua comunidade" (programa de afiliados)

**Versão 2 (10/12), a pedido do cliente:** fundo branco no estilo do vídeo de referência da Aurora Store, com o roxo trocado pelo `#FF422A` do site e os ícones claros enviados pelo cliente.
- A narração é a mesma.
- A narração escrita aparece no centro, frase por frase, com a palavra-chave numa pílula laranja (em vez de legenda embaixo).
- Os 3 passos viram pílulas com ícone que o cursor clica.
- Os celulares em 3D mostram as telas reais.
- O fim mostra a coroa num disco, com um arco desenhado em volta.
- Ícones recortados do fundo (`assets/ic/`): aperto de mão, carrinho, e-mail, certificado, link, Instagram e monitor. A leva com marca d'água "VectorStock" ficou de fora.
- No celular da tela "Como vender", a parte de baixo ("Onde divulgar") fica coberta, como o cliente pediu antes.
- Gates da v2: G0 PASS (19,80 s, 594 quadros, áudio), G2 PASS, G3 PASS (repouso 0,57 s, último plano 12%), G5 PASS (o lint acusou C7, "você ganha" pequeno em cima do "20%"; corrigido: o "você ganha" sai quando o 20% cai). Ritmo: 24 planos, um a cada 0,83 s. Movimento 1,3/255.

**Ajustes da v2 (feedback do cliente: "melhore o posicionamento das palavras; o celular deve ser mais realista; a marcação está incorreta"):**
- **Celular:** usa o quadro inteiro da gravação (barra de status 17:51 e barra de navegação reais do Android), num aparelho com câmera furada, botões laterais, borda metálica e reflexo, com menos inclinação. O título "Onde divulgar" no pé da tela está borrado.
- **Marcação:** a tela não rola mais por baixo das caixas (era isso que as deslocava). As caixas foram medidas de novo no quadro inteiro: "20%", "O saque é pelo Pix", passo 1 e passo 2.
- **Pílulas dos passos:** ícone de 122 px com respiro, "PASSO N" e o título alinhados à direita do ícone; o cursor clica no fim da pílula, sem cobrir o texto.

---
_Abaixo, a versão 1 (fundo escuro):_

`final.mp4`: 1080×1920, 30 fps, **19,8 s** (limite: 20 s), narrado. Fonte: `index.html`; som: `cd audio && python3 mix.py`.

## Roteiro (pedido do cliente) — voz Fernanda (ElevenLabs eleven_v4, 279 créditos, 18,3 s)
Voz feminina, como as 4 referências do estudo 3 (`estudo/ESTUDO_REFERENCIAS_3.md`).

| Voz (s) | Fala | Tela |
|---|---|---|
| 0,0 | "Você tem uma comunidade e quer ganhar dinheiro com ela?" | 12 avatares (ilustração) formam a comunidade; em "dinheiro" chovem notas e moedas; "dinheiro" numa pílula laranja |
| 3,4 | "Na Rei Dos Nitros, você ganha vinte por cento de cada venda." | a tela real "Indique a Rei dos Nitros e ganhe 20% de cada venda" entra em 3D; "20%" acende; depois "O saque é pelo Pix" |
| 7,2 | "É simples: entra na sua conta, vira afiliado e escolhe o código do seu link." | a tela real "Como vender e ganhar comissão": passo 1 acende em "entra", passo 2 em "vira afiliado", e "escolha o código do seu link" em "escolhe o código" |
| 12,6 | "Depois, fixa o link num canal no topo do servidor, com um texto curto." | um servidor desenhado: o canal "📌 ofertas" aparece e sobe para o topo em "topo"; o texto curto é digitado e publicado com "seu link de afiliado"; a mensagem é fixada |
| 17,2 | "E saca no Pix." | "Rei Dos Nitros" e a pílula "20% por venda · saque no Pix" |

## O que é real e o que é ilustração
- **Real (gravações do site de 29/11):**
  - "Indique a Rei dos Nitros e ganhe 20% de cada venda… O saque é pelo Pix";
  - os 3 passos de "Como vender e ganhar comissão" ("Entre na sua conta", "Vire afiliado: na Área do afiliado, escolha o código do seu link").
- **Ilustração:**
  - os avatares da comunidade (sem número de membros inventado);
  - o servidor desenhado (genérico, não é a tela do Discord);
  - a mensagem de exemplo e o "seu link de afiliado" (sem endereço real, enquanto o domínio da loja não for confirmado).
- **O guia "Onde divulgar" da loja não aparece:** o cliente pediu antes para não mostrar.

## Gates
| Gate | Resultado |
|---|---|
| G0 | PASS (19,80 s, 594 quadros, áudio) |
| G2 | PASS |
| G3 | PASS (repouso 1,10 s; último plano 12%) |
| G5 | PASS |
| G1/G4 | por olho |
| Ritmo | 30 planos, um a cada 0,66 s |
| Movimento | 1,9/255 |
| Áudio | -14,1 LUFS, pico -3,5 dBFS; funk 1 baixo sob a voz e diminuindo no fim |
