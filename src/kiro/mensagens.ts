import { AttachmentBuilder, ButtonStyle, FileBuilder, type ButtonBuilder, type Message } from 'discord.js';
import { icone } from '../emojis';
import { anonimizar } from '../ia/anonimizar';
import { textoDoPainel } from '../ia/mensagem';
import { caber, emPartes } from '../util/texto';
import { COR_ATENCAO, COR_PERIGO, botao, container, encurtar, linha, painel, separador, texto, trecho, type ItemDoContainer, type Painel } from '../util/ui';
import type { RespostaDoKiro } from './cerebro';
import type { Pedido } from './confirmar';
import { nomeDoKiro } from './dados';
import { ID_KIB } from './ids';
import { lerMemoriaDe } from './memoria';
import type { FerramentaDeclarada } from './registro';

/** Como o Kiro aparece: a resposta com o que as ferramentas trouxeram, a confirmação e o andamento. */

/** Um painel, com o arquivo que vai junto. */
export type Mensagem = Painel & { files?: AttachmentBuilder[] };

/** O número do painel das respostas que ficam num canal: é como reconheço uma delas depois, mesmo se o bot reiniciar. */
const PAINEL_DO_KIRO = 5476;
export const comMarca = (m: Mensagem): Mensagem => (m.components[0]?.setId(PAINEL_DO_KIRO), m);
const temMarca = (m: Pick<Message, 'components'>) => (m.components[0] as { id?: number } | undefined)?.id === PAINEL_DO_KIRO;

/** Na conversa que a IA do ticket lê: o que uma resposta minha com painel dizia. null = a mensagem não é uma delas. */
export const falaDoKiro = (m: Pick<Message, 'components'>): string | null => (temMarca(m) ? anonimizar(encurtar(textoDoPainel(m), 700)) : null);

/** O Discord aceita 4000 letras por mensagem; sobra espaço para o cabeçalho e o rodapé. */
const MAX_TEXTO = 3500;
const MAX_BLOCOS = 9;

/** O texto e os blocos que cabem, sem cortar uma linha no meio. */
function queCabem(principal: string, blocos: readonly string[]): string[] {
	let resta = MAX_TEXTO;
	const cabem: string[] = [];
	for (const b of [principal, ...blocos.slice(0, MAX_BLOCOS)].filter((x) => x.trim())) {
		if (b.length <= resta) {
			cabem.push(b);
			resta -= b.length;
			continue;
		}
		const linhas = b.split('\n');
		const ficam = caber(linhas, resta - 60);
		// Uma tabela cortada ainda precisa ser fechada
		if (ficam.length) cabem.push(`${ficam.join('\n')}${(ficam.join('\n').match(/```/g) ?? []).length % 2 ? '\n```' : ''}\n-# … e mais ${linhas.length - ficam.length} linhas.`);
		break;
	}
	return cabem;
}

export function painelDaConfirmacao(p: Pedido, f: FerramentaDeclarada, aviso?: string): Mensagem {
	const critica = f.categoria === 'critica';
	return painel(
		container(
			[
				texto([`## ${icone(critica ? 'aviso' : f.emoji)} ${p.mudanca.titulo}`, ...(aviso ? [aviso] : []), '**O que vai mudar:**', ...caber(p.mudanca.linhas, 2800).map((l) => `${icone('seta')} ${l}`)].join('\n')),
				separador(),
				texto(critica ? `-# ${icone('cadeado')} Ação crítica: ao confirmar, você digita **${p.mudanca.palavra}**. Vale por 5 minutos.` : '-# Nada mudou ainda. Vale por 5 minutos.'),
				linha(botao(`${ID_KIB.sim}:${p.id}`, encurtar(p.mudanca.botao, 80), { estilo: critica ? ButtonStyle.Danger : ButtonStyle.Success, emoji: icone('check') }), botao(`${ID_KIB.nao}:${p.id}`, 'Cancelar', { emoji: icone('fechar') })),
			],
			critica ? COR_PERIGO : COR_ATENCAO,
		),
	);
}

/** `continuar`: numa conversa que só a pessoa vê. `lembrar`: o ID da preferência que espera o "Guardar". */
export function painelDaResposta(guildId: string, r: Pick<RespostaDoKiro, 'texto' | 'resultado' | 'lembrar'>, o: { pergunta?: string; continuar?: boolean; lembrar?: string } = {}): Mensagem {
	const itens: ItemDoContainer[] = [];
	if (o.pergunta !== undefined) itens.push(texto(`### ${icone('cerebro')} ${trecho(nomeDoKiro(guildId), 60)}${o.pergunta ? `\n-# ${icone('chat')} ${trecho(o.pergunta, 200)}` : ''}`));
	for (const [k, b] of queCabem(r.texto, r.resultado?.blocos ?? []).entries()) {
		if (k) itens.push(separador());
		itens.push(texto(b));
	}
	const { arquivo, botoes = [] } = r.resultado ?? {};
	if (arquivo) itens.push(new FileBuilder().setURL(`attachment://${arquivo.nome}`));
	for (const parte of emPartes(botoes, 5)) itens.push(linha(...parte));
	const rodape = [
		...(r.lembrar && o.lembrar ? [botao(`${ID_KIB.lembrar}:${o.lembrar}`, `Guardar: ${encurtar(r.lembrar, 60)}`, { estilo: ButtonStyle.Success, emoji: icone('cerebro') })] : []),
		...(o.continuar ? [botao(ID_KIB.continuar, 'Continuar a conversa', { emoji: icone('chat') })] : []),
	];
	return { ...painel(container(itens.length ? itens : [texto('Certo.')]), ...(rodape.length ? [linha(...rodape)] : [])), ...(arquivo ? { files: [new AttachmentBuilder(arquivo.conteudo, { name: arquivo.nome })] } : {}) };
}

/** O que o Kiro lembra da pessoa e os botões para apagar cada preferência. */
export function partesDaMemoria(guildId: string, pessoaId: string): { linhas: string[]; preferencias: ButtonBuilder[]; vazia: boolean } {
	const m = lerMemoriaDe(guildId, pessoaId);
	return {
		linhas: [
			m.preferencias.length ? '**Preferências que você guardou:**' : 'Nenhuma preferência guardada. Peça algo como "lembra que prefiro respostas curtas".',
			...m.preferencias.map((p) => `${icone('seta')} ${trecho(p.texto, 130)}`),
			`-# Da nossa conversa, guardo só as últimas mensagens, por 24 horas (${m.falas.length} agora), sem e-mail, telefone, chave nem código. Ninguém além de você usa essa memória.`,
		],
		preferencias: m.preferencias.map((p) => botao(`${ID_KIB.preferencia}:${p.id}`, `Apagar: ${p.texto}`.slice(0, 40), { emoji: icone('lixeira') })),
		vazia: !m.falas.length && !m.preferencias.length,
	};
}

export const painelDoAndamento = (t: string): Mensagem => painel(container([texto(`${icone('ampulheta')} ${t}`)]));
