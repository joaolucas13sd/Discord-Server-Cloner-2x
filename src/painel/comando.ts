import {
	InteractionContextType,
	PermissionFlagsBits,
	SlashCommandBuilder,
	type ChatInputCommandInteraction,
	type GuildMember,
	type ModalSubmitInteraction,
	type PermissionsBitField,
	type Role,
} from 'discord.js';
import { painelIcones } from '../anuncio/painel';
import { telaInicial } from '../anuncio/comando';
import { mudarConfig, obterConfig, salvarBoasVindas } from '../armazenamento';
import { painelAutomacoes } from '../automacoes/hub';
import { configAtual, painelBoasVindas } from '../boas-vindas/comando';
import { painelCustomizar } from '../customizar/comando';
import { abrirFormulario } from '../dm/comando';
import { painelEstoque } from '../estoque/comando';
import { painelProdutos } from '../loja/painel';
import { icone } from '../emojis';
import { problemaDoCargoDeMembro, explicarProblemaDoCargo } from '../membros/cargo';
import { carregarMembros } from '../membros/eventos';
import { estaAcimaDe, funcoesLiberadas, painelSemPermissao, permissoesPerigosas, podeMudarCargos } from '../permissoes';
import { painelProtecao } from '../protecao/hub';
import { painelLeiloes } from '../leilao/comando';
import { painelSorteios } from '../sorteios/comando';
import { painelTickets } from '../tickets/comando';
import { painelPontos } from '../pontos/painel';
import { abrirTemaNaPrimeiraVez } from '../tema/painel';
import { FLAGS_PAINEL, FLAGS_PAINEL_NOVO, TIPOS_DE_CANAL, marcado, mostrar, type Componente, type Interacao, type Painel } from '../util/ui';
import { ID_CFG, ID_PAINEL, MODAL_CFG } from './ids';
import {
	DESTINOS,
	NOMES_DOS_CARGOS,
	TIPOS_CANAL,
	TIPOS_CARGO,
	modalCanal,
	modalCargo,
	painelCanais,
	painelCargos,
	painelConfiguracoes,
	painelPrincipal,
	podeAbrir,
	type Destino,
	type TipoCanal,
	type TipoCargo,
} from './painel';

export const data = new SlashCommandBuilder()
	.setName('painel')
	.setDescription('Abre o painel de controle do bot, com todas as funções')
	.setContexts(InteractionContextType.Guild);

/** O painel confere sozinho o que cada pessoa pode usar (cada botão tem a sua permissão). */
export const funcao = null;

type Permissoes = Readonly<PermissionsBitField>;

export async function executar(i: ChatInputCommandInteraction<'cached'>) {
	if (!funcoesLiberadas(i.member, i.memberPermissions).length) return i.reply({ ...painelSemPermissao(), flags: FLAGS_PAINEL_NOVO });
	// No primeiro /painel, o dono escolhe o tema da loja antes (e depois conecta a loja)
	if (await abrirTemaNaPrimeiraVez(i)) return;
	await i.reply({ ...painelPrincipal(i.member, i.memberPermissions), flags: FLAGS_PAINEL_NOVO });
}

/** Botões do painel ("painel:") e das configurações ("cfg:"). */
export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (i.customId.startsWith('painel:')) {
		if (!i.isModalSubmit()) await tratarPainel(i);
		return true;
	}
	if (!i.customId.startsWith('cfg:')) return false;
	if (i.isModalSubmit()) await tratarModal(i);
	else await tratarConfiguracoes(i);
	return true;
}

