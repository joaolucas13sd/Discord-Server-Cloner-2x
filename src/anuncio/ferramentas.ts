import { PermissionFlagsBits, type NewsChannel, type TextChannel } from 'discord.js';
import { declararFerramentas } from '../kiro/registro';
import { ErroDaFerramenta, FaltaSaber, type QuemPede, type Valores } from '../kiro/tipos';
import { registrarEvento, verMensagem } from '../logs/registrar';
import { registrarPermanente } from '../permanentes/registro';
import type { Rascunho } from '../tipos';
import { oUnico, procurarNaLista } from '../util/busca';
import { TIPOS_DE_CANAL, botaoLink, canalDeTexto, encurtar } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { rascunhoVazio } from './base';
import { enviarNoCanal } from './envio';
import { montarMensagem } from './mensagem';
import { pendencias } from './painel';

/** Uma mensagem simples do bot num canal, com o mesmo envio do /anúncio. Imagens, botões e menções ficam no /anúncio. */

function oCanal({ guild, member }: Pick<QuemPede, 'guild' | 'member'>, escrito: string): TextChannel | NewsChannel {
	const id = /^(?:<#)?(\d{17,20})>?$/.exec(escrito.trim())?.[1];
	const lista = [...guild.channels.cache.values()].filter((c): c is TextChannel | NewsChannel => (TIPOS_DE_CANAL as readonly number[]).includes(c.type) && c.permissionsFor(member).has(PermissionFlagsBits.ViewChannel));
	const achados = id ? lista.filter((c) => c.id === id) : procurarNaLista(lista, escrito.replace(/^#/, ''), (c) => [c.name]);
	const um = achados.length && (id || achados.length < lista.length || lista.length === 1) ? oUnico(achados, id ? achados[0].name : escrito, (c) => c.name) : null;
	if (um) return um;
	throw new FaltaSaber('canal', achados.length > 1 && achados.length < lista.length ? `Em qual destes canais? ${achados.slice(0, 8).map((c) => `<#${c.id}>`).join(' ')}` : 'Não achei esse canal entre os que você vê. Marque ele com #.');
}

function rascunhoDe(quem: Pick<QuemPede, 'guild' | 'member'>, v: Valores): { r: Rascunho; canal: TextChannel | NewsChannel } {
	const canal = oCanal(quem, v.canal);
	const r: Rascunho = { ...rascunhoVazio(), titulo: v.titulo ?? '', descricao: v.texto, canalId: canal.id };
	const [falta] = pendencias(r, quem.guild, quem.member);
	if (falta) throw new ErroDaFerramenta(`não dá para enviar ainda: falta ${falta}`);
	return { r, canal };
}

declararFerramentas('Anúncios', {
	id: 'enviar_mensagem',
	nome: 'Enviar uma mensagem no canal',
	paraQue: 'escreve e envia uma mensagem do bot num canal (aviso, novidade). Sem marcar ninguém, sem imagem nem botão: isso é no /anúncio',
	emoji: 'anuncio',
	categoria: 'alteracao',
	nivel: 2,
	funcao: 'anuncios',
	parametros: [
		{ nome: 'canal', oQue: 'o canal (nome ou menção)', obrigatorio: true, pergunta: 'Em qual canal?', max: 100 },
		{ nome: 'texto', oQue: 'a mensagem pronta, como vai aparecer', obrigatorio: true, pergunta: 'O que a mensagem deve dizer?', max: 1500, linhas: true },
		{ nome: 'titulo', oQue: 'um título curto', max: 100 },
	],
	mudanca(quem, valores) {
		const { r, canal } = rascunhoDe(quem, valores);
		return { titulo: 'Enviar uma mensagem no canal', linhas: [`**Canal:** ${canal}`, ...(r.titulo ? [`**Título:** ${r.titulo}`] : []), `**Mensagem:**\n${r.descricao}`, '-# Ninguém é marcado.'], botao: `Enviar em #${encurtar(canal.name, 60)}` };
	},
	async executar(quem, valores) {
		const { guild, member } = quem;
		const { r, canal } = rascunhoDe(quem, valores);
		try {
			const enviada = await enviarNoCanal(canalDeTexto(guild, canal.id)!, montarMensagem(r, { guild }));
			registrarPermanente(guild, { canalId: canal.id, mensagemId: enviada.id, nome: r.titulo ? `Anúncio: ${encurtar(r.titulo, 60)}` : undefined });
			void registrarEvento(guild, 'anuncios.enviado', { por: member.id, linhas: [['Onde', `${canal} · ${verMensagem(guild.id, canal.id, enviada.id)}`], ['Marcou', 'ninguém'], ['Por onde', 'pedido ao Kiro']] });
			return { resposta: `Enviei a mensagem em ${canal}.`, botoes: [botaoLink('Ver a mensagem', enviada.url)], registro: `mensagem enviada em #${canal.name}`, pronta: true };
		} catch (e) {
			throw new ErroDaFerramenta(`não consegui enviar em ${canal}: ${explicarErro(e)}`);
		}
	},
});
