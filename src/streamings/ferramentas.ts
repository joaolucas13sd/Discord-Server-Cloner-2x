import { icone } from '../emojis';
import { declararFerramentas } from '../kiro/registro';
import { plural } from '../util/texto';
import { trecho } from '../util/ui';
import { procurar } from './assinaturas';
import { codigoDa, diasRestantes, emData, lerConfig, listar, nomeDa, situacaoDa, type Assinatura, type Situacao } from './dados';

/** As assinaturas de streaming. O nome e o e-mail do cliente ficam cifrados e nunca passam por aqui. */

const NOME: Record<Situacao, string> = { ativa: 'ativa', proxima: 'perto de vencer', vencida: 'vencida', renovada: 'renovada', cancelada: 'cancelada' };
const COR = { ativa: 'cor_verde', proxima: 'aviso', vencida: 'cor_vermelho', renovada: 'repetir', cancelada: 'proibido' } as const;
const falta = (a: Readonly<Assinatura>) => {
	const d = diasRestantes(a.venc);
	return a.cancelada ? 'cancelada' : d < 0 ? `venceu em ${emData(a.venc)}` : d === 0 ? 'vence hoje' : `vence em ${emData(a.venc)}, ${plural(d, 'dia', 'dias')}`;
};
const linha = (a: Readonly<Assinatura>, comPessoa: boolean) => `${icone(COR[situacaoDa(a)])} **${codigoDa(a.n)}** · ${trecho(nomeDa(a), 60)}${comPessoa ? ` · ${a.pessoa ? `<@${a.pessoa}>` : 'sem Discord'}` : ''}\n-# ${NOME[situacaoDa(a)]} · ${falta(a)}`;
const paraAIa = (a: Readonly<Assinatura>) => `${codigoDa(a.n)}, ${nomeDa(a)}: ${NOME[situacaoDa(a)]}, ${falta(a)}`;

declararFerramentas(
	'Streamings',
	{
		id: 'minhas_assinaturas',
		nome: 'Minhas assinaturas',
		paraQue: 'as assinaturas de streaming da própria pessoa (Netflix, Disney, HBO...): quando vencem e quantos dias faltam',
		emoji: 'calendario',
		categoria: 'consulta',
		nivel: 5,
		noTicket: 'assunto',
		pessoal: true,
		pistas: /\bminhas? assinaturas?\b|\bquando (?:vence|acaba)\b/,
		executar({ guild, member }) {
			const minhas = listar(guild.id).filter((a) => a.pessoa === member.id).sort((a, b) => a.venc - b.venc);
			const valem = minhas.filter((a) => !['vencida', 'cancelada'].includes(situacaoDa(a)));
			if (!minhas.length) return { resposta: 'Não achei nenhuma assinatura ligada ao seu Discord. Se você comprou uma, abra um ticket para a equipe conferir.', registro: 'nenhuma' };
			const lista = [...valem, ...minhas.filter((a) => !valem.includes(a)).slice(-3)].slice(0, 8);
			return { resposta: valem.length === 1 ? `A sua assinatura de **${trecho(nomeDa(valem[0]), 60)}** ${falta(valem[0])}.` : valem.length ? `Você tem ${plural(valem.length, 'assinatura em andamento', 'assinaturas em andamento')}.` : 'Nenhuma assinatura sua está valendo agora.', dados: lista.map(paraAIa).join('\n'), blocos: [lista.map((a) => linha(a, false)).join('\n')], registro: `${valem.length} em andamento` };
		},
	},
	{
		id: 'assinaturas_dos_clientes',
		nome: 'Assinaturas dos clientes',
		paraQue: 'para a equipe: assinaturas de streaming dos clientes, as que vencem logo e as vencidas',
		emoji: 'calendario',
		categoria: 'consulta',
		nivel: 3,
		funcao: 'streamings',
		reservada: true,
		parametros: [
			{ nome: 'filtro', oQue: 'sem isto, as em andamento', opcoes: ['perto de vencer', 'vencidas', 'em andamento', 'canceladas'] },
			{ nome: 'busca', oQue: 'o código (ST-0001), o serviço ou o Discord ID', max: 80 },
		],
		pistas: /\bassinaturas?\b.*\b(?:vencem|vencendo|vencidas|clientes)\b/,
		parada: (guild) => (lerConfig(guild.id).ativo ? null : 'a administração de streamings está desligada'),
		executar({ guild }, { filtro, busca }) {
			const serve = (s: Situacao) => (filtro === 'perto de vencer' ? s === 'proxima' : filtro === 'vencidas' ? s === 'vencida' : filtro === 'canceladas' ? s === 'cancelada' : busca && !filtro ? true : s !== 'vencida' && s !== 'cancelada');
			const lista = (busca ? procurar(guild.id, busca) : listar(guild.id)).filter((a) => serve(situacaoDa(a))).sort((a, b) => a.venc - b.venc);
			const logo = listar(guild.id).filter((a) => situacaoDa(a) === 'proxima').length;
			const resposta = `${lista.length ? plural(lista.length, 'assinatura', 'assinaturas') : 'Nenhuma assinatura'}${filtro ? ` (${filtro})` : busca ? ' com essa busca' : ' em andamento'}. ${logo ? `${plural(logo, 'vence', 'vencem')} nos próximos 7 dias.` : 'Nenhuma vence nos próximos 7 dias.'}`;
			return { resposta, dados: [resposta, ...lista.slice(0, 15).map(paraAIa)].join('\n'), blocos: lista.length ? [lista.slice(0, 12).map((a) => linha(a, true)).join('\n')] : [], registro: resposta };
		},
	},
);
