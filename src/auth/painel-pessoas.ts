import { AttachmentBuilder, ButtonStyle, FileBuilder, ModalBuilder, type Client, type Guild, type User } from 'discord.js';
import { icone, type NomeIcone } from '../emojis';
import { escrito } from '../logs/registrar';
import { podeUsar } from '../permissoes';
import { servidorPronto } from '../util/discord';
import { buscarMembro } from '../util/membros';
import { Tentativas } from '../util/tentativas';
import { bom, caber, plural, ruim, segundos, voltarPara } from '../util/texto';
import {
	COR_PERIGO,
	FLAGS_PAINEL_NOVO,
	botao,
	campo,
	container,
	emCodigo,
	encurtar,
	linha,
	lista,
	mostrar,
	opcao,
	painel,
	painelConfirmar,
	rotulo,
	separador,
	texto,
	valorDoCampo,
	type Interacao,
	type Painel,
} from '../util/ui';
import { apagarDados, desvincular } from './acoes';
import { problemaDoBanco } from './banco';
import { acertarCargos } from './cargos';
import { contaDe, listarContas, servidoresDaConta, todasAsContas, type Conta, type Filtro } from './contas';
import { TIPOS, anotar, listarEventos, type Evento, type TipoDeEvento } from './eventos';
import { ID_AUTH } from './ids';
import { contaNoSite } from './publico';

/** As telas de quem se verificou e do que aconteceu: lista, busca, detalhes de uma pessoa, histórico e exportação. */

const POR_PAGINA = 10;
const quando = (em: number, como = 'R') => `<t:${segundos(em)}:${como}>`;

const FILTROS: Record<Filtro, { nome: string; emoji: NomeIcone; uma: string }> = {
	todas: { nome: 'Todas as contas', emoji: 'usuarios', uma: '' },
	ativa: { nome: 'Verificadas', emoji: 'verificado', uma: 'verificada' },
	expirada: { nome: 'Vencidas', emoji: 'ampulheta', uma: 'vencida' },
	desvinculada: { nome: 'Desvinculadas', emoji: 'sem_link', uma: 'desvinculada' },
};
const lerFiltro = (v: string | undefined): Filtro => (v && Object.hasOwn(FILTROS, v) ? (v as Filtro) : 'todas');

/** Onde cada pessoa da equipe está na lista, para "Voltar" cair no mesmo lugar. */
interface Vista {
	filtro: Filtro;
	texto: string;
	pagina: number;
}
const vistas = new Tentativas<Vista>();
const NA_LISTA = 'auth-usuarios';
/** Quem está com o painel aberto. */
interface QuemOlha {
	guild: Guild;
	guildId: string;
	client: Client<true>;
	user: User;
}
const vistaDe = (i: QuemOlha): Vista => vistas.ver(i, NA_LISTA) ?? { filtro: 'todas', texto: '', pagina: 0 };

const idDaLista = (v: Vista) => `${ID_AUTH.usuarios}:${v.filtro}:${v.pagina}`;

