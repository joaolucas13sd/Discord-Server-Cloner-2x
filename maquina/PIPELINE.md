# Máquina de vídeos: Rei Dos Nitros

Rotina que cada sessão agendada segue, do começo ao fim, sem perguntar nada a ninguém. São 3 vídeos por dia, prontos às 13:00, 17:00 e 20:30 (horário de Brasília). Tudo em PT-BR.

## 0. Preparar (2 min)
```bash
cd <raiz do repositório>
git fetch origin claude/motionmaxxing-skill-setup-4zo8os && git checkout claude/motionmaxxing-skill-setup-4zo8os && git pull --ff-only
bash maquina/setup.sh && export CHROME_PATH=/tmp/chrome-ns
python3 maquina/catalogo.py        # preços REAIS do dia (API v2 da Ereemby; a chave vem do proxy)
```
- Leia `maquina/historico.md` e escolha o **nicho que está há mais tempo sem vídeo** na lista abaixo.
- Não repita produto nem gancho dos últimos 6 vídeos.
- Leia `maquina/taste/verdicts.md`: é o gosto deste cliente.

| Nicho | Produtos reais no catálogo |
|---|---|
| Filmes e séries | Netflix, Hbo Max, Disney, Prime Video, Crunchyroll |
| Assinaturas de streaming | YouTube Premium, Spotify, Combo Assinaturas, Canva Pro |
| Jogos da Steam | Jogos Steam, Steam Key |
| Contas de jogos | Xbox Gamepass, Ps Plus, Minecraft, Conta Ubsoft |
| Otimização avançada | Otimização Avançada |
| Sensi Premium (Free Fire) | Sensi Premium |
| Engajamento social | Engajamento Social |
| Discord | Discord Nitro, Impulsos Servidor, Decorações de Perfil |

**Nunca entram:**
- Métodos Privados ("Método …", Internet Ilimitada);
- Conteúdo +18;
- Prêmios Surpresa (raspadinha, roleta);
- produtos com "teste" no nome.

## 1. Pesquisa de referências virais (20 min)
1. Busque com a ferramenta **WebSearch** (`allowed_domains: ["tiktok.com"]`) páginas `tiktok.com/discover/...` e `/video/...` do nicho escolhido.
   - Faça 3 a 5 buscas, variando os termos: produto + "barato", "como assinar", "vale a pena", "promoção", nicho + "viral".
   - Use termos em PT-BR e em espanhol.
2. Junte os links de vídeo das páginas de descoberta com `node maquina/descobrir.cjs <url1> <url2> ... | sort -u > maquina/refs/<data>_<hora>/urls.txt`.
   - Acrescente os links `/video/` que a busca já trouxe.
   - Meta: 30 ou mais vídeos.
3. Rode `BAIXAR=3 python3 maquina/pesquisa.py maquina/refs/<data>_<hora> maquina/refs/<data>_<hora>/urls.txt`.
   - O script lê views, comentários e curtidas, dá a nota e baixa os 3 melhores.
   - Os downloads são só estudo, de terceiros: ficam fora do git (`maquina/refs/` está no `.gitignore`).
   - O YouTube bloqueia download na nuvem ("sign in to confirm you're not a bot"); não insista.

## 2. Transcrever e desmontar (15 min)
1. Transcreva palavra por palavra: `python3 maquina/transcreve.py maquina/refs/.../ref_<id>.mp4`.
2. Para cada uma das 3 referências, anote no NOTE:
   - o gancho (0–2 s);
   - a promessa;
   - a prova;
   - a oferta (preço/cupom);
   - a chamada;
   - os tempos de cada parte e o que a imagem faz em cada fala.
3. Escreva um **roteiro novo**, nunca uma cópia de frase:
   - **gancho forte nos 2 primeiros segundos** (dor ou curiosidade, falado e escrito ao mesmo tempo);
   - **no máximo 20 s de vídeo, do primeiro quadro ao último** (regra do cliente): narração de até ~18 s, 40–50 palavras; se a narração passar de 18 s, corte palavras e gere de novo, nunca acelere a voz além de 1,07×;
   - só preços e fatos do `catalogo.json` (preço do dia, variantes reais), sem número inventado;
   - fecha com "Rei Dos Nitros" e a chamada para a loja.

## 3. Narração (5 min)
Voz e modelo da ElevenLabs (`creative_generate_speech`, `model_id` `eleven_v4`, `generations_count` 1):

| Tipo de vídeo | Voz | voice_id |
|---|---|---|
| anúncio de produto (padrão) | João Pedro | `7u8qsX4HQsSHJ0f8xsQZ` |
| alternativa para anúncio | Marcio – Viral Hook Narrator | `plASsyS7JE6GCAvx9uIc` |
| explicação ou tutorial | Fernanda – Natural Conversational | `KHmfNHtEjHhLK9eER20w` |