async function tratarPainel(i: Componente) {
	if (i.customId === ID_PAINEL.inicio) {
		if (!funcoesLiberadas(i.member, i.memberPermissions).length) return i.reply({ ...painelSemPermissao(), flags: FLAGS_PAINEL_NOVO });
		// attachments: [] tira anexos antigos; o banner vai de novo em files (fica um só)
		return i.update({ ...painelPrincipal(i.member, i.memberPermissions), attachments: [], flags: FLAGS_PAINEL });
	}
	const destino = i.customId.split(':')[2] as Destino;
	if (!Object.hasOwn(DESTINOS, destino)) return;
	if (!podeAbrir(i.member, destino, i.memberPermissions)) {
		return i.reply({ ...painelSemPermissao(DESTINOS[destino]?.[0]), flags: FLAGS_PAINEL_NOVO });
	}
	// Saindo do painel principal: tira o banner (ele é um anexo da mensagem)
	const trocar = (p: Painel) => i.update({ ...p, attachments: [], flags: FLAGS_PAINEL });
	switch (destino) {
		case 'anuncios':
			return trocar(telaInicial(i.guild, i.member));
		case 'automacoes':
			return trocar(painelAutomacoes(i.member, i.memberPermissions));
		case 'boas_vindas':
			return trocar(painelBoasVindas(configAtual(i.guildId), i.guild));
		case 'dm':
			if (!i.isButton()) return;
			return abrirFormulario(i);
		case 'sorteios':
			return trocar(painelSorteios(i.guild));
		case 'leiloes':
			return trocar(painelLeiloes(i.guild));
		case 'estoque':
			return trocar(painelEstoque(i.guild));
		case 'produtos':
			return trocar(painelProdutos(i.guild));
		case 'tickets':
			return trocar(painelTickets(i.guild));
		case 'pontos':
			return trocar(painelPontos(i.guild));
		case 'protecao':
			return trocar(painelProtecao(i.guild));
		case 'customizar':
			return trocar(painelCustomizar(i.guild));
		case 'icones':
			return trocar(painelIcones({ voltar: true }));
		case 'configuracoes':
			return trocar(painelConfiguracoes(i.guild));
	}
}

// ---------- Configurações ----------

/** Escolher o Cargo de Administrador dá acesso ao bot inteiro: só o dono e quem tem Administrador. */
const podeMudarCargoAdmin = (m: GuildMember, p: Permissoes) => m.id === m.guild.ownerId || p.has(PermissionFlagsBits.Administrator);

async function tratarConfiguracoes(i: Componente) {
	switch (i.customId) {
		case ID_CFG.inicio:
			return mostrar(i, painelConfiguracoes(i.guild));
		case ID_CFG.cargos:
			return mostrar(i, painelCargos(i.member, i.memberPermissions));
		case ID_CFG.canais:
			return mostrar(i, painelCanais(i.guild));
		case ID_CFG.escolherCargo: {
			if (!i.isStringSelectMenu()) return;
			const tipo = i.values[0] as TipoCargo;
			if (!TIPOS_CARGO.includes(tipo)) return;
			if (tipo === 'extra' && !podeMudarCargoAdmin(i.member, i.memberPermissions) && !podeMudarCargos(i.member, i.memberPermissions)) {
				return mostrar(i, painelCargos(i.member, i.memberPermissions, `${icone('cadeado')} Você não tem permissão para trocar os cargos.`));
			}
			if (tipo === 'admin' && !podeMudarCargoAdmin(i.member, i.memberPermissions)) {
				return mostrar(i, painelCargos(i.member, i.memberPermissions, `${icone('cadeado')} Só o dono do servidor e quem tem a permissão **Administrador** escolhem o Cargo de Administrador.`));
			}
			if (!podeMudarCargos(i.member, i.memberPermissions)) return mostrar(i, painelCargos(i.member, i.memberPermissions));
			return i.showModal(modalCargo(tipo, i.guild));
		}
		case ID_CFG.escolherCanal: {
			if (!i.isStringSelectMenu()) return;
			const tipo = i.values[0] as TipoCanal;
			if (!TIPOS_CANAL.includes(tipo)) return;
			return i.showModal(modalCanal(tipo, i.guild));
		}
	}
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	if (!i.isFromMessage()) return;
	const [, , formulario, tipo] = i.customId.split(':');
	if (`cfg:m:${formulario}` === MODAL_CFG.cargo && TIPOS_CARGO.includes(tipo as TipoCargo)) return salvarCargo(i, tipo as TipoCargo);
	if (`cfg:m:${formulario}` === MODAL_CFG.canal && TIPOS_CANAL.includes(tipo as TipoCanal)) return salvarCanal(i, tipo as TipoCanal);
}