function painelUsuarios(guild: Guild, v: Vista, aviso?: string): Painel {
	const { contas, total, pagina, paginas } = listarContas(guild.id, { ...v, porPagina: POR_PAGINA });
	const linhas = contas.map((c) =>
		[
			`${icone(FILTROS[c.situacao].emoji)} **${escrito(c.apelido ?? c.nome, 40)}** ${emCodigo(`@${c.nome}`, 42)} · ${quando(c.ultima)}`,
			`-# ${emCodigo(c.pessoa, 22)}${v.filtro === 'todas' ? ` · ${FILTROS[c.situacao].uma}` : ''}${c.pendente ? ` · ${icone('aviso')} falta acertar os cargos` : ''}`,
		].join('\n'),
	);
	return painel(
		container([
			texto([`## ${icone('usuarios')} Usuários verificados`, `-# ${plural(total, 'conta', 'contas')}${v.filtro === 'todas' ? '' : ` · ${FILTROS[v.filtro].nome.toLowerCase()}`}${v.texto ? ` · busca: ${emCodigo(v.texto, 60)}` : ''}${paginas > 1 ? ` · página ${pagina + 1} de ${paginas}` : ''}`, ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(linhas.length ? caber(linhas, 3000).join('\n') : v.texto ? 'Não achei ninguém com esse nome ou ID.' : 'Ninguém por aqui ainda.'),
			separador(),
			linha(lista(ID_AUTH.filtro, ...(Object.keys(FILTROS) as Filtro[]).map((f) => opcao(f, FILTROS[f].nome, { emoji: icone(FILTROS[f].emoji), padrao: f === v.filtro })))),
			...(contas.length
				? [linha(lista(ID_AUTH.escolher, ...contas.map((c) => opcao(c.pessoa, encurtar(c.apelido ?? c.nome, 90), { descricao: `@${encurtar(c.nome, 40)} · ${c.pessoa}`, emoji: icone(FILTROS[c.situacao].emoji) }))).setPlaceholder('Ver os detalhes de uma pessoa'))]
				: []),
			linha(
				botao(`${ID_AUTH.usuarios}:${v.filtro}:${pagina - 1}`, 'Anterior', { emoji: icone('voltar'), desativado: pagina <= 0 }),
				botao(`${ID_AUTH.usuarios}:${v.filtro}:${pagina + 1}`, 'Próxima', { emoji: icone('seta_direita'), desativado: pagina >= paginas - 1 }),
				botao(ID_AUTH.buscar, 'Buscar', { estilo: ButtonStyle.Primary, emoji: icone('olho') }),
				...(v.texto ? [botao(ID_AUTH.limparBusca, 'Limpar a busca', { emoji: icone('fechar') })] : []),
				botao(ID_AUTH.exportar, 'Exportar', { emoji: icone('arquivo'), desativado: !total }),
			),
		]),
		linha(voltarPara(ID_AUTH.inicio)),
	);
}

// ---------- Uma pessoa ----------

/** O que outra parte do Auth sabe da pessoa (a autorização da migração). */
const daPessoa: ((guild: Guild, pessoa: string) => string[])[] = [];
export const acrescentarNaPessoa = (f: (typeof daPessoa)[number]) => void daPessoa.push(f);

const NOME_DA_SITUACAO: Record<Conta['situacao'], string> = { ativa: 'verificada', expirada: 'a verificação venceu', desvinculada: 'desvinculada' };

/** Os outros servidores em que ela se verificou, só os que quem está olhando também administra. */
async function outrosServidores(i: QuemOlha, pessoa: string): Promise<string[]> {
	const nomes: string[] = [];
	for (const id of servidoresDaConta(pessoa).filter((x) => x !== i.guild.id).slice(0, 20)) {
		const g = servidorPronto(i.client, id);
		const eu = g && (await buscarMembro(g, i.user.id).catch(() => null));
		if (g && eu && podeUsar(eu, 'auth')) nomes.push(escrito(g.name, 60));
	}
	return nomes;
}

const linhaDoEvento = (e: Evento, comPessoa: boolean): string =>
	[
		`${icone(e.certo ? TIPOS[e.tipo].emoji : 'aviso')} **${TIPOS[e.tipo].nome}**${comPessoa && e.pessoa ? ` · <@${e.pessoa}>` : ''} · ${quando(e.em, 'f')}`,
		...(e.detalhe || (e.por && e.por !== e.pessoa) ? [`-# ${[e.detalhe && escrito(e.detalhe, 200), e.por && e.por !== e.pessoa && `por <@${e.por}>`].filter(Boolean).join(' · ')}`] : []),
	].join('\n');

export async function painelPessoa(i: QuemOlha, pessoa: string, aviso?: string): Promise<Painel> {
	const { guild } = i;
	const c = contaDe(guild.id, pessoa);
	const voltar = voltarPara(idDaLista(vistaDe(i)));
	if (!c) return painel(container([texto([`## ${icone('usuario')} Conta`, ...(aviso ? [aviso] : []), 'Não guardo nada dessa pessoa.'].join('\n'))]), linha(voltar));
	const [membro, site, outros] = await Promise.all([buscarMembro(guild, pessoa).catch(() => undefined), contaNoSite(guild, pessoa), outrosServidores(i, pessoa)]);
	const { eventos, total } = listarEventos(guild.id, { pessoa, porPagina: 5 });
	const ativa = c.situacao === 'ativa';
	return painel(
		container([
			texto([`## ${icone('usuario')} ${escrito(c.apelido ?? c.nome, 60)}`, `<@${pessoa}> · ${emCodigo(`@${c.nome}`, 42)} · ${emCodigo(pessoa, 22)}`, ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone(FILTROS[c.situacao].emoji)} **Situação** · ${NOME_DA_SITUACAO[c.situacao]}${c.saiu_em ? ` ${quando(c.saiu_em)}${c.saiu_por && c.saiu_por !== pessoa ? ` por <@${c.saiu_por}>` : ' pela própria pessoa'}` : ''}`,
					`${icone('calendario')} **Última verificação** · ${quando(c.ultima, 'f')} (${c.vezes === 1 ? 'a primeira' : `${c.vezes} vezes, desde ${quando(c.primeira, 'D')}`})`,
					...(c.vale_ate !== null ? [`${icone('relogio')} **${c.situacao === 'expirada' ? 'Venceu em' : 'Vale até'}** · ${quando(c.vale_ate, 'D')}`] : []),
					`${icone('boas_vindas')} **Neste servidor** · ${membro === undefined ? 'não consegui ver agora' : membro ? `está aqui${membro.joinedTimestamp ? ` desde ${quando(membro.joinedTimestamp, 'D')}` : ''}` : 'não está mais'}`,
					`${icone('cargo')} **Cargos da verificação** · ${c.pendente ? `falta acertar: ${escrito(c.pendente, 200)}` : 'em dia'}`,
					...(site ? [`${icone('globo')} **Conta do site** · ${site.texto}`] : []),
					...(outros.length ? [`${icone('link')} **Também verificada em** · ${outros.join(', ')}`] : []),
					...daPessoa.flatMap((f) => f(guild, pessoa)),
				].join('\n'),
			),
			...(eventos.length ? [separador(), texto(['### Últimos acontecimentos', ...caber(eventos.map((e) => linhaDoEvento(e, false)), 1500)].join('\n'))] : []),
			separador(),
			linha(
				botao(`${ID_AUTH.pessoaCargos}:${pessoa}`, 'Acertar os cargos', { estilo: ButtonStyle.Primary, emoji: icone('cargo') }),
				botao(`${ID_AUTH.historico}:todos:0:${pessoa}`, 'Histórico', { emoji: icone('historico'), desativado: !total }),
				...(ativa || c.situacao === 'expirada' ? [botao(`${ID_AUTH.pessoaSair}:${pessoa}`, 'Desvincular', { estilo: ButtonStyle.Danger, emoji: icone('sem_link') })] : []),
				botao(`${ID_AUTH.pessoaApagar}:${pessoa}`, 'Apagar os dados', { estilo: ButtonStyle.Danger, emoji: icone('lixeira') }),
			),
		]),
		linha(voltar),
	);
}

// ---------- Histórico e erros ----------

type Quais = 'todos' | 'erros' | TipoDeEvento;
const lerQuais = (v: string | undefined): Quais => (v === 'erros' || (v && Object.hasOwn(TIPOS, v)) ? (v as Quais) : 'todos');

function painelHistorico(guild: Guild, quais: Quais, pagina: number, pessoa: string | undefined): Painel {
	const r = listarEventos(guild.id, { pessoa, ...(quais === 'erros' ? { erros: true } : quais === 'todos' ? {} : { tipo: quais }), pagina, porPagina: POR_PAGINA });
	const ir = (p: number) => `${ID_AUTH.historico}:${quais}:${p}${pessoa ? `:${pessoa}` : ''}`;
	const vazio = quais === 'erros' ? 'Nenhum erro guardado. Tudo certo por aqui.' : 'Nada aconteceu ainda.';
	return painel(
		container([
			texto(
				[
					`## ${icone(quais === 'erros' ? 'aviso' : 'historico')} ${quais === 'erros' ? 'Erros do Auth' : 'Histórico do Auth'}`,
					`-# ${plural(r.total, 'acontecimento', 'acontecimentos')}${pessoa ? ` de <@${pessoa}>` : ''}${r.paginas > 1 ? ` · página ${r.pagina + 1} de ${r.paginas}` : ''} · guardo por 1 ano`,
				].join('\n'),
			),
			separador(),
			texto(r.eventos.length ? caber(r.eventos.map((e) => linhaDoEvento(e, !pessoa)), 3400).join('\n') : vazio),
			separador(),
			linha(
				lista(
					`${ID_AUTH.tipo}${pessoa ? `:${pessoa}` : ''}`,
					opcao('todos', 'Tudo', { emoji: icone('historico'), padrao: quais === 'todos' }),
					opcao('erros', 'Só o que deu errado', { emoji: icone('aviso'), padrao: quais === 'erros' }),
					...(Object.keys(TIPOS) as TipoDeEvento[]).map((t) => opcao(t, TIPOS[t].nome, { emoji: icone(TIPOS[t].emoji), padrao: quais === t })),
				),
			),
			linha(
				botao(ir(r.pagina - 1), 'Anterior', { emoji: icone('voltar'), desativado: r.pagina <= 0 }),
				botao(ir(r.pagina + 1), 'Próxima', { emoji: icone('seta_direita'), desativado: r.pagina >= r.paginas - 1 }),
				voltarPara(pessoa ? `${ID_AUTH.pessoa}:${pessoa}` : ID_AUTH.inicio),
			),
		]),
	);
}

// ---------- Exportar ----------

const MAX_LINHAS = 50_000;
/** Uma célula que começa assim vira fórmula no Excel e no Google Planilhas, e o nome quem escolhe é a pessoa. */
const celula = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replaceAll('"', '""')}"`;
const dataDaCelula = (em: number | null) => (em === null ? '' : new Date(em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }));

