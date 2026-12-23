/**
 * Os customIds dos tickets.
 *
 * - `tkt:` são os botões do painel no canal e os de dentro do ticket: qualquer pessoa clica e o
 *   bot confere quem é (o cliente, alguém da equipe).
 * - `tkc:` e `iac:` são as telas de configuração do /painel (Gerenciar servidor).
 * - `tktdm:` chega na DM do cliente (a avaliação), fora do servidor.
 */
export const ID_TKT = {
	/** tkt:abrir:<painel>:<opção> */
	abrir: 'tkt:abrir',
	/** tkt:menu:<painel> */
	menu: 'tkt:menu',
	/** Formulário de abertura: tkt:form:<painel>:<opção> */
	form: 'tkt:form',
	fechar: 'tkt:fechar',
	fecharSim: 'tkt:fecharsim',
	fecharNao: 'tkt:fecharnao',
	/** Formulário do motivo (equipe). */
	fecharMotivo: 'tkt:fecharmotivo',
	assumir: 'tkt:assumir',
	/** O cliente chama alguém da equipe (a IA para). */
	chamar: 'tkt:chamar',
	/** O cliente chama a equipe; a equipe avisa o cliente na DM. */
	notificar: 'tkt:notificar',
	/** O menu do começo do ticket: o painel da equipe ou o do cliente (valores em OPCOES_DO_TICKET). */
	opcoes: 'tkt:opcoes',
	/** O painel da equipe, nos tickets abertos antes do menu. */
	gerenciar: 'tkt:ger',
	/** As ações do painel da equipe: tkt:g:<ação>[:<valor>] */
	acao: 'tkt:g',
} as const;

export const OPCOES_DO_TICKET = { equipe: 'equipe', cliente: 'cliente' } as const;

/** De onde vem a imagem do começo do ticket. */
export const IMAGEM_DO_TICKET = { painel: 'painel', propria: 'propria', nenhuma: 'nenhuma' } as const;

/** As ações do painel da equipe. */
export const ACAO = {
	assumir: 'assumir',
	liberar: 'liberar',
	transferir: 'transferir',
	transferirPara: 'transferirpara',
	adicionar: 'add',
	adicionarQuem: 'addquem',
	remover: 'rem',
	removerQuem: 'remquem',
	renomear: 'renomear',
	mover: 'mover',
	moverPara: 'moverpara',
	notificar: 'notificar',
	call: 'call',
	entregar: 'entregar',
	resumo: 'resumo',
	ia: 'ia',
	transcript: 'transcript',
	fechar: 'fechar',
	voltar: 'voltar',
} as const;

/** Formulários do ticket. */
export const MODAL_TKT = {
	renomear: 'tkt:m:renomear',
	entregar: 'tkt:m:entregar',
} as const;

/** As telas de configuração (/painel → Tickets). */
export const ID_TKC = {
	inicio: 'tkc:inicio',
	criar: 'tkc:criar',
	/** Menu com os painéis. */
	paineis: 'tkc:paineis',
	config: 'tkc:config',
	equipe: 'tkc:equipe',
	zerar: 'tkc:zerar',
	zerarSim: 'tkc:zerarsim',
	/** tkc:p:<ação>:<painel> */
	painel: 'tkc:p',
	/** tkc:o:<ação>:<painel>:<opção> */
	opcao: 'tkc:o',
	/** tkc:cfg:<ação> */
	cfg: 'tkc:cfg',
	/** Formulários: tkc:m:<nome>[:<painel>[:<opção>[:<pergunta>]]] */
	modal: 'tkc:m',
} as const;

/** As telas da IA (/painel → Tickets → IA). */
export const ID_IAC = {
	inicio: 'iac:inicio',
	ligar: 'iac:ligar',
	aprender: 'iac:aprender',
	ensinar: 'iac:ensinar',
	/** iac:licoes:<página> */
	licoes: 'iac:licoes',
	/** Menu com as lições da página: iac:licao:<página> */
	licao: 'iac:licao',
	/** Uma lição inteira: iac:ver:<lição>:<página> */
	ver: 'iac:ver',
	/** iac:editar:<lição>:<página> */
	editar: 'iac:editar',
	/** Pergunta antes: iac:apagar:<lição>:<página> (e iac:apagarsim: apaga) */
	apagar: 'iac:apagar',
	apagarSim: 'iac:apagarsim',
	adicionar: 'iac:add',
	estilo: 'iac:estilo',
	limpar: 'iac:limpar',
	limparSim: 'iac:limparsim',
	base: 'iac:base',
	duvidas: 'iac:duvidas',
	todas: 'iac:todas',
	limites: 'iac:limites',
	chave: 'iac:chave',
	/** Apaga a chave (depois do "tem certeza?"): iac:chavetirar:<claude ou groq> */
	chaveTirar: 'iac:chavetirar',
	modelo: 'iac:modelo',
	/** A memória permanente. */
	memoria: 'iac:memoria',
	memPersonalidade: 'iac:mempers',
	memAtendimento: 'iac:mematend',
	memVer: 'iac:memver',
	/** Menu com as versões anteriores. */
	memVersao: 'iac:memversao',
	/** Confirmar a volta: iac:memrest:<versão> */
	memRestaurar: 'iac:memrest',
	/** Formulários: iac:m:<nome> */
	modal: 'iac:m',
} as const;

/** A avaliação na DM: tktdm:nota:<servidor>:<número>:<nota> e tktdm:coment:<servidor>:<número>. */
export const ID_TKTDM = {
	nota: 'tktdm:nota',
	comentar: 'tktdm:coment',
	/** O formulário do comentário. */
	modal: 'tktdm:mc',
} as const;
