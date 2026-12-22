import { ButtonStyle, ChannelSelectMenuBuilder, type ButtonBuilder, type Guild } from 'discord.js';
import { CORES_DO_TEMA, corDoTema, icone, lerTemaDosIcones } from '../emojis';
import { lerDivulgacao } from '../loja/divulgacao';
import { ErroDaLoja, buscarCatalogo, conferirPedidos, lojaConfigurada, type Compra } from '../loja/ereemby';
import { painelProdutos } from '../loja/painel';
import { PRIVADA } from '../loja/cartoes';
import { TIPOS_DE_CANAL, botao, canalDeTexto, container, linha, mostrar, painel, secao, separador, texto, trecho, type Componente, type Interacao, type ItemDoContainer, type Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { contextoDasCompras, erroDaLeitura, ligarCompras, mensagemDaCompra, montarCompra, pendenciasDasCompras } from './canal';
import { lerCompras, salvarCompras } from './dados';
import { ID_CMP } from './ids';

/** Painel do Canal de compras (/painel → Produtos → Canal de compras). */

const segundos = (ms: number) => Math.floor(ms / 1000);
const plural = (n: number, um: string, varios: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;
const mensagemDoErro = (e: unknown) => (e instanceof ErroDaLoja ? e.message : explicarErro(e));

const PERMISSOES =
	'-# A chave da API da loja precisa da permissão **orders:read** para eu ler as compras. Para mostrar quem comprou, também da **customers:read**. Nunca guardo nem mostro e-mail, CPF, telefone, endereço, código Pix ou o que foi entregue.';

export function painelCompras(guild: Guild, aviso?: string): Painel {
	const cfg = lerCompras(guild.id);
	const falta = pendenciasDasCompras(guild, cfg);
	const tema = CORES_DO_TEMA[lerTemaDosIcones().cor];
	const topo = [
		`## ${icone('carrinho')} Canal de compras`,
		`-# Cada compra aprovada na loja vira uma mensagem no canal escolhido, com um comprovante desenhado por mim na cor do tema da loja (${icone(`tema_${lerTemaDosIcones().cor}`)} ${tema.nome}) e o nome da loja.`,
	];
	if (aviso) topo.push(aviso);

	let status: string;
	let acao: ButtonBuilder;
	if (cfg.ativo) {
		const canal = canalDeTexto(guild, cfg.canalId);
		const ultima = cfg.ultima ? ` [Ver a última](https://discord.com/channels/${guild.id}/${cfg.ultima.canalId}/${cfg.ultima.mensagemId}).` : '';
		status = `${icone('cor_verde')} **Ligado**${canal ? ` em ${canal}` : ''} · ${plural(cfg.postadas, 'compra postada', 'compras postadas')}\n-# Olho a loja a cada 30 segundos. Só aparecem as compras aprovadas depois de ligar${cfg.desde ? ` (<t:${segundos(cfg.desde)}:f>)` : ''}.${ultima}`;
		acao = botao(ID_CMP.ligar, 'Desligar', { estilo: ButtonStyle.Danger, emoji: icone('ligar') });
	} else {
		status = `${icone('cor_vermelho')} **Desligado**\n-# ${falta.length ? `Falta: ${falta.join(' · ')}.` : 'Tudo pronto: toque em **Ligar**. Só as compras aprovadas depois disso aparecem.'}`;
		acao = botao(ID_CMP.ligar, 'Ligar', { estilo: ButtonStyle.Success, emoji: icone('ligar'), desativado: falta.length > 0 });
	}
	if (cfg.ativo && erroDaLeitura) status += `\n-# ${icone('aviso')} Não consegui ler as compras <t:${segundos(erroDaLeitura.em)}:R>: ${trecho(erroDaLeitura.motivo, 160)}.`;
	if (cfg.ultimoErro) status += `\n-# ${icone('aviso')} Problema <t:${segundos(cfg.ultimoErro.em)}:R>: ${trecho(cfg.ultimoErro.motivo, 160)}`;

	const canal = new ChannelSelectMenuBuilder().setCustomId(ID_CMP.canal).setChannelTypes(...TIPOS_DE_CANAL).setPlaceholder('Escolha o canal das compras');
	if (canalDeTexto(guild, cfg.canalId)) canal.setDefaultChannels(cfg.canalId!);

	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		secao(status, acao),
		separador(),
		texto(`${icone('canal')} **Canal das compras**`),
		linha(canal),
		secao(
			cfg.mostrarCliente
				? `${icone('usuario')} **Quem comprou:** aparece\n-# A conta do Discord ligada à loja (nome e foto) ou, sem ela, o primeiro nome com a inicial do sobrenome.`
				: `${icone('usuario')} **Quem comprou:** fica escondido\n-# O comprovante mostra "Cliente da loja".`,
			botao(ID_CMP.cliente, cfg.mostrarCliente ? 'Esconder' : 'Mostrar', { emoji: icone(cfg.mostrarCliente ? 'cadeado' : 'olho') }),
		),
		texto(`${icone('chave')} **Permissões da chave**\n${PERMISSOES}`),
	];
	if (erroDaLeitura?.tipo === 'permissao' || erroDaLeitura?.tipo === 'chave') {
		itens.push(texto(`-# ${icone('aviso')} O dono do bot troca a chave em **Produtos → Chave da loja**, com uma chave que tenha products:read e orders:read.`));
	}

	return painel(
		container(itens, corDoTema()),
		linha(
			botao(ID_CMP.voltar, 'Voltar', { emoji: icone('voltar') }),
			botao(ID_CMP.previa, 'Prévia', { estilo: ButtonStyle.Primary, emoji: icone('olho'), desativado: !lojaConfigurada() }),
		),
	);
}

/** Uma compra de exemplo: até 2 produtos da loja (ou um genérico) e quem tocou em Prévia como cliente. */
async function compraDeExemplo(i: Componente): Promise<Compra> {
	const cat = buscarCatalogo.agora() ?? (await buscarCatalogo().catch(() => undefined));
	const produtos = (cat?.produtos ?? []).filter((p) => p.active && p.unit_amount > 0).slice(0, 2);
	const itens = produtos.length
		? produtos.map((p, k) => ({ produtoId: p.id, varianteId: null, nome: p.name.trim() || 'Produto', preco: p.unit_amount, quantidade: k === 1 ? 2 : 1 }))
		: [{ produtoId: null, varianteId: null, nome: 'Produto de exemplo', preco: 1990, quantidade: 1 }];
	return {
		id: `exemplo_${i.id}`,
		pagoEm: Date.now(),
		total: itens.reduce((n, x) => n + x.preco * x.quantidade, 0),
		moeda: 'BRL',
		metodo: 'pix',
		itens,
		cliente: { discordId: i.user.id, nome: null },
	};
}

// ---------- Interações ----------

/** Painel do Canal de compras ("cmp:"). */
export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('cmp:') || i.isModalSubmit()) return false;
	await tratarPainel(i);
	return true;
}