/** Um cargo escolhido que não pode ser usado: o motivo (ou null se pode). */
function cargoInvalido(i: ModalSubmitInteraction<'cached'>, role: Role, nome: string): string | null {
	if (role.id === i.guildId) return `${icone('aviso')} Não dá para usar @everyone como ${nome}.`;
	if (role.managed) return `${icone('aviso')} ${role} é de um bot ou integração e não pode ser usado como ${nome}.`;
	if (!estaAcimaDe(i.member, role)) return `${icone('aviso')} Você só pode escolher cargos abaixo do seu cargo mais alto.`;
	return null;
}

/** O "+1 cargo": mais um de Administrador e mais um de Suporte. Vazio tira. */
async function salvarCargosExtras(i: ModalSubmitInteraction<'cached'>) {
	const voltar = (aviso: string) => mostrar(i, painelCargos(i.member, i.memberPermissions, aviso));
	const escolhido = (id: string) => {
		try {
			return i.fields.getSelectedRoles(id)?.first()?.id ?? null;
		} catch {
			return null;
		}
	};
	const c = obterConfig(i.guildId);
	const admin = escolhido('admin');
	const suporte = escolhido('suporte');
	const mudaAdmin = admin !== (c.cargoAdminExtra ?? null);
	const mudaSuporte = suporte !== (c.cargoSuporteExtra ?? null);
	if (!mudaAdmin && !mudaSuporte) return voltar(`${icone('info')} Nada mudou.`);
	if (mudaAdmin && !podeMudarCargoAdmin(i.member, i.memberPermissions)) {
		return voltar(`${icone('cadeado')} Só o dono do servidor e quem tem a permissão **Administrador** escolhem o +1 Cargo de Administrador.`);
	}
	if (mudaSuporte && !podeMudarCargos(i.member, i.memberPermissions)) return voltar(`${icone('cadeado')} Você não tem permissão para trocar o +1 Cargo de Suporte.`);
	for (const [id, nome] of [
		[mudaAdmin ? admin : null, '+1 Cargo de Administrador'],
		[mudaSuporte ? suporte : null, '+1 Cargo de Suporte'],
	] as const) {
		if (!id) continue;
		const role = i.guild.roles.cache.get(id);
		if (!role) return voltar(`${icone('aviso')} Não achei esse cargo. Tente de novo.`);
		const problema = cargoInvalido(i, role, nome);
		if (problema) return voltar(problema);
	}
	mudarConfig(i.guildId, (x) => {
		if (mudaAdmin) x.cargoAdminExtra = admin;
		if (mudaSuporte) x.cargoSuporteExtra = suporte;
	});
	const partes = [
		mudaAdmin && (admin ? `+1 Cargo de Administrador: <@&${admin}>` : '+1 Cargo de Administrador tirado'),
		mudaSuporte && (suporte ? `+1 Cargo de Suporte: <@&${suporte}>` : '+1 Cargo de Suporte tirado'),
	].filter(Boolean);
	if (mudaAdmin) console.log(`+1 Cargo de Administrador de "${i.guild.name}" agora é ${admin ? `@${i.guild.roles.cache.get(admin)?.name}` : 'nenhum'} (por ${i.user.tag}).`);
	return voltar(`${icone('sucesso')} ${partes.join(' · ')}.`);
}

