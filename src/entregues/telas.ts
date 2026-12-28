import { ButtonStyle, type GuildMember } from 'discord.js';
import { icone } from '../emojis';
import { escrito } from '../logs/registrar';
import { ID_FILAS } from '../filas/ids';
import { ID_PLP } from '../pedidos/ids';
import { caber, plural, segundos } from '../util/texto';
import { botao, botaoLink, container, emCodigo, encurtar, linha, lista, opcao, painel, separador, texto, trecho, type Painel } from '../util/ui';
import { problema } from './banco';
import { podeAdministrar } from './equipe';
import { ID_ENT } from './ids';
import { clienteDe, contaDe, dinheiro } from './mensagens';
import { linkDaMensagem } from './motor';
import { NOME_DA_ORIGEM, PRODUTOS } from './produtos';
import { FILTROS, NA_PAGINA, contar, listar, passosDo, type Entrega, type Filtro } from './registro';

/** As telas do registro: a lista, uma entrega e o começo de cada entregador. Quem só entrega vê as próprias. */

/** O que aconteceu com a publicação, em poucas palavras. */
function publicacaoDe(e: Entrega): string {
	const link = linkDaMensagem(e);
	const motivo = e.erro ? `: ${escrito(e.erro, 150)}` : '';
	switch (e.publicacao) {
		case 'publicada':
			return `publicada${link ? ` · ${link}` : ''}`;
		case 'falta':
			return motivo ? `${icone('aviso')} esperando${motivo}` : 'sai em instantes';
		case 'falhou':
			return `${icone('aviso')} não saiu${motivo}`;
		case 'apagada':
			return 'apagada pela equipe';
		case 'nao':
			return 'sem publicação';
	}
}
const DM: Record<Entrega['dm'], string> = { nao: 'não enviada', falta: 'sai em instantes', enviada: 'enviada', falhou: 'não chegou' };
const SITE: Record<Entrega['site'], string | null> = { nao: null, falta: 'ainda não sabe', feito: 'avisado', recusado: 'não aceitou' };

const comFalha = (e: Entrega) => !!e.erro || e.publicacao === 'falhou' || e.dm === 'falhou' || (e.site !== 'feito' && !!e.siteErro);
const situacaoDe = (e: Entrega) => (e.situacao === 'desfeita' ? 'proibido' : e.situacao === 'confirmando' ? 'ampulheta' : comFalha(e) ? 'aviso' : 'sucesso');
/** O cliente num menu, sem menção. */
const clienteCurto = (e: Entrega) => (e.usuario ? `@${e.usuario}` : (contaDe(e.dados.roblox) ?? 'cliente sem Discord'));

