import { ButtonStyle, MessageFlags, type MessageCreateOptions } from 'discord.js';
import { icone, type NomeIcone } from '../../emojis';
import { escrito } from '../../logs/registrar';
import { segundos } from '../../util/texto';
import { botao, botaoLink, container, linha, separador, texto } from '../../util/ui';
import { preencher } from '../dados';
import { ID_AUTDM } from '../ids';
import { avisoPadrao, type TextoDoAviso } from './dados';

/** O que o cliente lê na DM. O que é obrigatório (o motivo, os servidores, como entrar) não depende do texto da equipe. */

export const VARIAVEIS = 'Aceita {servidor}, {reserva}, {motivo} e {pessoa}. Sem links: o convite já vai no botão.';
/** Um aviso de emergência com outro link é o que um golpista mandaria: o único link é o convite oficial. */
export const temLink = (t: string): boolean => /(?:https?:|www\.|discord(?:app)?\.(?:gg|com|new)|\.gg\/|\]\s*\()/i.test(t);

/** O que a equipe escreve ao começar. */
export const MAX_MOTIVO = 300;
const emMensagem = (c: ReturnType<typeof container>): MessageCreateOptions => ({ components: [c], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });
const mensagem = (itens: Parameters<typeof container>[0], cor: number) => emMensagem(container(itens, cor));
const AZUL = 0x5865f2;
const VERDE = 0x57f287;

export interface DadosDoConvite {
	migracao: number;
	/** Os nomes dos dois servidores e o da pessoa, como estão no Discord. */
	servidor: string;
	reserva: string;
	pessoa: string;
	motivo: string;
	/** O principal está fora do ar agora? */
	fora: boolean;
	convite: { codigo: string; ate: number };
	/** Quando a pessoa autorizou (null = numa simulação ou na página, agora). */
	autorizouEm: number | null;
	principalId: string;
	aviso: TextoDoAviso;
}
export const linkDoConvite = (codigo: string) => `https://discord.gg/${codigo}`;

/** O que a pessoa lê: o texto da equipe, o que é sempre dito, e o rodapé. */
function textosDoConvite(d: DadosDoConvite, aviso: TextoDoAviso, comIcones: boolean): [daEquipe: string, fixo: string, rodape: string] {
	const i = (n: NomeIcone) => (comIcones ? `${icone(n)} ` : '');
	const valores = { servidor: escrito(d.servidor, 80), reserva: escrito(d.reserva, 80), motivo: escrito(d.motivo, 300), pessoa: escrito(d.pessoa, 40) };
	const com = (t: string) => preencher(t, valores);
	return [
		`## ${i('raid')}${com(aviso.titulo)}\n${com(aviso.texto)}`,
		[
			`${i('info')}**Motivo** · ${valores.motivo}`,
			`${i('fechar')}**Servidor principal** · ${valores.servidor}: ${d.fora ? 'indisponível agora' : 'está sendo trocado pelo servidor reserva'}`,
			`${i('escudo')}**Servidor de contingência** · ${valores.reserva}`,
			`${i('entrada')}**Como entrar** · toque em **Entrar no servidor** e confirme no Discord. O convite é só seu, serve para uma entrada e vale até <t:${segundos(d.convite.ate)}:f>.`,
			`${i('suporte')}**Atendimento** · ${com(aviso.atendimento)}.`,
		].join('\n'),
		`-# ${d.autorizouEm ? `Você autorizou este aviso em <t:${segundos(d.autorizouEm)}:D>.` : 'Você autorizou este aviso.'} Eu nunca peço senha, código ou pagamento por aqui.`,
	];
}
/** Uma mensagem leva até 4000 caracteres, e a prévia do painel ainda tem o título da tela. */
const O_QUE_CABE = 3500;
const tamanho = (d: DadosDoConvite, aviso: TextoDoAviso) => textosDoConvite(d, aviso, true).join('').length;
/** O texto da equipe, se couber com os nomes e o motivo de agora (cada símbolo conta em dobro). Senão, o padrão. */
const oQueCabe = (d: DadosDoConvite): TextoDoAviso => (tamanho(d, d.aviso) > O_QUE_CABE ? avisoPadrao() : d.aviso);
/** `previa`: no painel, os botões aparecem desligados. */
function montar(d: DadosDoConvite, aviso: TextoDoAviso, comIcones: boolean, previa = false) {
	const emoji = (n: NomeIcone) => (comIcones ? icone(n) : undefined);
	const [daEquipe, fixo, rodape] = textosDoConvite(d, aviso, comIcones);
	return container(
		[
			texto(daEquipe),
			separador(),
			texto(fixo),
			texto(rodape),
			separador(),
			linha(
				botaoLink('Entrar no servidor', linkDoConvite(d.convite.codigo), emoji('entrada')).setDisabled(previa),
				botao(`${ID_AUTDM.novo}:${d.migracao}`, 'Gerar outro convite', { emoji: emoji('repetir'), desativado: previa }),
				botao(`${ID_AUTDM.revogar}:${d.principalId}`, 'Revogar autorização', { emoji: emoji('sem_link'), desativado: previa }),
			),
		],
		AZUL,
	);
}
/** Se o Discord recusar o texto da equipe ou um ícone, vai a versão simples: numa emergência, o convite tem que chegar. */
export const mensagemDoConvite = (d: DadosDoConvite) => ({ completa: emMensagem(montar(d, oQueCabe(d), true)), simples: () => emMensagem(montar(d, avisoPadrao(), false)) });

