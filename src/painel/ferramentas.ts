import type { Guild, Role } from 'discord.js';
import { icone } from '../emojis';
import { declararFerramentas } from '../kiro/registro';
import { ErroDaFerramenta, FaltaSaber, SemPermissao, type QuemPede } from '../kiro/tipos';
import { semMarcacao } from '../historico/exportar';
import { estaAcimaDe, permissoesPerigosas, podeMudarCargos, podeUsar } from '../permissoes';
import { dependenciasDe, diagnosticar } from '../registro/conferir';
import { moduloDeclarado, type CargoDeclarado } from '../registro/registro';
import { oUnico, procurarNaLista } from '../util/busca';
import { listaCurta, plural } from '../util/texto';
import { maiuscula, trecho } from '../util/ui';

/** Quem pode usar o quê no bot, e o que falta configurar. A escolha dos cargos passa pelas mesmas regras de Configurações → Cargos. */

const ONDE_MUDA = '/painel → Configurações → Cargos';

/** Os cargos da equipe e os de cada função, como nas Configurações. */
const areas = (guild: Guild): CargoDeclarado[] => dependenciasDe(guild, moduloDeclarado('equipe')!, 'cargos').itens as CargoDeclarado[];

function aArea(guild: Guild, escrita: string): CargoDeclarado {
	const lista = areas(guild);
	const achadas = procurarNaLista(lista, escrita, (a) => [a.nome.replace(/^(?:Quem usa|Cargos de) /, ''), a.nome]);
	const area = oUnico(achadas, escrita, (a) => a.nome) ?? oUnico(achadas, escrita, (a) => a.nome.replace(/^(?:Quem usa|Cargos de) /, ''));
	if (area) return area;
	const opcoes = (achadas.length ? achadas : lista).slice(0, 8).map((a) => a.nome.replace(/^Quem usa /, ''));
	throw new FaltaSaber('area', achadas.length ? `Qual destas permissões? ${opcoes.join(', ')}.` : `Não achei a permissão "${trecho(escrita, 40)}". Algumas são: ${opcoes.join(', ')}.`);
}

function oCargo(guild: Guild, escrito: string): Role {
	const id = /^(?:<@&)?(\d{17,20})>?$/.exec(escrito.trim())?.[1];
	const cargo = id ? guild.roles.cache.get(id) : undefined;
	if (cargo) return cargo;
	const lista = [...guild.roles.cache.values()].filter((c) => c.id !== guild.id);
	const achados = id ? [] : procurarNaLista(lista, escrito.replace(/^@/, ''), (c) => [c.name]);
	const um = achados.length < lista.length ? oUnico(achados, escrito, (c) => c.name) : null;
	if (um) return um;
	throw new FaltaSaber('cargo', achados.length > 1 && achados.length < lista.length ? `Qual destes cargos? ${achados.slice(0, 8).map((c) => trecho(c.name, 40)).join(', ')}.` : 'Não achei esse cargo. Marque ele com @ ou escreva o nome completo.');
}

/** Confere tudo o que a tela de cargos conferiria e diz como a lista fica. */
function planoDaMudanca({ guild, member }: Pick<QuemPede, 'guild' | 'member'>, valores: Readonly<Record<string, string>>) {
	const area = aArea(guild, valores.area);
	const cargo = oCargo(guild, valores.cargo);
	const dar = valores.acao === 'dar';
	const trancado = area.trancado?.({ member, permissoes: member.permissions }) ?? (podeMudarCargos(member) ? null : 'só quem tem a permissão **Gerenciar cargos** muda quem usa o bot');
	if (trancado) throw new SemPermissao(semMarcacao(trancado));
	if (cargo.id === guild.id) throw new ErroDaFerramenta('não libero nada para @everyone: todo mundo do servidor teria acesso');
	const tem = area.ids.includes(cargo.id);
	if (dar && tem) throw new ErroDaFerramenta(`@${cargo.name} já está em "${area.nome}"`);
	if (!dar && !tem) throw new ErroDaFerramenta(`@${cargo.name} não está em "${area.nome}"`);
	if (dar && cargo.managed) throw new ErroDaFerramenta(`@${cargo.name} é de um bot ou de uma integração, e não de uma pessoa`);
	if (!estaAcimaDe(member, cargo)) throw new SemPermissao(`@${cargo.name} está acima do seu cargo mais alto, ou no mesmo lugar`);
	if (dar && area.ids.length >= (area.max ?? 1)) throw new ErroDaFerramenta(`"${area.nome}" já tem ${area.ids.length} cargos, que é o máximo. Tire um antes`);
	return { area, cargo, dar, ids: dar ? [...area.ids, cargo.id] : area.ids.filter((id) => id !== cargo.id) };
}

