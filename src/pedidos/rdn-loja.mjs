/* Rei dos Nitros: ligação do bot central com o serviço de pedidos da loja. Node 18+, sem dependências.
   Uso completo em CONTRATO-BOT.md. Nada aqui posta no Discord: o bot decide o canal e envia. */
import crypto from 'node:crypto';

const chave = s => s.startsWith('whsec_') ? Buffer.from(s.slice(6), 'base64') : Buffer.from(s, 'utf8');
export function assinar(segredo, id, momento, conteudo) { return 'v1,' + crypto.createHmac('sha256', chave(segredo)).update(`${id}.${momento}.${conteudo}`).digest('base64'); }

/** Confere a assinatura e devolve o evento. Lança erro se for falso, alterado ou velho (5 min). "corpo" é o texto recebido, sem alterar. */
export function verificar(corpo, cabecalhos, segredo, agora = Math.floor(Date.now() / 1000)) {
  const h = k => String(cabecalhos[k] ?? cabecalhos.get?.(k) ?? ''), id = h('webhook-id'), ts = h('webhook-timestamp');
  if (!id || !/^\d+$/.test(ts) || Math.abs(agora - Number(ts)) > 300) throw new Error('assinatura ausente ou vencida');
  const certa = Buffer.from(assinar(segredo, id, ts, corpo));
  if (!h('webhook-signature').split(' ').some(a => { const b = Buffer.from(a); return b.length === certa.length && crypto.timingSafeEqual(b, certa); })) throw new Error('assinatura inválida');
  const e = JSON.parse(corpo); if (e.id !== id) throw new Error('evento trocado'); return e;
}

/** Receptor HTTP pronto (http.createServer ou app.post do Express, ANTES de express.json()).
    banco.registrar(evento) deve gravar o evento e devolver false se o id já existia. aoReceber roda depois da resposta. */
export function receptor({ segredo, registrar, aoReceber, aoErro = console.error }) {
  return async (req, res) => {
    const fim = (st, t) => { res.statusCode = st; res.end(t); };
    try {
      if (req.method !== 'POST') return fim(405, ''); const partes = []; let n = 0;
      for await (const c of req) { n += c.length; if (n > 262144) return fim(413, ''); partes.push(c); }
      let e; try { e = verificar(Buffer.concat(partes).toString('utf8'), req.headers, segredo); } catch (x) { return fim(401, 'assinatura'); }
      const novo = await registrar(e); fim(200, 'ok'); // só responde 200 depois de gravar: se cair antes, a loja reenvia
      if (novo !== false) await aoReceber(e);
    } catch (x) { aoErro(x); if (!res.writableEnded) fim(500, ''); }
  };
}

/** Canal de cada evento: 'robux', 'gamepass', 'roleta', 'raspadinha' ou 'entregas'. null = só registrar, sem mensagem. */
export function canalDo(e) {
  if (e.tipo.endsWith('_PURCHASE_CREATED')) return e.pedido.pagamento === 'nao_localizado' ? e.categoria : null; // ainda não foi pago
  if (e.tipo.endsWith('_PAYMENT_APPROVED') || e.tipo.endsWith('_RESULT_GENERATED')) return e.categoria;
  if (e.pedido.status === 'cancelado' && ['expirado', 'cancelado', 'pendente'].includes(e.pedido.pagamento)) return null; // desistiu antes de pagar
  return 'entregas';
}

