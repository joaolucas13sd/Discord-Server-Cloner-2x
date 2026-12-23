import { declararModulo, erroGuardado } from '../registro/registro';
import { falhaDoSite } from './api';
import { integracaoAqui } from './dados';
import { ID_RDN } from './ids';
import { oQueFalta } from './painel';

declararModulo({
	id: 'clientes',
	nome: 'Integração com a Rei dos Nitros',
	emoji: 'verificado',
	ordem: 7,
	funcao: 'identificacao',
	abrir: ID_RDN.inicio,
	logs: [
		{ id: 'identificado', nome: 'Cliente identificado', descricao: 'Quem abriu um ticket com o Discord ligado à conta do site, e quantos pedidos tem.', emoji: 'verificado' },
		{ id: 'sem_vinculo', nome: 'Cliente sem vinculação', descricao: 'Quem abriu um ticket sem o Discord ligado ao site.', emoji: 'sem_link' },
		{ id: 'consulta', nome: 'Cliente consultado pela equipe', descricao: 'Quem abriu o cadastro e as compras de um cliente. O e-mail nunca aparece.', emoji: 'olho' },
		{ id: 'falha', nome: 'Falha na API', descricao: 'A API do site parou de responder, ou voltou.', emoji: 'aviso' },
		{ id: 'autenticacao', nome: 'Erro de autenticação', descricao: 'O site recusou a credencial do bot. Ela nunca aparece.', emoji: 'cadeado' },
		{ id: 'sincronizacao', nome: 'Falha de sincronização', descricao: 'O site mandou um cadastro ou um pedido que o bot não conseguiu ler.', emoji: 'repetir' },
		{ id: 'conexao', nome: 'Conexão e ajustes', descricao: 'Quem conectou, ligou, desligou ou ajustou a integração.', emoji: 'link' },
		{ id: 'comunicacao', nome: 'Comunicação com a API', descricao: 'Cada consulta: qual foi, quantas tentativas e quanto demorou. Sem dados do cliente.', emoji: 'globo', desligado: true },
	],
	logsNaLista: { curto: 'Registros da Rei dos Nitros' },
	problemas: (guild) => (integracaoAqui(guild.id) ? [...oQueFalta(guild.id).map((f) => `Falta ${f}.`), ...erroGuardado(falhaDoSite(), 'API do site')] : []),
});