/** Como o cliente vai ver, para o painel. */
export function previaDoConvite(d: Pick<DadosDoConvite, 'servidor' | 'reserva' | 'pessoa' | 'principalId' | 'aviso' | 'fora'>) {
	const exemplo = { ...d, migracao: 0, motivo: 'o motivo que a equipe escrever ao começar', convite: { codigo: 'exemplo', ate: Date.now() + 7 * 86_400_000 }, autorizouEm: Date.now() };
	return montar(exemplo, oQueCabe(exemplo), true, true);
}
/** O que impede este texto de virar o aviso (null = nada). Conto com os maiores nomes e o maior motivo. */
export function problemaDoAviso(aviso: TextoDoAviso): string | null {
	if (!aviso.titulo.trim() || !aviso.texto.trim() || !aviso.atendimento.trim()) return 'preencha os três campos';
	if (Object.values(aviso).some(temLink)) return 'tire o link: numa emergência, o único link da mensagem é o convite oficial, para ninguém confundir com um golpe';
	const [nome, motivo] = ['x'.repeat(100), 'x'.repeat(MAX_MOTIVO)];
	const total = tamanho({ migracao: 0, servidor: nome, reserva: nome, pessoa: nome, motivo, fora: false, convite: { codigo: '', ate: Date.now() }, autorizouEm: Date.now(), principalId: '', aviso }, aviso);
	return total > O_QUE_CABE ? `ficou grande demais para uma mensagem do Discord: tire uns ${total - O_QUE_CABE} caracteres (o {motivo} pode ter até ${MAX_MOTIVO})` : null;
}

/** A resposta de quem pediu outro convite. */
export const respostaDoConvite = (d: Pick<DadosDoConvite, 'reserva' | 'convite'>): string =>
	`## ${icone('entrada')} O seu convite\nToque no botão para entrar em **${escrito(d.reserva, 80)}**. Ele é só seu, serve para uma entrada e vale até <t:${segundos(d.convite.ate)}:f>.`;

/** O comprovante da autorização: também é por ele que a pessoa pede o convite se o servidor sumir. */
export const comprovante = (d: { principalId: string; servidor: string; em: number; pagina: string | null }): MessageCreateOptions =>
	mensagem(
		[
			texto(
				[
					`## ${icone('sucesso')} Autorização registrada`,
					`Você autorizou **${escrito(d.servidor, 80)}** a te mandar aqui o convite do servidor reserva, se o principal cair, for invadido ou precisar ser trocado.`,
				].join('\n'),
			),
			separador(),
			texto(
				[
					`${icone('calendario')} **Quando** · <t:${segundos(d.em)}:f>`,
					`${icone('entrada')} **Quem entra é você** · eu mando o convite, e só você decide entrar.`,
					`${icone('info')} **Guarde esta mensagem** · se o servidor sumir, toque em **Preciso do convite**.${d.pagina ? ` Se eu não responder, abra ${d.pagina}` : ''}`,
				].join('\n'),
			),
			texto('-# Mudou de ideia? Toque em **Revogar autorização** quando quiser: nada mais muda para você.'),
			separador(),
			linha(botao(`${ID_AUTDM.preciso}:${d.principalId}`, 'Preciso do convite', { estilo: ButtonStyle.Primary, emoji: icone('entrada') }), botao(`${ID_AUTDM.revogar}:${d.principalId}`, 'Revogar autorização', { emoji: icone('sem_link') })),
		],
		VERDE,
	);
