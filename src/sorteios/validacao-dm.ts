import { type ButtonInteraction, type Client, type Guild, type Message, type StringSelectMenuInteraction } from 'discord.js';
import { servidorPronto } from '../util/discord';
import { buscarUsuario } from '../util/membros';
import { comTrava } from '../util/trava';
import { FLAGS_PAINEL, encurtar, linha, lista, opcao } from '../util/ui';
import { ErroDeUsuario, explicarErro } from '../util/validacao';
import { problema, todos } from './banco';
import { ID_SRTVDM } from './ids';
import { ESTADOS, MAX_IMAGENS, daPessoa, emAnalise, esperaProva, passosDe, receberProva, type Validacao } from './validacao';
import { rodadaDoCanal } from './validacao-canal';
import { RESPOSTAS, resposta } from './validacao-mensagens';

/** A conversa do ganhador com o bot: recebe o print na DM e liga à validação certa. */

/** O que o Discord diz que é imagem. O arquivo é conferido por dentro quando chega (validacao.ts). */
const imagensDa = (m: Message) => [...m.attachments.values()].filter((a) => (a.contentType ? a.contentType.startsWith('image/') : /\.(?:png|jpe?g|webp)$/i.test(a.name ?? '')));
const aceita = (v: Validacao) => esperaProva(v) || (emAnalise(v) && v.print === 1);

/** Uma explicação por minuto para cada pessoa: quem conversa muito não recebe a mesma resposta a cada linha. */
const explicado = new Map<string, number>();
function podeExplicar(pessoa: string): boolean {
	const agora = Date.now();
	for (const [id, em] of explicado) if (agora - em > 60_000) explicado.delete(id);
	if (explicado.has(pessoa)) return false;
	explicado.set(pessoa, agora);
	return true;
}

/** Uma mensagem que chegou fora de um servidor. Quem não ganhou nada fica sem resposta, como sempre foi. */
export async function aoMensagemNaDm(m: Message): Promise<void> {
	if (m.inGuild() || m.guildId || m.author.bot || problema()) return;
	const minhas = daPessoa(m.author.id).filter((v) => servidorPronto(m.client, v.guild));
	if (!minhas.length) return;
	const responder = async (t: string, mais?: Parameters<typeof resposta>[1]) => {
		if (m.channel.isSendable()) await m.channel.send(resposta(t, mais));
	};
	const imagens = imagensDa(m);
	const abertas = minhas.filter(aceita);
	if (!imagens.length || !abertas.length) {
		const v = minhas.find(esperaProva) ?? minhas.find(emAnalise) ?? minhas.at(-1)!;
		if (!podeExplicar(m.author.id)) return;
		return responder(esperaProva(v) ? RESPOSTAS.semImagem(v) : emAnalise(v) ? RESPOSTAS.emAnalise(v) : v.estado === 'prazo' ? RESPOSTAS.prazo(v) : RESPOSTAS.aguarde(v));
	}
	// Se só uma espera a imagem, é dela
	const esperando = abertas.filter(esperaProva);
	const unica = esperando.length === 1 ? esperando[0] : abertas.length === 1 ? abertas[0] : null;
	if (unica) return responder(await guardar(m.client as Client<true>, unica, m));
	await responder('### 📸 DE QUAL SORTEIO É ESTA IMAGEM?\nVocê tem mais de um prêmio esperando a comprovação. Escolha abaixo.', [
		linha(lista(`${ID_SRTVDM.escolher}:${m.id}`, ...(esperando.length ? esperando : abertas).slice(0, 25).map((v) => opcao(String(v.id), encurtar(v.premio, 90), { emoji: '🎁', descricao: `Sorteio ${v.sorteio} · ${ESTADOS[v.estado].nome}` }))).setPlaceholder('Escolha o prêmio')),
	]);
}

/** Guarda as imagens da mensagem nesta validação e devolve o que dizer. */
const guardar = (client: Client<true>, v: Validacao, m: Message): Promise<string> =>
	comTrava(`prova:${v.id}`, async () => {
		const guild = servidorPronto(client, v.guild);
		if (!guild) return RESPOSTAS.falhou('o servidor do sorteio está fora do ar agora: envie de novo daqui a pouco');
		const imagens = imagensDa(m);
		try {
			const r = await receberProva(guild, v.id, imagens.slice(0, MAX_IMAGENS + 1).map(({ url, size }) => ({ url, size })));
			void rodadaDoCanal(guild).catch((e) => console.error(`🎁 Sorteios: não consegui levar a prova ao canal: ${explicarErro(e)}`));
			return r.juntou ? RESPOSTAS.juntei(r.validacao) : RESPOSTAS.recebi(r.validacao, imagens.length);
		} catch (e) {
			if (!(e instanceof ErroDeUsuario)) console.warn(`🎁 Sorteios: não consegui guardar uma prova: ${explicarErro(e)}`);
			return RESPOSTAS.falhou(e instanceof ErroDeUsuario ? e.message : 'algo falhou aqui: envie a imagem de novo');
		}
	});

/** O ganhador escolheu de qual sorteio é a imagem que ele já mandou. */
export async function tratarDm(i: ButtonInteraction | StringSelectMenuInteraction): Promise<void> {
	if (!i.isStringSelectMenu()) return;
	const mostrar = (t: string) => i.editReply({ ...resposta(t), flags: FLAGS_PAINEL });
	await i.deferUpdate();
	const v = problema() ? undefined : daPessoa(i.user.id).find((x) => String(x.id) === i.values[0]);
	if (!v || !aceita(v)) return void (await mostrar(RESPOSTAS.falhou('esta validação não está esperando uma imagem agora')));
	// A imagem está na mensagem dela: busco de novo, porque o link antigo pode ter vencido
	const dm = i.channel ?? (await i.user.createDM());
	const m = await dm.messages.fetch(i.customId.split(':')[2]).catch(() => null);
	if (!m || m.author.id !== i.user.id || !imagensDa(m).length) return void (await mostrar(RESPOSTAS.falhou('não achei mais a imagem: envie de novo')));
	await mostrar(await guardar(i.client, v, m));
}

/**
 * O que chegou na DM enquanto o bot estava desligado: o Discord não avisa depois. Olho só a conversa de quem está devendo
 * uma prova, e só o que é mais novo que o último acontecimento e ainda não teve resposta.
 */
export async function procurarPerdidas(guild: Guild): Promise<void> {
	const pessoas = new Set(todos<Validacao>("SELECT * FROM validacoes WHERE guild = ? AND estado IN ('aguardando_prova', 'nova_prova', 'rejeitada')", guild.id).filter(esperaProva).map((v) => v.pessoa));
	for (const pessoa of pessoas) {
		try {
			const desde = Math.min(...daPessoa(pessoa).filter(esperaProva).map((v) => passosDe(v.id).at(-1)?.em ?? v.ganhou));
			const dm = await (await buscarUsuario(guild.client, pessoa))?.createDM();
			if (!dm) continue;
			const ultimas = [...(await dm.messages.fetch({ limit: 20, cache: false })).values()].sort((a, b) => a.createdTimestamp - b.createdTimestamp);
			const respondi = ultimas.filter((m) => m.author.id === guild.client.user.id).at(-1)?.createdTimestamp ?? 0;
			for (const m of ultimas) if (m.author.id === pessoa && m.createdTimestamp > Math.max(desde, respondi) && imagensDa(m).length) await aoMensagemNaDm(m);
		} catch (e) {
			console.warn(`🎁 Sorteios: não consegui olhar a DM de um ganhador: ${explicarErro(e)}`);
		}
	}
}
