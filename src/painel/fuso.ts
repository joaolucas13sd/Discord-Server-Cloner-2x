import { seguirFusoDoBot } from '../agendamentos/agendador';
import { icone } from '../emojis';
import { registrarEvento } from '../logs/registrar';
import { ehDonoDoBot } from '../permissoes';
import { FUSOS, escreverData, fusoDoBot, mudarFuso, nomeDoFuso } from '../util/tempo';
import { botao, container, linha, lista, maiuscula, mostrar, opcao, painel, separador, texto, type Componente, type Painel } from '../util/ui';
import { ID_CFG } from './ids';

/** Configurações → Fuso horário: um só para o bot inteiro. */

/** Vale para o bot inteiro, como a cor dos ícones: só o dono do servidor ou o do bot muda. */
const podeMudar = async (i: Componente) => i.user.id === i.guild.ownerId || (await ehDonoDoBot(i.client, i.user.id));

export function painelFuso(pode: boolean, aviso?: string): Painel {
	const atual = fusoDoBot();
	const agora = Date.now();
	const topo = [`## ${icone('relogio')} Fuso horário`, `${icone('seta')} ${maiuscula(nomeDoFuso())} · agora são **${escreverData(agora, 'hora')}**`];
	if (aviso) topo.push(aviso);
	// O do arquivo .env pode ser um que não está na lista
	const opcoes = FUSOS.some((f) => f.id === atual) ? FUSOS : [{ id: atual, cidade: atual, onde: 'O que está em uso' }, ...FUSOS];
	return painel(
		container([
			texto(topo.join('\n')),
			separador(),
			texto(
				[
					'Vale para o bot inteiro: mensagens automáticas, Lock-Unlock, sorteio diário, atendimento dos tickets e as datas que eu escrevo.',
					'-# Ao trocar, o que já está marcado continua na mesma hora, no fuso novo: o que sai às 18:00 continua saindo às 18:00.',
					...(pode ? [] : [`-# ${icone('cadeado')} Só o dono do servidor ou o do bot muda o fuso.`]),
				].join('\n'),
			),
			linha(
				lista(ID_CFG.escolherFuso, ...opcoes.map((f) => opcao(f.id, `${f.cidade} · ${escreverData(agora, 'hora', f.id)}`, { emoji: icone('relogio'), descricao: f.onde, padrao: f.id === atual })))
					.setPlaceholder('Escolha o fuso')
					.setDisabled(!pode),
			),
		]),
		linha(botao(ID_CFG.inicio, 'Voltar', { emoji: icone('voltar') })),
	);
}

export async function tratarFuso(i: Componente) {
	const pode = await podeMudar(i);
	if (!i.isStringSelectMenu()) return mostrar(i, painelFuso(pode));
	if (!pode) return mostrar(i, painelFuso(false, `${icone('cadeado')} Só o dono do servidor ou o do bot muda o fuso.`));
	const antes = nomeDoFuso();
	if (!mudarFuso(i.values[0])) return mostrar(i, painelFuso(true, `${icone('aviso')} Não conheço esse fuso. Escolha outro.`));
	if (nomeDoFuso() !== antes) {
		seguirFusoDoBot();
		void registrarEvento(i.guild, 'alteracoes.configuracao', { titulo: 'Fuso horário mudado', por: i.user.id, linhas: [['Fuso', `${antes} → ${nomeDoFuso()}`]] });
	}
	return mostrar(i, painelFuso(true, `${icone('sucesso')} Pronto: tudo segue o ${nomeDoFuso()}.`));
}