export interface ComoListar {
	/** Só as entregas de quem abriu. */
	minhas: boolean;
	filtro?: Filtro;
	pagina?: number;
	aviso?: string;
	/** O que a busca achou, no lugar da lista. */
	achados?: Entrega[];
}
export function painelLista(member: GuildMember, { minhas, filtro = 'todas', pagina = 0, aviso, achados }: ComoListar): Painel {
	const { guild } = member;
	const quem = minhas ? member.id : null;
	const { total } = achados ? { total: achados.length } : listar(guild.id, filtro, 0, quem, 0);
	const paginas = Math.max(1, Math.ceil(total / NA_PAGINA));
	const n = achados ? 0 : Math.min(Math.max(0, Math.trunc(pagina) || 0), paginas - 1);
	const itens = achados ?? listar(guild.id, filtro, n, quem).itens;
	const linhas = itens.map((e) => `${icone(situacaoDe(e))} **${PRODUTOS[e.categoria].nome}** · ${emCodigo(`#${e.pedido}`, 40)} · ${clienteDe(e)}\n-# ${[escrito(e.produto, 60), e.quem && !minhas ? `por <@${e.quem}>` : null, `<t:${segundos(e.em)}:R>`, e.situacao === 'desfeita' ? 'desfeita' : null].filter(Boolean).join(' · ')}`);
	const ir = (p: number) => (minhas ? `${ID_ENT.minhas}:${p}` : `${ID_ENT.lista}:${filtro}:${p}`);
	return painel(
		container([
			texto([`## ${icone('historico')} ${minhas ? 'Minhas entregas' : 'Entregas'}`, `-# ${achados ? total >= NA_PAGINA ? `As ${NA_PAGINA} mais recentes com essa busca` : plural(total, 'entrega encontrada', 'entregas encontradas') : `${FILTROS[filtro].nome} · ${plural(total, 'entrega', 'entregas')}${paginas > 1 ? ` · página ${n + 1} de ${paginas}` : ''}`}`, ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(linhas.length ? caber(linhas, 3200).join('\n') : `${icone('info')} Nenhuma entrega aqui.`),
		]),
		...(itens.length ? [linha(lista(ID_ENT.abrir, ...itens.map((e) => opcao(String(e.chave), encurtar(`#${e.pedido} · ${clienteCurto(e)}`, 100), { emoji: icone(PRODUTOS[e.categoria].icone), descricao: encurtar(e.produto, 100) }))).setPlaceholder('Abrir uma entrega'))] : []),
		...(minhas ? [] : [linha(lista(ID_ENT.filtro, ...(Object.keys(FILTROS) as Filtro[]).map((f) => opcao(f, FILTROS[f].nome, { padrao: !achados && f === filtro }))).setPlaceholder('Mostrar'))]),
		linha(
			botao(`${ir(n - 1)}`, 'Anterior', { emoji: icone('voltar'), desativado: n <= 0 }),
			botao(`${ir(n + 1)}`, 'Próxima', { emoji: icone('seta_direita'), desativado: n >= paginas - 1 }),
			botao(minhas ? `${ID_ENT.procurar}:minhas` : ID_ENT.procurar, 'Procurar', { emoji: icone('olho') }),
			botao(ID_ENT.inicio, 'Voltar', { emoji: icone('voltar') }),
		),
	);
}

/** Uma entrega inteira. Os botões que mudam alguma coisa são dos administradores. */
export function painelEntrega(member: GuildMember, e: Entrega, aviso?: string): Painel {
	const admin = podeAdministrar(member);
	const p = PRODUTOS[e.categoria];
	const link = linkDaMensagem(e);
	const publicada = e.publicacao === 'publicada';
	const vale = e.situacao === 'entregue';
	const site = SITE[e.site];
	const linhas: [string, string | null][] = [
		['Situação', e.situacao === 'desfeita' ? 'registro desfeito' : e.situacao === 'confirmando' ? 'confirmando agora' : 'entregue'],
		['Cliente', `${clienteDe(e)}${e.usuario ? ` (${emCodigo(`@${e.usuario}`, 40)})` : ''}${e.pessoa ? ` · ID ${emCodigo(e.pessoa, 25)}` : ''}`],
		['Presente de', e.presenteador && `<@${e.presenteador}>`],
		['Produto', escrito(e.produto, 200)],
		['Conta do Roblox', contaDe(e.dados.roblox) && emCodigo(contaDe(e.dados.roblox)!, 45)],
		[e.categoria === 'raspadinha' ? 'Prêmio' : 'Valor pago', dinheiro(e)],
		['Pedido', `${emCodigo(`#${e.pedido}`, 80)}${e.compra && e.compra !== e.pedido ? ` · ${emCodigo(e.compra, 80)}` : ''}`],
		['Origem', NOME_DA_ORIGEM[e.origem]],
		['Quem entregou', e.quem ? `<@${e.quem}>` : e.quemNome ? escrito(e.quemNome, 80) : 'não informado'],
		['Entregue em', `<t:${segundos(e.em)}:f>`],
		['Comprovante', e.prova ? 'captura de tela' : e.comprovante && escrito(e.comprovante, 300)],
		['Observação', e.nota && escrito(e.nota, 200)],
		['Publicação', `${publicacaoDe(e)}`],
		['DM ao cliente', `${DM[e.dm]}${e.dmErro ? `: ${escrito(e.dmErro, 150)}` : ''}`],
		['Site', site && `${site}${e.siteErro ? `: ${escrito(e.siteErro, 150)}` : ''}`],
	];
	const historia = passosDo(e.guild, e.pedido, 10).map((x) => `-# <t:${segundos(x.em)}:f> · ${escrito(x.texto, 160)}${x.por ? ` · <@${x.por}>` : ''}`);
	const acoes = admin
		? [
				publicada
					? botao(`${ID_ENT.publicar}:${e.chave}:apagar`, 'Apagar publicação', { emoji: icone('lixeira'), desativado: !vale })
					: botao(`${ID_ENT.publicar}:${e.chave}`, e.publicacao === 'nao' ? 'Publicar agora' : 'Publicar de novo', { emoji: icone('enviar'), desativado: !vale }),
				botao(`${ID_ENT.avisar}:${e.chave}`, e.dm === 'enviada' ? 'Reenviar DM' : 'Mandar DM', { emoji: icone('email'), desativado: !vale || !e.pessoa }),
				botao(`${ID_ENT.desfazer}:${e.chave}`, vale ? 'Desfazer registro' : 'Voltar a valer', { emoji: icone(vale ? 'proibido' : 'restaurar'), desativado: e.situacao === 'confirmando' }),
			]
		: [];
	return painel(
		container([
			texto([`## ${icone(p.icone)} ${p.nome} · ${emCodigo(`#${e.pedido}`, 60)}`, ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(linhas.filter((l): l is [string, string] => !!l[1]).map(([nome, v]) => `**${nome}:** ${v}`).join('\n')),
			...(historia.length ? [separador(), texto(['**Histórico**', ...historia].join('\n'))] : []),
		]),
		...(acoes.length ? [linha(...acoes)] : []),
		linha(
			...(link ? [botaoLink('Abrir a publicação', link, icone('link'))] : []),
			...(e.prova ? [botao(`${ID_ENT.prova}:${e.chave}`, 'Ver comprovação', { emoji: icone('imagem') })] : []),
			botao(`${ID_ENT.entrega}:${e.chave}`, 'Atualizar', { emoji: icone('repetir') }),
			botao(admin ? `${ID_ENT.lista}:todas:0` : `${ID_ENT.minhas}:0`, 'Voltar', { emoji: icone('voltar') }),
		),
	);
}

/** O começo de quem só entrega: os pedidos de cada lugar e o que já entregou. */
export function painelDoEntregador(member: GuildMember, aviso?: string): Painel {
	const semBanco = problema();
	const n = semBanco ? null : contar(member.guild.id, member.id);
	return painel(
		container([
			texto([`## ${icone('entrega')} Suas entregas`, '-# Escolha onde estão os pedidos. Cada entrega que você confirma fica no seu histórico.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(n ? `${icone('sucesso')} **Você já entregou** · ${plural(n.entregues, 'pedido', 'pedidos')}` : `${icone('aviso')} O registro das entregas não abriu: ${trecho(semBanco ?? '', 150)}`),
		]),
		linha(
			botao(`${ID_PLP.lista}:todas`, 'Pedidos do site', { estilo: ButtonStyle.Primary, emoji: icone('pedido') }),
			botao(ID_FILAS.inicio, 'Filas de entrega', { estilo: ButtonStyle.Primary, emoji: icone('ampulheta') }),
			botao(`${ID_ENT.minhas}:0`, 'Minhas entregas', { emoji: icone('historico'), desativado: !n }),
		),
	);
}