const nomes = (guild: Guild, ids: readonly string[]) => ids.map((id) => guild.roles.cache.get(id)?.toString() ?? '(cargo apagado)').join(' ');

declararFerramentas(
	'Configurações',
	{
		id: 'permissoes_do_bot',
		nome: 'Permissões do bot',
		paraQue: 'quais cargos são da equipe e quais podem usar cada parte do bot',
		emoji: 'cargo',
		categoria: 'consulta',
		nivel: 1,
		reservada: true,
		pistas: /\bpermiss(?:ao|oes) (?:do|no) bot\b|\bquem (?:pode|usa) (?:usar )?o bot\b/,
		executar({ guild }) {
			const [admin, suporte, ...funcoes] = areas(guild);
			const liberadas = funcoes.filter((a) => a.ids.length);
			const linha = (a: CargoDeclarado) => `**${a.nome.replace(/^Quem usa /, '')}:** ${a.ids.length ? nomes(guild, a.ids) : a.vazio}`;
			const texto = (a: CargoDeclarado) => `${a.nome}: ${a.ids.length ? a.ids.map((id) => `@${guild.roles.cache.get(id)?.name ?? 'cargo apagado'}`).join(', ') : a.vazio}`;
			const resposta = `${plural(admin.ids.length, 'cargo de administrador', 'cargos de administrador')} do bot, ${suporte.ids.length} de suporte e ${plural(liberadas.length, 'função liberada', 'funções liberadas')} para outros cargos.`;
			return {
				resposta,
				dados: [resposta, ...[admin, suporte, ...liberadas].map(texto), 'O dono do servidor e quem tem a permissão Administrador do Discord usam tudo.'].join('\n'),
				blocos: [[linha(admin), linha(suporte)].join('\n'), ...(liberadas.length ? [liberadas.map(linha).join('\n')] : []), `-# Quem tem a permissão Administrador do Discord usa tudo. Para mudar aqui, diga o cargo e o que ele pode usar, ou abra ${ONDE_MUDA}.`],
			};
		},
	},
	{
		id: 'mudar_permissao',
		nome: 'Mudar uma permissão do bot',
		paraQue: 'libera ou tira de um cargo o uso de uma parte do bot (tickets, sorteios, produtos…), o suporte ou a administração',
		emoji: 'cadeado',
		categoria: 'critica',
		nivel: 1,
		parametros: [
			{ nome: 'acao', oQue: 'liberar ou tirar', obrigatorio: true, pergunta: 'Você quer dar ou tirar a permissão?', opcoes: ['dar', 'tirar'] },
			{ nome: 'cargo', oQue: 'o cargo (nome ou menção)', obrigatorio: true, pergunta: 'De qual cargo?', max: 100 },
			{ nome: 'area', oQue: 'a parte do bot, ou "administrador" ou "suporte"', obrigatorio: true, pergunta: 'Qual parte do bot? Por exemplo: tickets, sorteios, produtos, suporte ou administrador.', max: 80 },
		],
		mudanca(quem, valores) {
			const { area, cargo, dar, ids } = planoDaMudanca(quem, valores);
			const perigosas = dar ? permissoesPerigosas(cargo) : [];
			return {
				titulo: dar ? 'Liberar uma parte do bot' : 'Tirar uma permissão do bot',
				linhas: [
					`**O quê:** ${area.nome}`,
					`**Cargo:** ${cargo}`,
					`**Antes:** ${area.ids.length ? nomes(quem.guild, area.ids) : 'nenhum cargo'}`,
					`**Depois:** ${ids.length ? nomes(quem.guild, ids) : 'nenhum cargo'}`,
					`-# ${area.descricao}`,
					...(perigosas.length ? [`${icone('aviso')} Esse cargo já tem no Discord: ${perigosas.join(', ')}.`] : []),
				],
				botao: dar ? 'Liberar' : 'Tirar',
				palavra: dar ? 'LIBERAR' : 'TIRAR',
			};
		},
		async executar(quem, valores) {
			const { guild, member } = quem;
			const { area, cargo, dar, ids } = planoDaMudanca(quem, valores);
			const aviso = await area.salvar(ids, { member, permissoes: member.permissions });
			// `salvar` conta em texto quando recusa: confiro se mudou mesmo
			const agora = areas(guild).find((a) => a.id === area.id)?.ids ?? [];
			if (agora.includes(cargo.id) !== dar) throw new ErroDaFerramenta(`a mudança não foi aceita: ${semMarcacao(aviso.replace(/<a?:\w+:\d+>\s*/g, '')).replace(/\.\s*$/, '')}`);
			return { resposta: dar ? `Pronto: ${cargo} agora está em "${area.nome}".` : `Pronto: ${cargo} saiu de "${area.nome}".`, registro: `@${cargo.name} ${dar ? 'entrou em' : 'saiu de'} "${area.nome}"`, pronta: true };
		},
	},
	{
		id: 'diagnostico_das_configuracoes',
		nome: 'O que falta configurar',
		paraQue: 'os cargos e canais dos módulos que faltam, foram apagados ou estão sem permissão',
		emoji: 'configuracoes',
		categoria: 'consulta',
		nivel: 2,
		funcao: 'configuracoes',
		pistas: /\bfalta(?:m|ndo)? (?:configurar|arrumar)\b|\bdiagnostico\b/,
		executar({ guild, member }) {
			const modulos = diagnosticar(guild, (m) => podeUsar(member, m.funcao));
			const comProblema = modulos.filter((d) => d.problemas.length);
			const total = comProblema.reduce((n, d) => n + d.problemas.length, 0);
			const certos = modulos.reduce((n, d) => n + d.certos, 0);
			const resposta = total ? `${plural(total, 'ponto precisa', 'pontos precisam')} de atenção em ${listaCurta(comProblema.map((d) => d.modulo.nome), 5)}.` : `Tudo certo: conferi ${plural(modulos.length, 'módulo', 'módulos')} e ${plural(certos, 'cargo ou canal', 'cargos e canais')}, e não falta nada.`;
			const contar = (p: { onde: string | null; motivo: string }) => `${p.onde ? `${p.onde}: ` : ''}${p.motivo}`;
			return {
				resposta,
				dados: [resposta, ...comProblema.map((d) => `${d.modulo.nome}: ${d.problemas.slice(0, 4).map((p) => semMarcacao(contar(p))).join('; ')}`)].join('\n'),
				blocos: comProblema.slice(0, 10).map((d) => [`${icone(d.modulo.emoji)} **${d.modulo.nome}**`, ...d.problemas.slice(0, 4).map((p) => `- ${maiuscula(contar(p))}`), ...(d.problemas.length > 4 ? [`-# e mais ${d.problemas.length - 4}`] : [])].join('\n')),
				registro: `${plural(total, 'problema', 'problemas')} em ${plural(comProblema.length, 'módulo', 'módulos')}`,
			};
		},
	},
);
