import { MessageFlags, SectionBuilder, ThumbnailBuilder, escapeMarkdown, type Guild, type MessageCreateOptions } from 'discord.js';
import { blocosDeTexto } from '../anuncio/mensagem';
import { trocarAtalhos } from '../emojis';
import { escrito } from '../logs/registrar';
import type { Sorteio } from '../tipos';
import { segundos } from '../util/texto';
import { botaoLink, container, linha, separador, texto, type ItemDoContainer } from '../util/ui';
import { COR_SORTEIO, linkDoSorteio } from './mensagem';
import { esperaProva, type Aviso, type Validacao } from './validacao';

/** O que o ganhador lê na DM, do pedido do print até a entrega. */

const DM = { flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] as never[] } };
const TRACO = '━━━━━━━━━━━━━━━━━━━━';

/** Um texto que só esta mensagem tem: se eu cair no meio do envio, é por ele que descubro se ela saiu. */
export const marcaDoAviso = (n: number) => `aviso nº ${n}.`;
export const marcaDoPremio = (id: number) => `prêmio nº ${id}.`;

const premioDe = (v: Validacao) => `🎁 **Prêmio:** ${escrito(v.premio, 200)}`;
/** O que o print precisa mostrar, com as palavras da equipe. */
const oQueMostrar = (v: Validacao) => [
	...(v.pedido ? [`📋 **Requisito do sorteio:**\n${v.pedido}`] : []),
	'O print deverá mostrar claramente as informações necessárias para a validação.',
];
const comPrazo = (v: Validacao) => (v.prazo ? [`⏳ Você tem até <t:${segundos(v.prazo)}:f> (<t:${segundos(v.prazo)}:R>).`] : []);
const PARA_ENVIAR = '-# Envie a imagem aqui mesmo, nesta conversa.';

/** Sem uma mensagem própria, quem entrega é a equipe. */
const pelaEquipe = (s: Sorteio | null, guild: Guild) => (s?.diario && s.premio?.texto ? trocarAtalhos(s.premio.texto, guild) : 'A equipe vai entregar o seu prêmio e fala com você. Se precisar, chame a equipe no servidor.');

function blocosDoAviso(a: Pick<Aviso, 'tipo' | 'texto'>, v: Validacao, s: Sorteio | null, guild: Guild): string[] {
	switch (a.tipo) {
		case 'pedido':
			return [
				`## 🎉 PARABÉNS! VOCÊ GANHOU!\nVocê foi o vencedor do sorteio:\n${premioDe(v)}`,
				'Antes de receber seu prêmio, precisamos confirmar se você cumpriu todos os requisitos do sorteio.',
				['📸 **Envie um print comprovando que você cumpriu o requisito solicitado.**', ...oQueMostrar(v)].join('\n\n'),
				['Após enviar sua prova, aguarde a análise da administração.', ...comPrazo(v), '⚠️ Seu prêmio somente será liberado após a aprovação.', PARA_ENVIAR].join('\n'),
			];
		case 'analise':
			return [`## 🎉 PARABÉNS! VOCÊ GANHOU!\nVocê foi o vencedor do sorteio:\n${premioDe(v)}`, 'A administração está conferindo a sua participação. Você não precisa enviar nada agora.\n⚠️ Seu prêmio somente será liberado após a aprovação.'];
		case 'aprovada':
			return [
				v.print
					? '## ✅ SUA PROVA FOI APROVADA!\nA administração confirmou que você cumpriu os requisitos do sorteio.'
					: '## ✅ SEU PRÊMIO FOI APROVADO!\nA administração confirmou a sua vitória no sorteio.',
				`${premioDe(v)}\n${v.metodo === 'equipe' ? pelaEquipe(s, guild) : 'Seu prêmio está sendo preparado para entrega!'}`,
			];
		case 'equipe':
			return ['## 🎁 SEU PRÊMIO ESTÁ APROVADO!', `${premioDe(v)}\n${pelaEquipe(s, guild)}`];
		case 'rejeitada':
			return [
				'## ⚠️ SUA PROVA PRECISA SER REVISADA!\nA administração não conseguiu validar sua comprovação.',
				[premioDe(v), `**Motivo:** ${escrito(a.texto, 1000)}`].join('\n'),
				esperaProva(v) ? ['Envie uma nova imagem seguindo as orientações para continuar.', ...comPrazo(v), PARA_ENVIAR].join('\n') : 'Aguarde: a administração avisa por aqui se você puder enviar outra imagem.',
			];
		case 'nova_prova':
			return [
				'## 📋 PRECISAMOS DE UMA NOVA PROVA\nA administração analisou o seu envio e precisa de outra imagem.',
				[premioDe(v), `**O que corrigir:** ${escrito(a.texto, 1000)}`].join('\n'),
				['Seu prêmio continua reservado enquanto você envia a nova imagem.', ...comPrazo(v), PARA_ENVIAR].join('\n'),
			];
		case 'prazo':
			return ['## ⌛ O PRAZO TERMINOU', `${premioDe(v)}\nNão recebi a sua comprovação a tempo. Se você acha que houve um engano, fale com a equipe no servidor.`];
	}
}

