# Molde de anúncio (produto + preço, 3D, legenda palavra por palavra)

1. `cp -r maquina/molde videos/<data>_<hora>_<nicho>` e copie `comofunciona/assets/logo.jpg` para `assets/`.
2. Imagens dos produtos: baixe a 1ª imagem de cada produto do `maquina/catalogo.json` para `assets/<id>.png`.
3. Narração em `audio/vo.mp3`. Depois:
   - `python3 maquina/transcreve.py videos/<pasta>/audio/vo.mp3`;
   - `python3 maquina/caps.py videos/<pasta>`.
4. No `index.html`, edite **só o bloco "DADOS DO VÍDEO"**:
   - `DUR`: fim da fala + 1 s, **no máximo 20 s** (regra do cliente);
   - `FIX`: maiúsculas e correções da transcrição;
   - `HOT`: palavras em verde;
   - `P`: id da imagem, segundo em que o produto é dito, preço "antes" e "por" do catálogo, segundo em que o preço é dito;
   - `T_END` ("Rei" do final) e `T_BIO`.
   - O gancho usa o 1º produto: o cartão vira na palavra do gancho (ajuste os tempos 0,6 / 1,08 / 2,68 s no `build()` e o texto de `#hookp`).
   - Se a estrutura do roteiro for outra, mude as cenas: o molde é um ponto de partida, não uma regra.
5. Em `audio/mix.py`, copie os mesmos tempos (`P_AT`, `P_PT`, `T_END`, `T_BIO`, `DUR`) e troque a música (alternar entre funk1..4 de `preview/audio/v2/`).
6. Render, gates e NOTE: ver `maquina/PIPELINE.md`.