async function salvarCargo(i: ModalSubmitInteraction<'cached'>, tipo: TipoCargo) {
	if (tipo === 'extra') return salvarCargosExtras(i);
	const voltar = (aviso: string) => mostrar(i, painelCargos(i.member, i.memberPermissions, aviso));
	const nome = NOMES_DOS_CARGOS[tipo];
	if (tipo === 'admin' ? !podeMudarCargoAdmin(i.member, i.memberPermissions) : !podeMudarCargos(i.member, i.memberPermissions)) {
		return voltar(`${icone('cadeado')} Você não tem permissão para trocar o ${nome}.`);
	}
	const salvarComo = (id: string | null) =>
		mudarConfig(i.guildId, (c) => {
			if (tipo === 'admin') c.cargoAdmin = id;
			else if (tipo === 'suporte') c.cargoSuporte = id;
			else c.cargoMembro = id;
		});

	if (marcado(i, 'tirar')) {
		salvarComo(null);
		return voltar(`${icone('lixeira')} ${nome} tirado das configurações.`);
	}
	const cargo = i.fields.getSelectedRoles('cargo')?.first();
	if (!cargo) return voltar(`${icone('info')} Nada mudou.`);
	const role = i.guild.roles.cache.get(cargo.id);
	if (!role) return voltar(`${icone('aviso')} Não achei esse cargo. Tente de novo.`);
	const problema = cargoInvalido(i, role, nome);
	if (problema) return voltar(problema);

	if (tipo === 'membro') {
		const perigosas = permissoesPerigosas(role);
		if (perigosas.length) return voltar(`${icone('aviso')} ${role} tem permissões de moderação (${perigosas.join(', ')}). Escolha um cargo comum para dar a quem entra.`);
		salvarComo(role.id);
		const problema = problemaDoCargoDeMembro(i.guild, role);
		return voltar(
			problema
				? `${icone('aviso')} Salvei ${role}, mas ainda não consigo dar esse cargo: ${explicarProblemaDoCargo(problema, role.toString())}.`
				: `${icone('sucesso')} Cargo de Membro: ${role}. Quem entrar a partir de agora recebe esse cargo.`,
		);
	}
	salvarComo(role.id);
	if (tipo === 'suporte') return voltar(`${icone('sucesso')} Cargo de Suporte: ${role}. Quem tem esse cargo atende os tickets, e a IA aprende com as respostas dele.`);
	console.log(`Cargo de Administrador de "${i.guild.name}" agora é @${role.name} (por ${i.user.tag}).`);
	return voltar(`${icone('sucesso')} Cargo de Administrador: ${role}. Quem tem esse cargo usa todas as funções do bot (menos a Proteção).`);
}

async function salvarCanal(i: ModalSubmitInteraction<'cached'>, tipo: TipoCanal) {
	const tirar = marcado(i, 'tirar');
	const canal = i.fields.getSelectedChannels('canal', false, TIPOS_DE_CANAL)?.first();
	let aviso: string;
	if (tipo === 'boas_vindas') {
		const bv = configAtual(i.guildId);
		if (tirar) {
			bv.ativo = false;
			aviso = `${icone('cor_vermelho')} Boas-vindas desligadas. A mensagem continua salva.`;
		} else if (canal) {
			bv.canalId = canal.id;
			bv.ativo = !!bv.mensagem.trim();
			aviso = bv.ativo
				? `${icone('sucesso')} Boas-vindas ligadas em ${canal}. O texto da mensagem fica em **Boas-vindas**, no painel.`
				: `${icone('info')} Canal salvo. Escreva a mensagem em **Boas-vindas**, no painel, para ligar.`;
		} else aviso = `${icone('info')} Nada mudou.`;
		salvarBoasVindas(i.guildId, bv);
	} else {
		const campo = tipo === 'entradas' ? 'canalEntradas' : 'canalSaidas';
		const nome = tipo === 'entradas' ? 'entradas' : 'saídas';
		if (tirar) {
			mudarConfig(i.guildId, (c) => (c[campo] = null));
			aviso = `${icone('cor_vermelho')} Não aviso mais as ${nome}.`;
		} else if (canal) {
			mudarConfig(i.guildId, (c) => (c[campo] = canal.id));
			aviso = `${icone('sucesso')} Canal de ${nome}: ${canal}.`;
			// Para mostrar quando a pessoa entrou e os cargos dela na hora em que ela sair
			if (tipo === 'saidas') void carregarMembros(i.guild);
		} else aviso = `${icone('info')} Nada mudou.`;
	}
	return mostrar(i, painelCanais(i.guild, aviso));
}

/** Para quem quiser saber o Cargo de Administrador atual (usado nos testes). */
export const cargoAdminAtual = (guildId: string) => obterConfig(guildId).cargoAdmin ?? null;