const COR = { roxo: 0x984AF6, amarelo: 0xFBD920, verde: 0x2FBF71, vermelho: 0xF05252 };
const limpo = (v, n = 300) => v == null || v === '' ? 'Não informado' : String(v).replace(/([\\`*_~|>\[\]()#])/g, '\\$1').replace(/@(everyone|here)/g, '@\u200b$1').slice(0, n);
const data = v => v ? `<t:${Math.floor(Date.parse(v) / 1000)}:f>` : 'Não informado';
/** Embed do evento (a chave Pix aparece sempre mascarada; a completa fica em e.pix.chave: não registre em log nem canal público), no modelo pedido pela loja. Envie com allowedMentions: { parse: [] }. */
export function embedDo(e) {
  const p = e.pedido, c = e.cliente, linha = '━━━━━━━━━━━━━━━━━━━━', F = (name, value) => ({ name, value, inline: false });
  const pago = e.tipo.endsWith('_PAYMENT_APPROVED'), rasp = e.categoria === 'raspadinha', res = e.tipo.endsWith('_RESULT_GENERATED'), entrega = !pago && !res && !e.tipo.endsWith('_PURCHASE_CREATED');
  const titulo = e.tipo === 'GAMEPASS_TICKET_OPENED' ? '🎫 TICKET ABERTO: GAMEPASS' : entrega ? '📦 ATUALIZAÇÃO DE ENTREGA' : res ? '🏆 RESULTADO: ' + (rasp ? 'RASPADINHA PIX' : 'ROLETA ROBUX') : { robux: '🪙 NOVO PEDIDO: ROBUX', gamepass: '🎮 NOVO PEDIDO: GAMEPASS ROBLOX', roleta: '🎰 NOVA PARTICIPAÇÃO: ROLETA ROBUX', raspadinha: '🎫 NOVA COMPRA: RASPADINHA PIX' }[e.categoria];
  const campos = [F('👤 CLIENTE', [c.discord_id ? `<@${c.discord_id}>` : '', c.nome ? limpo(c.nome, 80) : '', c.email_mascarado ? limpo(c.email_mascarado, 80) : ''].filter(Boolean).join('\n') || 'Não informado'),
    rasp ? F('🔑 CHAVE PIX', e.pix.mascarada ? limpo(e.pix.mascarada, 90) + ` (${{ cpf: 'CPF', cnpj: 'CNPJ', celular: 'celular', email: 'e-mail', aleatoria: 'chave aleatória' }[e.pix.tipo] || 'Pix'})` : 'Não informada: peça ao cliente no ticket') : F('🎮 USUÁRIO ROBLOX', e.roblox.usuario ? '@' + limpo(e.roblox.usuario, 40) + (e.roblox.id ? ` ([perfil](https://www.roblox.com/users/${encodeURIComponent(e.roblox.id)}/profile))` : ' (não conferido)') : 'Não informado')];
  if (e.categoria === 'gamepass') { const g = e.gamepass, seguro = /^https:\/\/(www\.)?roblox\.com\/[^\s<>()]+$/i.test(g.link || ''); campos.push(F('🕹️ JOGO', limpo(g.jogo)), F('🎟️ GAMEPASS', [g.nome ? limpo(g.nome) : '', seguro ? g.link : g.link ? limpo(g.link) + ' (link fora do Roblox: não abra)' : ''].filter(Boolean).join('\n') || 'Não informado')); if (g.observacoes) campos.push(F('📝 OBSERVAÇÕES', limpo(g.observacoes, 500))); }
  if (e.categoria === 'robux') campos.push(F('🪙 PRODUTO', limpo(e.produto.nome) + (e.produto.quantidade > 1 ? ` (${e.produto.quantidade} unidades)` : '')));
  if (e.categoria === 'roleta') campos.push(F('🎟️ PARTICIPAÇÃO', '#' + p.numero + (e.roleta.codigo_final ? ` (código final ${e.roleta.codigo_final})` : '')));
  if (rasp) campos.push(F('🎟️ CÓDIGO', e.raspadinha.codigo_id ? `final ${e.raspadinha.codigo_final} · id \`${e.raspadinha.codigo_id}\`` : 'Ainda não entregue'));
  campos.push(F('💰 VALOR PAGO', p.pagamento === 'nao_localizado' ? 'Pedido não localizado: confira o código antes de entregar' : e.valor.texto || 'Não informado'));
  if (e.categoria === 'roleta') { const r = e.roleta.resultado_robux; campos.push(F('🏆 RESULTADO', r == null ? 'Aguardando o giro' : r.toLocaleString('pt-BR') + ' Robux')); if (r != null) campos.push(F('🎁 PRÊMIO', r.toLocaleString('pt-BR') + ' Robux para @' + limpo(e.roblox.usuario, 40))); }
  if (rasp) campos.push(F('🏆 PRÊMIO', e.raspadinha.premio_texto ? e.raspadinha.premio_texto + ' no Pix' : 'Aguardando raspar'));
  campos.push(F('🆔 PEDIDO', '#' + p.numero + (p.id_loja ? `\n\`${p.id_loja}\`` : '')), F('📅 DATA', data(entrega ? e.criado_em : p.pago_em || p.criado_em)));
  if (e.atendimento.atendente_id) campos.push(F('🧑‍💼 ATENDENTE', `<@${e.atendimento.atendente_id}>`)); if (e.atendimento.comprovante) campos.push(F('🧾 COMPROVANTE', limpo(e.atendimento.comprovante)));
  campos.push(F('📌 STATUS', limpo(p.status_texto)));
  return { title: (e.teste ? '🧪 TESTE · ' : '') + titulo, description: linha, color: /reembolsado|cancelado/.test(p.status) || p.pagamento === 'nao_localizado' ? COR.vermelho : /entregue$/.test(p.status) ? COR.verde : res ? COR.amarelo : COR.roxo, fields: campos, footer: { text: 'Rei dos Nitros' }, timestamp: e.criado_em };
}

/** Chamadas do bot para a loja. Erros vêm com .codigo (ex.: 'precisa_vincular') e .message pronta para mostrar. */
export class LojaRoblox {
  constructor({ url, segredo }) { this.url = url.replace(/\/+$/, ''); this.segredo = segredo; }
  async #pede(metodo, rota, dados) {
    let caminho = '/v1/bot/' + rota, corpo = ''; if (metodo === 'GET') { const q = new URLSearchParams(Object.entries(dados || {}).filter(x => x[1] != null)).toString(); if (q) caminho += '?' + q; } else corpo = JSON.stringify(dados || {});
    const id = 'bot_' + crypto.randomUUID(); // o mesmo id em todas as tentativas: a loja não repete a ação
    for (let i = 0; ; i++) {
      const ts = String(Math.floor(Date.now() / 1000)); let r, d;
      try { r = await fetch(this.url + caminho, { method: metodo, body: metodo === 'GET' ? undefined : corpo, headers: { 'content-type': 'application/json', 'webhook-id': id, 'webhook-timestamp': ts, 'webhook-signature': assinar(this.segredo, id, ts, `${metodo} ${caminho}\n${corpo}`) }, signal: AbortSignal.timeout(10000) }); d = await r.json(); }
      catch (x) { if (i < 2) { await new Promise(k => setTimeout(k, 800 * (i + 1))); continue; } throw Object.assign(new Error('A loja não respondeu. Tente de novo.'), { codigo: 'rede' }); }
      if (r.ok) return d; if (r.status >= 500 && i < 2) { await new Promise(k => setTimeout(k, 800 * (i + 1))); continue; } throw Object.assign(new Error(d.mensagem || 'Erro ' + r.status), { codigo: d.erro, status: r.status });
    }
  }
  saude() { return this.#pede('GET', 'saude'); }
  pedidos(filtro) { return this.#pede('GET', 'pedidos', filtro).then(r => r.pedidos); }
  pedido(numero) { return this.#pede('GET', 'pedido', { numero }).then(r => r.pedidos); }
  vincular(numero, email, discord_id) { return this.#pede('POST', 'vincular', { numero, email, discord_id }).then(r => r.pedidos); }
  ticket(numero, ticket_id, discord_id) { return this.#pede('POST', 'ticket', { numero, ticket_id, discord_id }).then(r => r.pedido); }
  status(numero, status, atendente, { nota, comprovante } = {}) { return this.#pede('POST', 'status', { numero, status, atendente, nota, comprovante }).then(r => r.pedido); }
  /** Chave Pix completa, para mostrar só ao atendente (resposta efêmera). Com "chave", corrige. */
  pix(numero, atendente, chave) { return this.#pede('POST', 'pix', { numero, atendente, chave }); }
  eventos(limite) { return this.#pede('GET', 'eventos', { limite }).then(r => r.eventos); }
  confirmar(ids) { return this.#pede('POST', 'eventos/confirmar', { ids }); }
  reenviar() { return this.#pede('POST', 'eventos/reenviar'); }
  teste(categoria, entrega = false) { return this.#pede('POST', 'teste', { categoria, entrega }); }
}
