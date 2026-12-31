import { lojaConfigurada } from '../loja/ereemby';
import { recebeAqui } from '../pedidos/dados';
import { declararModulo, erroGuardado, type EventoDeclarado } from '../registro/registro';
import { canalDeTexto } from '../util/ui';
import { MODULO_PREMIOS, canaisDosPremios, daqui, definirCanal, premios, type CanalDosPremios } from './banco';
import { CANAIS_DOS_PREMIOS, NOME_DO_CANAL, avisarJa, problemaDoCanalDePremios, ultimoErroDosAvisos } from './canal';
import { chavesNoSite, falhaDoEnvio } from './envio';
import { NOME_DO_PRODUTO, TIPOS } from './formatos';
import { ID_PRM } from './ids';
import { leituraDosPremios } from './loja';

const canal = (qual: CanalDosPremios, principal: number, nome: string, emoji: string, aceita: string[]): EventoDeclarado['canal'] => ({
	nome: NOME_DO_CANAL[qual],
	curto: NOME_DO_CANAL[qual],
	principal,
	automatico: { nome, emoji, aceita, quemVe: 'administradores' },
	ler: (guildId) => canaisDosPremios(guildId)[qual],
	salvar(guild, id) {
		definirCanal(guild.id, qual, id);
		if (id) avisarJa(guild);
	},
});

declararModulo({
	id: 'premios',
	nome: 'Prêmios (Raspadinha Pix e Roleta Robux)',
	emoji: 'presente',
	ordem: 34,
	funcao: 'premios',
	abrir: ID_PRM.inicio,
	logs: [
		{ id: 'robux', nome: 'Roleta Robux', descricao: 'Cada compra reconhecida, com o usuário do Roblox, o prêmio e o status da entrega. Também os erros de integração.', emoji: 'dado', canal: canal('robux', 13, 'logs-roleta-robux', '🎲', ['roleta-robux']) },
		{ id: 'pix', nome: 'Raspadinha Pix', descricao: 'Cada compra reconhecida, com a chave premiada, o valor e o status do pagamento. A chave Pix sai escondida.', emoji: 'dinheiro', canal: canal('pix', 14, 'logs-raspadinha-pix', '💵', ['raspadinha-pix']) },
		{ id: 'pagamentos', nome: 'Pagamentos de prêmios', descricao: 'Quem mudou o status de um pagamento ou entrega, e quem consultou uma chave Pix.', emoji: 'cartao', canal: canal('pagamentos', 15, 'logs-pagamentos-premios', '💳', ['pagamentos-premios']) },
		{ id: 'estoque', nome: 'Alterações no estoque de prêmios', descricao: 'Reabastecimento, chaves reservadas, utilizadas, editadas, desativadas ou removidas, e as mudanças na configuração.', emoji: 'estoque', canal: canal('estoque', 16, 'logs-estoque-premios', '🗃️', ['estoque-premios']) },
	],
	alteracoes: [{ dados: MODULO_PREMIOS, campos: { 'canais.robux': NOME_DO_CANAL.robux, 'canais.pix': NOME_DO_CANAL.pix, 'canais.pagamentos': NOME_DO_CANAL.pagamentos, 'canais.estoque': NOME_DO_CANAL.estoque } }],
	problemas(guild) {
		let dados: ReturnType<typeof premios>;
		try {
			dados = premios();
		} catch (e) {
			return [e instanceof Error ? e.message : String(e)];
		}
		const { config, falhas } = dados;
		if (!daqui(guild.id)) return [];
		// As chaves vão para a página do site mesmo com o reconhecimento desligado
		const noSite = recebeAqui(guild.id)
			? [
					...erroGuardado(falhaDoEnvio(), 'Envio das chaves ao site'),
					...TIPOS.flatMap((t) => {
						const n = chavesNoSite(t).recusadas.length;
						return n ? [`o site recusou ${n} ${n === 1 ? 'chave' : 'chaves'} (Prêmios → ${NOME_DO_PRODUTO[t]})`] : [];
					}),
				]
			: [];
		if (!config.ativo) return noSite;
		const canais = canaisDosPremios(guild.id);
		const l = leituraDosPremios();
		return [
			...noSite,
			...(lojaConfigurada() ? [] : ['falta conectar a loja (Produtos → Conectar loja)']),
			...TIPOS.filter((t) => config.produtos[t].length).flatMap((t) => problemaDoCanalDePremios(guild, t) ?? []),
			...CANAIS_DOS_PREMIOS.filter((c) => (c === 'pagamentos' || c === 'estoque') && canalDeTexto(guild, canais[c])).flatMap((c) => problemaDoCanalDePremios(guild, c) ?? []),
			...(l?.motivo ? erroGuardado({ em: l.em, motivo: l.motivo }, 'Leitura das compras') : []),
			...erroGuardado(ultimoErroDosAvisos(), 'Avisos no canal'),
			...(falhas.length ? [`${falhas.length} ${falhas.length === 1 ? 'evento do site falhou' : 'eventos do site falharam'} (Prêmios → Falhas)`] : []),
		];
	},
});
