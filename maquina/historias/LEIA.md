# Histórias animadas (formato "a dor do cliente")

Estrutura que o cliente pediu: **personagem + hábito + dor → a Rei Dos Nitros chega → a vida dele melhora**.

**Regras do cliente para histórias:** até **35 s** (as propagandas comuns continuam com 20 s) e **música calma**, nada de funk agitado — **mas a história NÃO pode ser lenta**: algo novo na tela a cada ~1 s, abrir no meio do problema, gancho aberto, dor em 3 degraus com piada, virada, fecho com callback. Ver `roteiros.md`. Trilha a ~96 BPM com batida desde o início (`trilha.py ... 96 1`).

(A versão a 80 BPM de 30/11, com frases paradas para leitura, foi rejeitada por ser lenta.)

1. Apresenta o personagem pelo nome ("Esse é o Mirosvaldo.") — ele entra andando e acena.
2. O hábito e o desejo ("Ele só queria…").
3. A dor, com um preço ou um bloqueio real ("Mas o Nitro custa R$ 24,99 por mês.").
4. A virada: "a Rei Dos Nitros chegou!" — clarão e a coroa cai na cabeça dele.
5. A solução com o preço real do catálogo e a dor desfeita (o perfil se completa, o lanche volta).
6. "Rei Dos Nitros" + pílula com o produto e o preço.

- Personagem: `personagem.js` (SVG original, articulado). `Personagem.criar('#onde', {id, pele, cabelo, roupa, calca, estilo: 'curto'|'longo'})`, depois `andar`, `acenar`, `cara('feliz'|'triste'|'susto'|'neutro')`, `pular`, `amassar`, `suar`, `coroa`, `piscar`, `olhar` e no fim `montar(M, duração)`.
- No SVG o GSAP ignora o `transform-origin` do CSS: os pivôs ficam no `montar` (já resolvido).
- Exemplos: `videos/2026-11-30_historia_nitro/` (Mirosvaldo) e `videos/2026-11-30_historia_streaming/` (Jéssica).
- Trilha: `python3 maquina/historias/trilha.py videos/<pasta>/audio/trilha.wav <duração> <batida da virada>`: lo-fi original a 80 BPM, triste (menor, sem bateria) até a virada e alegre (maior, bateria leve) depois, com um respiro subindo e um sino na virada.
- Som: `audio/som.json` com `"bpm": 80, "musica": "trilha.wav", "sfx_ganho": 0.7` e `python3 maquina/mix_batida.py videos/<pasta>`.
- Sem narração, o texto grande é o narrador. Com créditos, a narração entra no lugar e o texto vira legenda.