const PEDE_IMAGEM: readonly Aviso['tipo'][] = ['pedido', 'rejeitada', 'nova_prova'];

export function dmDoAviso(guild: Guild, a: Aviso, v: Validacao, s: Sorteio | null): { completa: MessageCreateOptions; simples: () => MessageCreateOptions } {
	const blocos = blocosDoAviso(a, v, s, guild);
	const montar = (botao: boolean): MessageCreateOptions => ({
		...DM,
		components: [
			container(
				[
					texto(blocos[0]),
					...blocos.slice(1).flatMap((b) => [separador(), texto(b)]),
					...(botao && v.link && PEDE_IMAGEM.includes(a.tipo) ? [linha(botaoLink('Ver os requisitos', v.link, '🔗'))] : []),
					texto(`-# Sorteio de **${escapeMarkdown(guild.name)}** · ID \`${v.sorteio}\` · ${marcaDoAviso(a.n)}`),
				],
				COR_SORTEIO,
			),
		],
	});
	return { completa: montar(true), simples: () => montar(false) };
}

/** O prêmio, como chega na DM de quem ganhou. Só sai depois da aprovação. */
export function dmDoPremio(guild: Guild, v: Validacao, s: Sorteio, premio: string): { completa: MessageCreateOptions; simples: () => MessageCreateOptions } {
	const topo = `## 🎁 SEU PRÊMIO CHEGOU!\nParabéns! Aqui está o prêmio do sorteio **${escapeMarkdown(s.titulo)}** de **${escapeMarkdown(guild.name)}**.`;
	const icon = guild.iconURL({ size: 256 });
	const link = linkDoSorteio(s);
	const blocos = blocosDeTexto(trocarAtalhos(premio, guild));
	const montar = (comFoto: boolean): MessageCreateOptions => {
		const itens: ItemDoContainer[] = [icon && comFoto ? new SectionBuilder().addTextDisplayComponents(texto(topo)).setThumbnailAccessory(new ThumbnailBuilder().setURL(icon)) : texto(topo)];
		for (const b of blocos) itens.push(separador(), texto(b));
		itens.push(separador(), texto(`-# Sorteio \`${s.id}\` · ${marcaDoPremio(v.id)}${link ? ` [Ver sorteio](${link})` : ''}`));
		return { ...DM, components: [container(itens, COR_SORTEIO)] };
	};
	return { completa: montar(true), simples: () => montar(false) };
}

/** As respostas ao que o ganhador escreve na DM. */
export const RESPOSTAS = {
	recebi: (v: Validacao, quantas: number) =>
		`### 📸 PROVA RECEBIDA!\n${premioDe(v)}\n${quantas === 1 ? 'Sua imagem foi enviada' : `Suas ${quantas} imagens foram enviadas`} para a administração. Aguarde a análise: eu aviso por aqui.\n${TRACO}\n⚠️ Seu prêmio somente será liberado após a aprovação.`,
	juntei: (v: Validacao) => `### 📸 IMAGEM ADICIONADA!\n${premioDe(v)}\nJuntei à prova que já está em análise.`,
	semImagem: (v: Validacao) => [`### 📸 PRECISO DE UMA IMAGEM`, premioDe(v), 'Uma mensagem sem imagem não vale como comprovação. Envie um print (PNG, JPG ou WEBP).', ...oQueMostrar(v), ...comPrazo(v)].join('\n'),
	emAnalise: (v: Validacao) => `### 🟠 AGUARDE A APROVAÇÃO\n${premioDe(v)}\n${v.print ? 'A administração já recebeu a sua prova e vai analisar.' : 'A administração está conferindo a sua participação. Você não precisa enviar nada.'} Eu aviso por aqui.`,
	aguarde: (v: Validacao) => `### 🔴 AGUARDE A ADMINISTRAÇÃO\n${premioDe(v)}\nSua prova não foi aceita, e no momento não posso receber outra. Eu aviso por aqui se a administração liberar um novo envio.`,
	prazo: (v: Validacao) => `### ⌛ O PRAZO TERMINOU\n${premioDe(v)}\nNão posso mais receber a comprovação. Fale com a equipe no servidor.`,
	falhou: (motivo: string) => `### ⚠️ NÃO CONSEGUI USAR A IMAGEM\n${motivo[0].toUpperCase()}${motivo.slice(1)}.`,
};
export const resposta = (t: string, mais: ItemDoContainer[] = []) => ({ ...DM, components: [container([texto(t), ...mais], COR_SORTEIO)] });