/** Guarda o canal dos comprovantes. */
export function definirCanalDeCompras(guild: Guild, id: string | null): string {
	const c = lerCompras(guild.id);
	c.canalId = id;
	c.ultimoErro = null;
	salvarCompras(guild.id, c);
	const falta = pendenciasDasCompras(guild, c);
	return falta.length ? `${icone('aviso')} Canal salvo, mas falta ${falta.join(' e ')}.` : `${icone('sucesso')} As compras vão aparecer em <#${id}>.`;
}

async function tratarPainel(i: Componente) {
	const voltar = (aviso?: string) => mostrar(i, painelCompras(i.guild, aviso));
	switch (i.customId) {
		case ID_CMP.abrir:
			return voltar();
		case ID_CMP.voltar:
			return mostrar(i, painelProdutos(i.guild));

		case ID_CMP.ligar: {
			const cfg = lerCompras(i.guildId);
			if (cfg.ativo) {
				ligarCompras(i.guildId, false);
				return voltar(`${icone('cor_vermelho')} Canal de compras desligado. As mensagens que já saíram ficam no canal.`);
			}
			const falta = pendenciasDasCompras(i.guild, cfg);
			if (falta.length) return voltar(`${icone('aviso')} Para ligar falta: ${falta.join(' · ')}`);
			await i.deferUpdate();
			try {
				await conferirPedidos();
			} catch (e) {
				const motivo = mensagemDoErro(e);
				const dica = e instanceof ErroDaLoja && (e.tipo === 'permissao' || e.tipo === 'chave') ? ' O dono do bot troca a chave em **Produtos → Chave da loja**, com uma que tenha a permissão orders:read.' : '';
				return voltar(`${icone('aviso')} Não liguei: ${motivo}.${dica}`);
			}
			ligarCompras(i.guildId, true);
			return voltar(`${icone('sucesso')} Canal de compras ligado em <#${cfg.canalId}>. Cada compra aprovada a partir de agora aparece lá em até 30 segundos.`);
		}

		case ID_CMP.canal: {
			if (!i.isChannelSelectMenu()) return;
			return voltar(definirCanalDeCompras(i.guild, i.values[0] ?? null));
		}
		case ID_CMP.cliente: {
			const c = lerCompras(i.guildId);
			c.mostrarCliente = !c.mostrarCliente;
			salvarCompras(i.guildId, c);
			return voltar(c.mostrarCliente ? `${icone('olho')} O comprovante mostra quem comprou.` : `${icone('cadeado')} O comprovante esconde quem comprou ("Cliente da loja").`);
		}

		case ID_CMP.previa: {
			await i.deferUpdate();
			let permissao = `${icone('sucesso')} A chave lê as compras da loja.`;
			try {
				await conferirPedidos();
			} catch (e) {
				permissao = `${icone('aviso')} Ainda não consigo ler as compras: ${mensagemDoErro(e)}.`;
			}
			try {
				const compra = await compraDeExemplo(i);
				const ctx = await contextoDasCompras();
				const cfg = lerCompras(i.guildId);
				const m = await montarCompra(i.client, compra, ctx, cfg, new Set(lerDivulgacao(i.guildId).liberados));
				const msg = mensagemDaCompra(compra, m, ctx);
				await i.followUp({
					components: [texto(`-# ${icone('olho')} Prévia com produtos da loja e você como cliente (só você está vendo).\n-# ${permissao}`), ...msg.components],
					files: msg.files,
					flags: PRIVADA,
					allowedMentions: { parse: [] },
				});
			} catch (e) {
				return voltar(`${icone('aviso')} Sem prévia: ${mensagemDoErro(e)}.`);
			}
			return;
		}
	}
}