/** Só o que a equipe precisa: quem é, a situação e as datas. O ID vai como <@ID>: um número desse tamanho a planilha arredonda. */
export function planilhaDasContas(guildId: string, filtro: Filtro): { csv: string; linhas: number; cortou: boolean } {
	const linhas = [['Discord', 'Usuário', 'Nome', 'Situação', 'Primeira verificação', 'Última verificação', 'Vale até', 'Vezes']];
	let cortou = false;
	for (const c of todasAsContas(guildId, filtro)) {
		if (linhas.length > MAX_LINHAS) {
			cortou = true;
			break;
		}
		linhas.push([`<@${c.pessoa}>`, c.nome, c.apelido ?? '', FILTROS[c.situacao].uma, dataDaCelula(c.primeira), dataDaCelula(c.ultima), dataDaCelula(c.vale_ate), String(c.vezes)]);
	}
	// O Excel em português separa por ponto e vírgula e só entende os acentos com esta marca no começo
	return { csv: `\uFEFF${linhas.map((l) => l.map(celula).join(';')).join('\r\n')}\r\n`, linhas: linhas.length - 1, cortou };
}

async function exportar(i: Interacao) {
	const { filtro } = vistaDe(i);
	const { csv, linhas, cortou } = planilhaDasContas(i.guild.id, filtro);
	const nome = `auth-${new Date().toISOString().slice(0, 10)}.csv`;
	anotar(i.guild, 'admin', { por: i.user.id, detalhe: `exportou a lista de contas (${FILTROS[filtro].nome.toLowerCase()}, ${plural(linhas, 'linha', 'linhas')})` });
	const p = painel(
		container([
			texto(
				[
					`## ${icone('arquivo')} Lista de contas`,
					`${plural(linhas, 'conta', 'contas')} · ${FILTROS[filtro].nome.toLowerCase()}. Abre no Excel e no Google Planilhas.`,
					...(cortou ? [ruim(`são contas demais para um arquivo: vão as primeiras ${MAX_LINHAS.toLocaleString('pt-BR')}`)] : []),
					'-# São dados de clientes: não publique este arquivo.',
				].join('\n'),
			),
			new FileBuilder().setURL(`attachment://${nome}`),
		]),
	);
	await i.reply({ ...p, files: [new AttachmentBuilder(Buffer.from(csv, 'utf8'), { name: nome })], flags: FLAGS_PAINEL_NOVO });
}

