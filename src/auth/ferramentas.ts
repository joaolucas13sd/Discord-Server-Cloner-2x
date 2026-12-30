import { ButtonStyle } from 'discord.js';
import { icone } from '../emojis';
import { semMarcacao } from '../historico/exportar';
import { declararFerramentas } from '../kiro/registro';
import { plural, segundos } from '../util/texto';
import { botao, trecho } from '../util/ui';
import { faltaNoLogin } from './acoes';
import { problemasDoAuth } from './ajustes';
import { problemaDoBanco } from './banco';
import { contaDe, contagem, quantasPendentes } from './contas';
import { estaLigado, lerConfig, preencher } from './dados';
import { estatisticas } from './eventos';
import { ID_AUTH, ID_VERIF } from './ids';
import { autorizacaoNaConta } from './migracao/autorizacao';
import { contarAutorizacoes } from './migracao/dados';
import { naTelaDoAuth } from './migracao/painel';
import { pertoDeVencer } from './publico';
import { textoPuro } from './sessoes';

/** A verificação pelo Kiro. Ele só mostra: verificar, autorizar e configurar é nos botões, com as conferências de cada um. */

const SEM_BANCO = 'não consigo ver as contas verificadas agora';

declararFerramentas(
	'Auth',
	{
		id: 'minha_verificacao',
		nome: 'A minha verificação',
		paraQue: 'se a conta do Discord da pessoa já está verificada neste servidor, até quando vale, como se verificar e para que serve',
		emoji: 'verificado',
		categoria: 'consulta',
		nivel: 5,
		pessoal: true,
		noTicket: 'assunto',
		// "Pode me verificar o status do pedido?" fala de outra coisa
		pistas: /\bme verific(?:ar|o|ei|ou)\b(?! (?:os?|as?|se|um|uma|meus?|minhas?|isso|esse|essa)\b)|\bminha verificacao\b|\bverificar (?:a )?minha conta\b|\b(?:estou|to|sou) verificad[oa]\b/,
		parada: (guild) => (problemaDoBanco() ? SEM_BANCO : estaLigado(guild.id) ? null : 'este servidor não usa a verificação de contas'),
		executar({ guild, member }) {
			const c = contaDe(guild.id, member.id);
			const ativa = c?.situacao === 'ativa';
			const vencida = c?.situacao === 'expirada';
			const semLogin = faltaNoLogin(guild.client.user.id).length > 0;
			const renovar = !semLogin && pertoDeVencer(c);
			const reserva = ativa || vencida ? autorizacaoNaConta(guild.id, member.id) : null;
			const como = semLogin ? 'O login está fora do ar agora, e não é nada com a sua conta: tente mais tarde.' : 'Toque no botão e autorize na página oficial do Discord: eu só vejo o seu nome e o seu ID.';
			const resposta = ativa
				? `A sua conta está verificada${c.vale_ate === null ? '' : `, e vale até <t:${segundos(c.vale_ate)}:D>`}.${renovar ? ' Já dá para renovar.' : ''}`
				: `${vencida ? 'A sua verificação venceu.' : 'A sua conta ainda não está verificada neste servidor.'} ${como}`;
			const porque = preencher(lerConfig(guild.id).aparencia.porque, { servidor: guild.name });
			return {
				resposta,
				dados: [resposta, ...(porque ? [`Por que verificar: ${porque}`] : []), ...(reserva ? [reserva.linha] : []), 'A pessoa também vê e muda isso no botão do painel de verificação.'].map((t) => semMarcacao(textoPuro(t, guild))).join('\n'),
				blocos: reserva ? [reserva.linha] : [],
				botoes: [
					...(ativa || semLogin ? [] : [botao(ID_VERIF.comecar, vencida ? 'Verificar de novo' : 'Verificar minha conta', { estilo: ButtonStyle.Success, emoji: icone('verificado') })]),
					...(renovar ? [botao(ID_VERIF.renovar, 'Renovar', { estilo: ButtonStyle.Success, emoji: icone('repetir') })] : []),
					...(reserva ? [reserva.botao] : []),
				],
				registro: ativa ? 'conta verificada' : vencida ? 'verificação vencida' : 'conta ainda não verificada',
			};
		},
	},
	{
		id: 'situacao_do_auth',
		nome: 'Verificação de contas (Auth)',
		paraQue: 'quantas contas estão verificadas, por que alguns logins não terminaram, o que falta configurar no Auth e como está a migração de emergência',
		emoji: 'verificado',
		categoria: 'consulta',
		nivel: 2,
		funcao: 'auth',
		pistas: /\bauth\b|\b(?:contas?|pessoas?|membros) (?:ja )?(?:verificad[ao]s?|se verificaram)\b|\bservidor reserva\b|\bmigracao\b/,
		parada: () => (problemaDoBanco() ? SEM_BANCO : null),
		executar({ guild, lugar }) {
			const ligada = estaLigado(guild.id);
			const n = contagem(guild.id);
			const e = estatisticas(guild.id);
			const a = contarAutorizacoes(guild.id);
			const esperando = quantasPendentes(guild.id);
			const naoQuerem = a.recusada + a.revogada;
			const problemas = ligada ? problemasDoAuth(guild) : faltaNoLogin(guild.client.user.id).map((f) => `falta ${f}`);
			const resposta = `A verificação está ${ligada ? 'ligada' : 'desligada'}, com ${plural(n.ativa, 'conta verificada', 'contas verificadas')}.${problemas.length ? ` ${plural(problemas.length, 'ponto precisa', 'pontos precisam')} de atenção.` : ''}`;
			const linhas = [
				`${icone('usuarios')} **Verificadas** · ${e.hoje} nas últimas 24 horas · ${e.semana} em 7 dias · ${e.mes} em 30 dias`,
				`${icone('grafico')} **Logins em 30 dias** · ${e.concluidas} de ${e.iniciadas} terminaram`,
				...(n.expirada || n.desvinculada || esperando ? [`${icone('relogio')} **Contas** · ${plural(n.expirada, 'vencida', 'vencidas')} · ${plural(n.desvinculada, 'desvinculada', 'desvinculadas')} · ${esperando} esperando cargo`] : []),
				`${icone('escudo')} **Convite do servidor reserva** · ${plural(a.aceita, 'autorizou', 'autorizaram')} · ${plural(naoQuerem, 'não quer', 'não querem')} · ${a.semResposta} sem resposta`,
				naTelaDoAuth(guild).linha,
			];
			return {
				resposta,
				dados: [resposta, ...linhas, ...e.motivos.map((m) => `Login que não terminou: ${m.motivo} (${m.n})`), ...problemas.map((p) => `Problema: ${p}`)].map((t) => semMarcacao(textoPuro(t, guild))).join('\n'),
				blocos: [[...linhas, ...problemas.slice(0, 5).map((p) => `-# ${icone('aviso')} ${trecho(p, 300)}`)].join('\n')],
				botoes: lugar.audiencia === 0 ? [botao(ID_AUTH.inicio, 'Abrir o Auth', { emoji: icone('verificado') })] : [],
			};
		},
	},
);
