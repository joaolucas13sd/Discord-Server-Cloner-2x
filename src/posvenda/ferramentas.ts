import type { Guild } from 'discord.js';
import { icone } from '../emojis';
import { declararFerramentas } from '../kiro/registro';
import { faltaDoSite, total } from '../pedidos/site';
import { listaCurta, plural } from '../util/texto';
import { trecho } from '../util/ui';
import { lerEntregas, lerFeedback, listarCiclos } from './dados';
import { buscarEntregas, totaisDasEntregas } from './no-site';

/** As entregas e os pedidos de avaliação que saem pela DM: só os números e os motivos das falhas. O conteúdo entregue nunca passa por aqui. */

const ligado = (guild: Guild) => lerEntregas(guild.id).ativo || lerFeedback(guild.id).ativo;

declararFerramentas('Pós-venda', {
	id: 'entregas_por_dm',
	nome: 'Entregas e avaliações por DM',
	paraQue: 'para a equipe: quantas entregas na DM saíram, falharam ou precisam da equipe, e quantos clientes ainda não avaliaram',
	emoji: 'entrega',
	categoria: 'consulta',
	nivel: 3,
	funcao: 'posvenda',
	reservada: true,
	pistas: /\bentregas?\b.*\b(?:dm|falh\w+|pendentes?)\b/,
	parada: (guild) => (ligado(guild) ? (faltaDoSite(guild.id).length ? 'o site não está conectado a este servidor' : null) : 'as entregas e os pedidos de avaliação por DM estão desligados'),
	andamento: 'Perguntando ao site como estão as entregas',
	async executar({ guild }) {
		const linhas: string[] = [];
		const paraAIa: string[] = [];
		const falhas: string[] = [];
		let resposta = 'As entregas por DM estão desligadas neste servidor.';
		if (lerEntregas(guild.id).ativo) {
			const [, comFalha] = await Promise.all([totaisDasEntregas.atualizar(30_000), buscarEntregas({ status: 'falha_no_envio' }).catch(() => [])]);
			const t = totaisDasEntregas.ver()!.v;
			const n = (...nomes: string[]) => total(t, ...nomes);
			const [equipe, falhou, entregue] = [n('intervencao', 'intervencoes', 'precisam_da_equipe', 'precisam', 'equipe'), n('falha_no_envio'), n('entregue_por_dm')];
			const emTexto = (x: number | null) => (x === null ? 'o site não informou' : x.toLocaleString('pt-BR'));
			const sabidos = ([[entregue, plural(entregue ?? 0, 'feita', 'feitas')], [falhou, `${emTexto(falhou)} com falha`], [equipe, `${emTexto(equipe)} esperando a equipe`]] as const).filter(([x]) => x !== null).map(([, t]) => t);
			resposta = sabidos.length ? `Entregas na DM: ${listaCurta(sabidos, 3)}.` : 'O site não informou os números das entregas agora.';
			linhas.push(`${icone('sucesso')} **Entregues:** ${emTexto(entregue)}`, `${icone('aviso')} **Falhas:** ${emTexto(falhou)}`, `${icone('suporte')} **Precisam da equipe:** ${emTexto(equipe)}`, `${icone('ampulheta')} **Para preparar:** ${emTexto(n('aguardando_preparacao'))} · **prontas para sair:** ${emTexto(n('pronto_para_entrega'))}`);
			falhas.push(...comFalha.slice(0, 8).map((e) => `${trecho(e.numero, 40)} · ${trecho(e.produto, 60)}: ${trecho(e.motivo ?? 'sem motivo', 100)}`));
			paraAIa.push(...falhas.map((f) => `Falha: ${f}`));
		}
		if (lerFeedback(guild.id).ativo) {
			const ciclos = listarCiclos();
			const esperam = ciclos.filter((c) => c.status === 'pendente').length;
			const feitos = ciclos.filter((c) => c.status === 'concluido').length;
			linhas.push(`${icone('estrela')} **Avaliações pedidas:** ${plural(esperam, 'cliente ainda não avaliou', 'clientes ainda não avaliaram')} · ${plural(feitos, 'avaliou', 'avaliaram')}`);
			paraAIa.push(`Pedidos de avaliação: ${esperam} esperando, ${plural(feitos, 'avaliado', 'avaliados')}`);
		}
		return { resposta, dados: [resposta, ...paraAIa].join('\n'), blocos: [linhas.join('\n'), ...(falhas.length ? [`### ${icone('aviso')} Falhas no envio\n${falhas.map((f) => `- ${f}`).join('\n')}`] : [])], registro: resposta };
	},
});