// ---------- Ações ----------

const ID = /^\d{15,22}$/;

/** As telas de pessoas e do histórico. false = não é daqui. */
export async function tratarPessoas(i: Interacao, acao: string): Promise<boolean> {
	const { guild } = i;
	const [, , a, b, c] = i.customId.split(':');
	const nossas: readonly string[] = [
		ID_AUTH.usuarios, ID_AUTH.filtro, ID_AUTH.buscar, ID_AUTH.buscarSalvar, ID_AUTH.limparBusca, ID_AUTH.escolher, ID_AUTH.exportar, ID_AUTH.pessoa, ID_AUTH.pessoaCargos, ID_AUTH.pessoaSair, ID_AUTH.pessoaSairSim,
		ID_AUTH.pessoaApagar, ID_AUTH.pessoaApagarSim, ID_AUTH.historico, ID_AUTH.tipo,
	];
	if (!nossas.includes(acao)) return false;
	const fora = problemaDoBanco();
	if (fora) {
		await mostrar(i, painel(container([texto(`## ${icone('aviso')} O banco do Auth está fechado\n${ruim(fora)}\n-# As contas e o histórico ficam nele. Toque em **Reiniciar processos** no painel do Auth para tentar abrir de novo.`)], COR_PERIGO), linha(voltarPara(ID_AUTH.inicio))));
		return true;
	}
	const usuarios = (v: Vista, aviso?: string) => {
		const { pagina } = listarContas(guild.id, { ...v, porPagina: POR_PAGINA });
		const certa = { ...v, pagina };
		vistas.guardar(i, NA_LISTA, certa);
		return mostrar(i, painelUsuarios(guild, certa, aviso));
	};
	/** A tela da pessoa pergunta ao Discord e ao site: o clique já foi respondido. */
	const pessoa = async (id: string, aviso?: string) => mostrar(i, await painelPessoa(i, id, aviso));
	const adiar = async () => void (i.deferred || i.replied || (await i.deferUpdate()));
	switch (acao) {
		case ID_AUTH.usuarios:
			// Sem nada depois: veio do começo, então a busca antiga não vale mais
			await usuarios(a ? { ...vistaDe(i), filtro: lerFiltro(a), pagina: Number(b) || 0 } : { filtro: 'todas', texto: '', pagina: 0 });
			break;
		case ID_AUTH.filtro:
			await usuarios({ ...vistaDe(i), filtro: lerFiltro(i.isStringSelectMenu() ? i.values[0] : undefined), pagina: 0 });
			break;
		case ID_AUTH.buscar:
			if (i.isButton())
				await i.showModal(
					new ModalBuilder()
						.setCustomId(ID_AUTH.buscarSalvar)
						.setTitle('Buscar uma pessoa')
						.addLabelComponents(rotulo('Nome ou ID', 'Um pedaço do nome já serve. Com o ID, abro direto a conta.').setTextInputComponent(campo('texto', { max: 60, obrigatorio: true, valor: vistaDe(i).texto }))),
				);
			break;
		case ID_AUTH.buscarSalvar: {
			if (!i.isModalSubmit()) break;
			const t = valorDoCampo(i, 'texto').trim().replace(/^<@!?(\d+)>$/, '$1');
			if (ID.test(t) && contaDe(guild.id, t)) {
				await adiar();
				await pessoa(t);
			} else await usuarios({ filtro: 'todas', texto: t, pagina: 0 });
			break;
		}
		case ID_AUTH.limparBusca:
			await usuarios({ ...vistaDe(i), texto: '', pagina: 0 });
			break;
		case ID_AUTH.escolher:
			if (!i.isStringSelectMenu()) break;
			await adiar();
			await pessoa(i.values[0]);
			break;
		case ID_AUTH.exportar:
			await exportar(i);
			break;

		case ID_AUTH.historico:
			await mostrar(i, painelHistorico(guild, lerQuais(a), Number(b) || 0, c && ID.test(c) ? c : undefined));
			break;
		case ID_AUTH.tipo:
			await mostrar(i, painelHistorico(guild, lerQuais(i.isStringSelectMenu() ? i.values[0] : undefined), 0, a && ID.test(a) ? a : undefined));
			break;

		default: {
			if (!a || !ID.test(a)) break;
			if (acao === ID_AUTH.pessoa) {
				await adiar();
				await pessoa(a);
			} else if (acao === ID_AUTH.pessoaCargos) {
				await adiar();
				const r = await acertarCargos(guild, a, { por: i.user.id });
				const mudou = [...r.dados.map((x) => `dei ${x}`), ...r.tirados.map((x) => `tirei ${x}`)];
				await pessoa(a, r.falhas.length ? ruim(r.falhas[0]) : r.esperando ? `${icone('ampulheta')} Não dá agora: ${r.esperando}. Faço sozinho quando der.` : bom(mudou.length ? `Pronto: ${mudou.join(', ')}.` : 'Os cargos já estavam certos.'));
			} else if (acao === ID_AUTH.pessoaSair || acao === ID_AUTH.pessoaApagar) {
				const apagar = acao === ID_AUTH.pessoaApagar;
				await mostrar(
					i,
					painelConfirmar({
						titulo: apagar ? 'Apagar os dados desta pessoa?' : 'Desvincular esta conta?',
						linhas: [
							`<@${a}> (${emCodigo(a, 22)})`,
							apagar
								? 'Apago a conta, o histórico e as autorizações dela neste servidor, e ela perde os cargos da verificação. **Não dá para desfazer.**'
								: 'Ela perde os cargos da verificação e pode se verificar de novo quando quiser. O histórico continua.',
						],
						sim: { id: `${apagar ? ID_AUTH.pessoaApagarSim : ID_AUTH.pessoaSairSim}:${a}`, rotulo: apagar ? 'Sim, apagar' : 'Sim, desvincular', emoji: icone(apagar ? 'lixeira' : 'sem_link') },
						nao: { id: `${ID_AUTH.pessoa}:${a}` },
						emoji: icone(apagar ? 'lixeira' : 'sem_link'),
						emojiVoltar: icone('voltar'),
					}),
				);
			} else if (acao === ID_AUTH.pessoaSairSim) {
				await adiar();
				const r = await desvincular(guild, a, i.user.id);
				await pessoa(a, !r ? ruim('essa conta já não estava vinculada') : r.falhas.length ? ruim(`desvinculei, mas ${r.falhas[0]}`) : bom('Conta desvinculada.'));
			} else {
				await adiar();
				const r = await apagarDados(guild, a, i.user.id);
				await usuarios(vistaDe(i), !r.havia ? ruim('não havia nada guardado dessa pessoa') : r.falhas.length ? ruim(`apaguei os dados, mas ${r.falhas[0]}: tire o cargo à mão`) : bom('Apaguei tudo o que o Auth guardava dessa pessoa.'));
			}
		}
	}
	return true;
}