- São as vozes da biblioteca mais parecidas com as das referências estudadas (ver `estudo/`).
- Nunca clonar a voz de ninguém e nunca usar a voz "Neymar".
- Baixe o mp3 com `curl` da `content_url` e transcreva com `maquina/transcreve.py` para ter o tempo de cada palavra.
- **Sessão agendada sem o conector da ElevenLabs** (sem as ferramentas `mcp__ElevenLabs__*`): use a API direto. A chave fica salva no ambiente e o proxy a coloca sozinho no cabeçalho `xi-api-key`; mande um valor qualquer, nunca a chave de verdade:
  ```bash
  python3 -c "import json;print(json.dumps({'text':open('videos/<pasta>/audio/vo.txt').read().strip(),'model_id':'eleven_v3'}))" > /tmp/tts.json
  curl -sf -X POST "https://api.elevenlabs.io/v1/text-to-speech/7u8qsX4HQsSHJ0f8xsQZ?output_format=mp3_44100_128" \
    -H "xi-api-key: dummy" -H "Content-Type: application/json" --data @/tmp/tts.json -o videos/<pasta>/audio/vo.mp3
  ```
  - Se `eleven_v3` for recusado, use `eleven_multilingual_v2`.
  - Se der 401/403, a chave não está salva no ambiente: registre no `historico.md` e pare (sem narração inventada).
  - Uma chamada por vídeo; nunca repita para "tentar de novo" sem ler o erro (cada chamada gasta créditos).

## 4. Cenas em 3D e legendas palavra por palavra (45 min)
1. Parta do molde: siga `maquina/molde/LEIA.md`.
   - O molde tem palco 3D (cartões dos produtos girando com perspectiva, fundo com cartões em profundidade e chão em grade), preço "por" e "antes" riscado, legenda palavra por palavra e o logo final.
   - O primeiro vídeo feito com ele é `videos/2026-11-29_1700_streaming/`.
2. A legenda sai da narração: `python3 maquina/transcreve.py videos/<pasta>/audio/vo.mp3 && python3 maquina/caps.py videos/<pasta>`.
3. Imagens do produto: as do `catalogo.json` (`imagens[0].url`). Baixe com `curl` para `assets/`.
4. Legendas:
   - cada palavra acende no quadro em que é dita, 0–2 quadros antes;
   - palavra-chave (preço, produto) na cor da marca `#FF422A`.
5. **Identidade nova (desde 29/11):**
   - cores: laranja-vermelho `#FF422A`, branco `#FFFFFF` e preto `#000000`; fundo preto com brilho laranja subindo do chão e botões em pílula com degradê laranja;
   - fonte: **Montserrat** 900/800 (a sans geométrica pesada dos vídeos de referência), em `comofunciona/assets/fonts/`; a Baloo 2 não é mais usada;
   - emojis 3D recortados (sem marca d'água) em `sneakpeek/assets/emoji/`: use os que combinarem com a fala.
   - **vídeos de fundo branco** (estilo da referência Aurora, pedido em 10/12): use os ícones "disco branco" de `maquina/icones/png/` (69 ícones, ver `maquina/icones/LEIA.md`).

## 5. Som (10 min)
`cd videos/<pasta>/audio && python3 mix.py` (copiado do molde, com os tempos do vídeo):
- narração na frente;
- música (`comofunciona/audio/funk2.mp3` ou `preview/audio/v2/funk1..4.mp3`, alternando) abaixando 10 dB sob a voz;
- efeitos de `comofunciona/audio/` em cada entrada e golpe;
- -14 LUFS e pico real ≤ -1,5 dBFS.

## 6. Render e conferência quadro a quadro (30 min)
```bash
SK=~/.claude/skills/motionmaxxing
node $SK/scripts/render.mjs videos/<pasta>/index.html videos/<pasta>/draft.mp4 --scale 0.5 --audio videos/<pasta>/audio/mix.wav
python3 $SK/scripts/look.py videos/<pasta>/draft.mp4 --out videos/<pasta>/look --expect <s> --expect-audio
node $SK/scripts/lint.mjs videos/<pasta>/index.html
```
1. Abra `look/sheet.jpg` e descreva cada quadro em uma frase.
2. Confira se cada legenda está na palavra certa e se nenhum texto sai da tela.
3. Corrija e renderize de novo.
4. Final: `--shutter 180 --subframes 8 --grain 0.03`, depois `look.py --expect-audio` no `final.mp4`.
5. G0, G2, G3 e G5 têm que passar, e a duração do `final.mp4` tem que ser **≤ 20,0 s** (`ffprobe`); se passar, encurte o fim ou o roteiro.
6. Lint: o "antes R$ X" vai **embaixo** do preço novo (em cima, o lint acusa C7).
7. Escreva o `NOTE.md`: referências (URL, views, comentários), estrutura desmontada, roteiro, voz, números dos gates e o que é real.

## 7. Entregar
1. Acrescente uma linha em `maquina/historico.md`: data, hora, nicho, produto, gancho, voz, duração e link da pasta.
2. Commit e push para a branch `claude/motionmaxxing-skill-setup-4zo8os`.
   - As mensagens de commit terminam com as linhas de atribuição que a sessão indicar.
   - Nada de identificador de modelo em commit ou arquivo.
3. Termine com um resumo curto em PT-BR: nicho, produto, gancho, duração, gates, pasta.

## Regras fixas
- Preço, estoque, avaliações e comprovantes: só os reais.
- Nada de print, frase, logo ou cupom de concorrente.
- As referências baixadas são estudo; nenhum trecho delas entra no vídeo.
- Imagens de jogos e serviços: só as que já estão no catálogo da loja.
- Se um passo falhar (rede, créditos, API), registre no `historico.md` e entregue o que der, explicando o que faltou. Nada de resultado inventado.
