/** Tipos dos dados que o bot guarda em data/dados.json. */

/** "video" = Só vídeo e botões: sem texto e sem caixa, só o vídeo com os botões embaixo. */
export type Formato = 'embed' | 'container' | 'texto' | 'video';
export type PosicaoImagem = 'grande' | 'miniatura';
export type TipoMencao = 'ninguem' | 'everyone' | 'here' | 'cargo';

export interface ImagemAnuncio {
	posicao: PosicaoImagem;
	/** Link direto para a imagem. */
	url?: string;
	/** Arquivo guardado em data/imagens (imagens enviadas pelo Discord). */
	arquivo?: string;
	/** Nome original do arquivo, só para mostrar no painel. */
	nome?: string;
}

export interface VideoDoYoutube {
	/** O código do vídeo (o "v=" do link). */
	id: string;
	/** Link para assistir, já no formato youtube.com/watch?v=... */
	link: string;
	/** Título do vídeo, quando deu para descobrir. */
	titulo?: string;
	/** Imagem de capa do vídeo. */
	capa: string;
}

export interface VideoAnuncio {
	/** Arquivo guardado em data/videos (enviado do aparelho ou baixado de um link direto). */
	arquivo?: string;
	/** Nome original do arquivo, só para mostrar no painel. */
	nome?: string;
	/** Tamanho do arquivo em bytes. */
	tamanho?: number;
	/** Vídeo do YouTube: aparece com a capa e um botão para assistir. */
	youtube?: VideoDoYoutube;
}

export interface BotaoLink {
	texto: string;
	url: string;
	/** Emoji Unicode (🛒), do servidor (<:nome:id>) ou ícone do bot (:loja:). */
	emoji?: string;
}

/** O conteúdo do anúncio: é isso que vira um modelo. */
export interface Anuncio {
	formato: Formato;
	titulo: string;
	descricao: string;
	imagem: ImagemAnuncio | null;
	/** Ausente = sem vídeo (anúncios salvos antes dos vídeos). */
	video?: VideoAnuncio | null;
	cor: number | null;
	rodape: string;
	mostrarData: boolean;
	botoes: BotaoLink[];
	/** Linha divisória antes dos botões (Container, Texto simples e Só vídeo). Ausente = sim. */
	divisoria?: boolean;
}

/** Onde e como o anúncio é enviado. */
export interface OpcoesEnvio {
	canalId: string | null;
	mencao: TipoMencao;
	cargoId: string | null;
	publicar: boolean;
}

/** Tudo o que é preciso para montar a mensagem. */
export type AnuncioComEnvio = Anuncio & OpcoesEnvio;

/** O anúncio que alguém está montando, com as opções de envio. */
export interface Rascunho extends Anuncio, OpcoesEnvio {
	/** Nome do modelo de onde o rascunho veio, para sugerir ao salvar. */
	modelo?: string;
	/** Presente quando o rascunho é a edição de uma mensagem automática. */
	agendamentoId?: string;
	atualizadoEm: number;
}

export interface Modelo {
	nome: string;
	anuncio: Anuncio;
	autorId: string;
	atualizadoEm: number;
}

export interface ConfigBoasVindas {
	ativo: boolean;
	canalId: string | null;
	mensagem: string;
	/** Segundos até apagar a mensagem; 0 = nunca. */
	apagarApos: number;
}

export interface ExclusaoAgendada {
	canalId: string;
	mensagemId: string;
	apagarEm: number;
}

export type Repeticao = 'uma_vez' | 'diario' | 'semanal';

/** Quando uma mensagem automática é enviada. */
export interface Horario {
	repetir: Repeticao;
	/** Minutos desde a meia-noite (18:30 → 1110). */
	horario: number;
	/** "AAAA-MM-DD", só quando repetir = "uma_vez". */
	data: string | null;
	/** Dias da semana (0 = domingo ... 6 = sábado), só quando repetir = "semanal". */
	dias: number[];
	/** Fuso dos horários, como "America/Sao_Paulo". */
	fuso: string;
}

export interface Agendamento extends Horario {
	id: string;
	guildId: string;
	mensagem: AnuncioComEnvio;
	ativo: boolean;
	/** Apaga a mensagem enviada antes quando envia de novo. */
	apagarAnterior: boolean;
	/** Quando será o próximo envio (ms); null se não houver mais. */
	proximoEnvio: number | null;
	ultimoEnvio: { em: number; canalId: string; mensagemId: string } | null;
	ultimoErro: { em: number; motivo: string } | null;
	/** O Discord falhou na hora marcada (`de`): tento de novo em `em`, depois de `vezes` tentativas. */
	novaTentativa?: { em: number; vezes: number; de: number } | null;
	autorId: string;
	criadoEm: number;
	atualizadoEm: number;
}

/** Configurações do servidor feitas no /painel → Configurações. */
export interface ConfigServidor {
	/** Quem tem um destes cargos usa todas as funções do bot. */
	cargosAdmin?: string[];
	/** Quem atende os clientes (tickets): a IA aprende com as respostas de quem tem um destes cargos. */
	cargosSuporte?: string[];
	/** Cargos que eu dou automaticamente a quem entra. */
	cargosMembro?: string[];
	/** Função do bot → cargos que podem usar só ela, sem ser administrador (Configurações → Cargos). */
	cargosPorFuncao?: Record<string, string[]>;
	/** Como ficava antes de dar para escolher vários (só leio; ao salvar, tudo vai para as listas). */
	cargoAdmin?: string | null;
	cargoAdminExtra?: string | null;
	cargoSuporte?: string | null;
	cargoSuporteExtra?: string | null;
	cargoMembro?: string | null;
	/** Canal onde aviso quem entrou. */
	canalEntradas?: string | null;
	/** Canal onde aviso quem saiu. */
	canalSaidas?: string | null;
}

export type UnidadeDeTempo = 'segundos' | 'minutos' | 'horas' | 'dias' | 'meses';

export interface DuracaoSorteio {
	valor: number;
	unidade: UnidadeDeTempo;
}

/** Prêmio entregue sozinho na DM de quem ganhar. */
export interface PremioSorteio {
	texto: string;
	/** Cada linha vai para um vencedor diferente (ex.: um código por linha). */
	porLinha: boolean;
	/** Quantas linhas já foram entregues (para o "sortear outro" não repetir). */
	usadas?: number;
}

/** O que a pessoa precisa fazer antes de participar. Cada sorteio tem os seus, com o próprio link. */
export interface RequisitosSorteio {
	ativo: boolean;
	titulo: string;
	descricao: string;
	/** Aonde o botão leva. */
	link: string;
	/** O texto do botão. */
	botao: string;
}

/** O que o ganhador precisa provar antes de receber o prêmio. */
export interface ProvaSorteio {
	/** Desligado, não peço print: o prêmio continua esperando a aprovação. */
	pedir: boolean;
	/** O que o print precisa mostrar. Vazio = uso os requisitos do sorteio. */
	texto: string;
}

/** O produto da loja que saiu no sorteio diário. */
export interface ProdutoDoSorteio {
	id: string;
	campoId: string;
	nome: string;
	/** Depois da aprovação, entrego uma unidade do estoque da loja. */
	doEstoque: boolean;
}

export type StatusSorteio = 'rascunho' | 'ativo' | 'encerrado' | 'cancelado';

export interface EntregaPremio {
	ok: boolean;
	/** Linha do prêmio que ficou com essa pessoa (quando é um prêmio por vencedor). */
	linha?: number;
	/** Por que não chegou (ex.: DM fechada). */
	motivo?: string;
}

export interface Sorteio {
	id: string;
	guildId: string;
	titulo: string;
	descricao: string;
	/** Quantas pessoas ganham. */
	vencedores: number;
	duracao: DuracaoSorteio;
	canalId: string | null;
	/** Vazio = todo mundo pode participar. */
	cargosPermitidos: string[];
	/** Quem tem um destes cargos entra com 2 chances. */
	cargosDuplos: string[];
	premio: PremioSorteio | null;
	status: StatusSorteio;
	/** Quem está participando → quantas entradas (1 ou 2). */
	participantes: Record<string, number>;
	mensagemId: string | null;
	/** Quando termina (ms); definido ao enviar. */
	terminaEm: number | null;
	ganhadores: string[];
	/** Resultado da entrega do prêmio na DM de cada vencedor. */
	entregas: Record<string, EntregaPremio>;
	autorId: string;
	criadoEm: number;
	enviadoEm: number | null;
	encerradoEm: number | null;
	/** Imagem grande na mensagem (ex.: a capa do jogo sorteado). */
	imagem?: string | null;
	/** Botão "Ver na loja" na mensagem. */
	link?: string | null;
	/** Feito pelo sorteio diário. */
	diario?: boolean;
	produto?: ProdutoDoSorteio | null;
	requisitos?: RequisitosSorteio | null;
	/** Quem já tocou em Participar e viu os requisitos → quando. Ainda não participa. */
	viram?: Record<string, number>;
	/** Quem confirmou os requisitos → quando. */
	entrou?: Record<string, number>;
	prova?: ProvaSorteio | null;
	/** Um ganhador ainda espera a validação: o sorteio não sai do histórico. */
	validando?: boolean;
	/** O Discord não respondeu na hora de escolher os ganhadores: quando tento de novo. */
	adiado?: { ate: number; vezes: number; motivo: string } | null;
	/**
	 * Já terminou, mas ainda falta contar o resultado no canal ou entregar os prêmios. Fica salvo para
	 * continuar depois de um reinício ou de uma falha do Discord.
	 */
	/** `validar`: quem ganhou agora e precisa passar pela validação. */
	aConcluir?: { anunciar: string[] | null; validar?: string[]; outro: boolean; ate: number; vezes: number } | null;
}

/** Produtos: um tipo de post automático da loja (Produtos, Jogos ou Contas). */
export interface ConfigPostagem {
	ativo: boolean;
	canalId: string | null;
	/** Produtos da loja acompanhados. */
	produtos: string[];
	/** Se alguém já escolheu os produtos (senão uso a sugestão ao abrir). */
	escolheuProdutos: boolean;
	cor: number;
	/** Cargo marcado em cada post. */
	cargoId: string | null;
	ultimoErro: { em: number; motivo: string } | null;
	/** Os últimos posts, do mais novo para o mais antigo. */
	historico: { em: number; nome: string; url: string }[];
}

/**
 * Os textos do post de jogo (e do post de produto novo). Aceitam {jogo} (ou {produto}), {loja},
 * {preco}, {qtd}, {unidades} e {entrega} (em maiúsculas, como {LOJA}, o valor sai em maiúsculas)
 * e ícones como :raio:.
 */
export interface TextosDoJogo {
	/** A linha logo abaixo do nome do jogo (vazio = sem essa linha). */
	destaque: string;
	/** Uma vantagem por linha (vazio = sem a lista). */
	lista: string;
	/** O texto pequeno no fim do post (vazio = sem rodapé). */
	rodape: string;
	/** O botão que leva para a página do jogo no site. */
	botao: string;
}

export interface ConfigJogos extends ConfigPostagem {
	/** A faixa do post com a cor que mais aparece na capa de cada jogo (sem capa ou sem cor: a cor escolhida). */
	corDaCapa: boolean;
	textos: TextosDoJogo;
}

/**
 * Os posts de produtos novos na loja (os que não são jogos da Steam nem contas). Não usa
 * `produtos` nem `escolheuProdutos`: olha a loja inteira, menos o que fica de fora.
 */
export interface ConfigOutros extends ConfigJogos {
	/** Categorias da loja que ficam de fora (null = as de jogos e de contas, achadas pelo nome). */
	categoriasDeFora: string[] | null;
}

/** Produtos: posts automáticos com os produtos novos, os jogos novos e as contas novas no estoque da loja. */
export interface ConfigProdutos {
	outros: ConfigOutros;
	jogos: ConfigJogos;
	contas: ConfigPostagem;
}

/** Os textos da Divulgação. Aceitam {loja} e {qtd} (quantos produtos estão na mensagem); vazio = o padrão. */
export interface TextosDaDivulgacao {
	titulo: string;
	chamada: string;
}

/**
 * Divulgação: uma mensagem com os produtos da loja, montada pelo bot a partir do site e postada
 * de novo de tempos em tempos no canal escolhido (cada vez atualizada).
 */
export interface ConfigDivulgacao {
	ativo: boolean;
	canalId: string | null;
	/** De quantas em quantas horas a mensagem sai de novo. */
	intervaloHoras: number;
	cor: number;
	cargoId: string | null;
	textos: TextosDaDivulgacao;
	/** Os produtos esgotados aparecem (como "esgotado") ou ficam de fora. */
	esgotados: boolean;
	/** Produtos que quem cuida da loja tirou da mensagem. */
	tirados: string[];
	/** Produtos que as regras do Discord deixariam de fora, colocados de volta por quem cuida da loja. */
	liberados: string[];
	/** A mensagem que está no canal agora (sai quando a próxima é postada). */
	mensagem: { canalId: string; mensagemId: string; em: number } | null;
	/** Quando sai a próxima (null = desligada). */
	proxima: number | null;
	/** `vezes`: quantas tentativas seguidas não deram certo. */
	ultimoErro: { em: number; motivo: string; vezes?: number } | null;
}

/** A postagem automática de jogos: de tempos em tempos, jogos da loja saem no canal dos posts de Jogos. */
export interface ConfigJogosNoTempo {
	ativo: boolean;
	/** De quantos em quantos minutos. */
	intervaloMin: number;
	/** Quantos jogos saem a cada vez. */
	quantidade: number;
	/** Quando sai a próxima (null = desligada). */
	proxima: number | null;
	ultima: number | null;
	/** Os jogos já postados (ids de produto ou de variação), do mais antigo para o mais novo. */
	postados: string[];
	/** `vezes`: quantas tentativas seguidas não deram certo. */
	ultimoErro: { em: number; motivo: string; vezes?: number } | null;
}

/** Uma conta acompanhada: o estoque visto por último e o post dela que está à venda no canal. */
export interface ContaVista {
	qtd: number;
	/** `banner`: o banner que deu a cor da barra do post (sem ele, a barra está com a cor do painel). */
	post?: { canalId: string; mensagemId: string; qtd: number; banner?: string };
}

/** O que já vi na loja, para postar só o que é novo (null = ainda sem a primeira olhada). */
export interface VistosDaLoja {
	/** Produtos já conhecidos (ids de produto), para os posts de produtos novos. */
	outros: string[] | null;
	/** Jogos já conhecidos (ids de produto ou de variação). */
	jogos: string[] | null;
	contas: Record<string, ContaVista> | null;
	/** Tipos que precisam de uma nova olhada sem postar (ao ligar, a loja não respondeu). */
	refazer?: ('outros' | 'jogos' | 'contas')[];
}

/**
 * Atualizações do site: cada novidade nova da página Novidades do site (a lista do tema) vira
 * uma mensagem no canal, com o botão Conferir Atualização.
 */
/**
 * Os textos da Nota de Atualização (o post de cada atualização do site). Aceitam palavras como
 * {titulo} e {saudacao}, e ícones como :sino:.
 */
export interface TextosDaAtualizacao {
	/** O título, em letras grandes. */
	titulo: string;
	/** A saudação, antes do resumo (vazio = sem saudação). */
	saudacao: string;
	/** O título da lista com os detalhes (vazio = só a lista). */
	secao: string;
	/** A frase do fim (vazio = sem). */
	fechamento: string;
	/** O botão que leva para a atualização no site. */
	botao: string;
}

export interface ConfigAtualizacoes {
	ativo: boolean;
	canalId: string | null;
	cor: number;
	/** Cargo marcado em cada post. */
	cargoId: string | null;
	/** Imagem grande dos posts. Sem ela, vai a imagem do produto da atualização (quando ela leva a um produto). */
	banner: { url?: string; arquivo?: string; nome?: string } | null;
	/** A demonstração animada da atualização (a da página Novidades) vira o banner do post, como GIF (no lugar do banner). */
	animacao: boolean;
	textos: TextosDaAtualizacao;
	/** Novidades já conhecidas (ids). null = ainda sem a primeira olhada depois de ligar. */
	vistas: string[] | null;
	ultimoErro: { em: number; motivo: string } | null;
	/** Quando apareceram atualizações demais de uma vez (a lista do site foi trocada): marquei como vistas sem postar. */
	pulou: { em: number; quantas: number } | null;
	/** Os últimos posts, do mais novo para o mais antigo. */
	historico: { em: number; nome: string; url: string }[];
}

/** Call: o bot fica conectado numa call do servidor (só presença, sem áudio). */
export interface ConfigCall {
	ativo: boolean;
	canalId: string | null;
	/** Aparece com o microfone desligado. */
	mutado: boolean;
	/** Aparece com o áudio desligado (não ouve a call). */
	surdo: boolean;
	/** Por que não consegui entrar ou ficar na call. */
	ultimoErro: { em: number; motivo: string } | null;
}

/** Um campo (variação) de um produto da loja que pode ser sorteado, como "Com Pin". */
export interface CampoSorteavel {
	id: string;
	nome: string;
}

/** Um produto da loja que pode sair no sorteio diário, com os campos que podem ser sorteados. */
export interface ProdutoSorteavel {
	id: string;
	nome: string;
	/** Todos os campos do produto, inclusive os que a loja criar depois. */
	todos: boolean;
	/** Os campos escolhidos (com "todos", os que a loja tinha da última vez que olhei). */
	campos: CampoSorteavel[];
}

/** Um sorteio diário que já saiu. */
export interface SorteioDoDia {
	em: number;
	rodada: number;
	produto: string;
	premio: string;
	sorteioId: string;
	/** O campo sorteado estava sem estoque na loja. */
	semEstoque?: true;
}

/** Sorteio diário: todo dia, um produto da loja (cada um uma vez por rodada, com um campo aleatório). */
export interface ConfigSorteioDiario {
	ativo: boolean;
	canalId: string | null;
	/** Horário de começar, em minutos depois da meia-noite (fuso do bot). */
	horario: number;
	duracao: DuracaoSorteio;
	vencedores: number;
	/** Vazio = todo mundo pode participar. */
	cargosPermitidos: string[];
	produtos: ProdutoSorteavel[];
	/** Já escolheu os produtos (ou recebeu a sugestão): não sugere de novo. */
	escolheuProdutos: boolean;
	/** Modelos da mensagem: {premio}, {produto}, {campo}, {preco} e {link} são trocados. */
	titulo: string;
	descricao: string;
	/** O que chega na DM de quem ganhar, depois da aprovação. Vazio = nada. */
	mensagemPremio: string;
	/** Valem para cada sorteio que sair. Os textos aceitam os mesmos {campos}. */
	requisitos?: RequisitosSorteio | null;
	prova?: ProvaSorteio | null;
	/** Depois da aprovação, entrego uma unidade do estoque da loja (se o produto tiver entrega automática). */
	doEstoque: boolean;
	/** No fim de cada rodada, pergunta na DM se continua com os mesmos produtos. */
	perguntar: boolean;
	/** Quem ligou o sorteio diário: recebe a pergunta e os avisos. */
	responsavel: string | null;
	/** Parado até escolherem os novos produtos. */
	pausado: boolean;
	/** O que já saiu nesta rodada: produtos (ou os campos, quando há um produto só). */
	sorteados: string[];
	/** Campos que já saíram de cada produto, para variar entre as rodadas. */
	camposUsados: Record<string, string[]>;
	rodada: number;
	/** Dia (AAAA-MM-DD, no fuso do bot) do último sorteio. */
	ultimoDia: string | null;
	/** Por que o último sorteio não saiu (some quando um sai). */
	ultimoErro: { em: number; motivo: string } | null;
	historico: SorteioDoDia[];
}

export interface EstatisticasSorteios {
	realizados: number;
	participacoes: number;
}

// ---------- Automações ----------

export type EstadoDoCanal = 'aberto' | 'fechado';
/** Como estava a permissão de @everyone antes de eu fechar o canal. */
export type EstadoPermissao = 'permitido' | 'negado' | 'neutro';

/** Lock-Unlock: fecha o canal para todo mundo num horário e abre em outro. */
export interface RegraLock {
	id: string;
	canalId: string;
	/** Minutos desde a meia-noite (22:00 → 1320). */
	fecha: number;
	abre: number;
	ativo: boolean;
	/** Mando um aviso no canal quando fecho e quando abro. */
	avisar: boolean;
	/** Como eu deixei o canal da última vez. */
	estado: EstadoDoCanal;
	/** Permissões de @everyone antes de eu fechar (para devolver iguais ao abrir). */
	anterior: { enviar: EstadoPermissao; topicos: EstadoPermissao } | null;
	/** Aberto ou fechado à mão até esse instante (ms): até lá o horário não vale. */
	manual: { estado: EstadoDoCanal; ate: number } | null;
	ultimoAvisoId: string | null;
	/** `vezes`: quantas tentativas seguidas o Discord recusou ou não respondeu. */
	ultimoErro: { em: number; motivo: string; vezes?: number } | null;
}

export interface ConfigFeedbacks {
	ativo: boolean;
	canais: string[];
	/** Reações que eu coloco em todo feedback (emoji, :icone: ou <:nome:id>). */
	emojis: string[];
	/** Aviso na DM dos administradores quando um feedback parece negativo. */
	alertarNegativos: boolean;
	/** Quem recebe os alertas na DM. Vazio = o dono do servidor e quem tem o Cargo de Administrador. */
	destinatarios: string[];
}

/** Um alerta de feedback negativo ("Possível Avaliação Negativa") enviado na DM. */
export interface AlertaFeedback {
	/** Canal e mensagem do feedback. */
	canal: string;
	mensagem: string;
	autor: { id: string; tag: string; avatar: string };
	conteudo: string;
	/** Quando o feedback foi enviado e quando eu mandei o alerta (ms). */
	enviadaEm: number;
	detectadoEm: number;
	analise: { avaliacao: string | null; espera: string | null; palavras: string[]; categorias: string[] };
	/** O alerta na DM de cada pessoa: [canal da DM, mensagem]. */
	copias: [string, string][];
	/** O que foi decidido, por quem e quando. */
	status?: { acao: 'apagada' | 'mantida'; por: string; em: number };
}

export interface RecompensaConvite {
	convites: number;
	mensagem: string;
}

export interface ConfigConvites {
	ativo: boolean;
	canalId: string | null;
	mensagem: string;
	/** Quando não dá para saber quem convidou. */
	mensagemDesconhecido: string;
	/** Quando a pessoa entra pelo link personalizado do servidor (discord.gg/nome). */
	mensagemVanity: string;
	recompensas: RecompensaConvite[];
}

export interface ContagemConvites {
	/** Quantas pessoas entraram pelos convites dessa pessoa. */
	entradas: number;
	/** Quantas delas saíram depois. */
	saidas: number;
	/** Recompensas já entregues (quantidade de convites de cada uma). */
	recompensas?: number[];
}

export interface DadosConvites {
	/** Quem convidou → contagem. */
	contagem: Record<string, ContagemConvites>;
	/** Quem entrou → quem convidou. */
	convidadoPor: Record<string, string>;
	/** Quem saiu e já foi descontado de quem convidou (até voltar). */
	fora?: Record<string, true>;
}

// ---------- Proteção ----------

export type TipoPunicao = 'apagar' | 'castigo' | 'expulsar' | 'banir';

export interface Punicao {
	tipo: TipoPunicao;
	/** Duração do castigo (timeout), em minutos. */
	minutos: number;
}

export interface ConfigModeracao {
	/** Canal de logs de todos os módulos da moderação. */
	canalLogs: string | null;
	selfbot: { ativo: boolean; limite: number; limiteSuspeito: number; segundos: number; punicao: Punicao };
	convites: { ativo: boolean; whitelist: string[]; punicao: Punicao };
	armadilha: { ativo: boolean; canais: string[]; punicao: Punicao };
}

export type TipoProtecao = 'cargos' | 'canais' | 'banimentos' | 'expulsoes' | 'cargosSensiveis' | 'bots';
export type PunicaoAntiRaid = 'remover_cargos' | 'expulsar' | 'banir';

export interface LimiteProtecao {
	ativo: boolean;
	porMinuto: number;
	porHora: number;
}

export interface ConfigAntiRaid {
	ativo: boolean;
	punicao: PunicaoAntiRaid;
	canalLogs: string | null;
	protegerUrl: boolean;
	/** Quem tem estes cargos nunca é punido pelo Anti-Raid. */
	cargosImunes: string[];
	/** Quem tem estes cargos pode adicionar bots. */
	cargosBots: string[];
	protecoes: Record<TipoProtecao, LimiteProtecao>;
}

// ---------- Customizar ----------

export type TipoStatus = 'jogando' | 'assistindo' | 'ouvindo' | 'competindo' | 'personalizado';

export interface StatusDoBot {
	tipo: TipoStatus;
	texto: string;
}

export interface ConfigCustomizar {
	/** Status 1 e Status 2: se os dois existirem, eles se revezam. */
	status: (StatusDoBot | null)[];
	presenca: 'online' | 'idle' | 'dnd';
}

// ---------- Pedir estoque ----------

export interface MensagemDePedidos {
	canalId: string;
	mensagemId: string;
	/** Quando foi enviada (a data do rodapé continua a mesma quando a mensagem é atualizada). */
	enviadaEm: number;
	/** A aparência de fábrica mudou e a mensagem do canal ainda é a de antes. */
	refazer?: boolean;
}

/**
 * Os textos da mensagem de pedidos no canal. Uma seção some quando o título e o texto dela estão
 * vazios. Aceitam {servidor}, {bot}, {espera} e {data}, e ícones como :estoque:.
 */
export interface TextosDoPedido {
	titulo: string;
	descricao: string;
	comoTitulo: string;
	comoTexto: string;
	incluirTitulo: string;
	/** Um item por linha (cada um com uma setinha). */
	incluirLista: string;
	atencaoTitulo: string;
	/** Linhas com {espera} somem quando não há espera entre pedidos. */
	atencaoTexto: string;
	prontoTitulo: string;
	prontoTexto: string;
	botao: string;
	/** O texto pequeno no fim (vazio = sem rodapé). */
	rodape: string;
}

/** Um campo do formulário: o nome que aparece em cima e o texto de exemplo dentro dele. */
export interface CampoDoPedido {
	rotulo: string;
	dica: string;
}

export type ModoDoCampo = 'opcional' | 'obrigatorio' | 'escondido';

/** O formulário que o cliente preenche. */
export interface FormularioDoPedido {
	titulo: string;
	produto: CampoDoPedido;
	descricao: CampoDoPedido & { modo: ModoDoCampo };
	link: CampoDoPedido & { modo: ModoDoCampo };
}

/** Uma imagem da mensagem de pedidos: um link ou um arquivo enviado (guardado em data/imagens). */
export type ImagemDoPedido = { url: string } | { arquivo: string; nome: string } | null;
export type IconeDoPedido = 'topo' | 'como' | 'incluir' | 'itens' | 'atencao' | 'pronto' | 'botao' | 'rodape';

/** O visual da mensagem de pedidos. */
export interface VisualDoPedido {
	/** A mensagem inteira escrita livremente, no lugar das seções (vazio = as seções). */
	livre: string;
	/** Os ícones trocados (vazio = sem ícone; os que faltam são os de fábrica). */
	icones: Partial<Record<IconeDoPedido, string>>;
	imagem: ImagemDoPedido;
	/** A imagem pequena no canto do primeiro texto. */
	miniatura: ImagemDoPedido;
	corDoBotao: 'azul' | 'cinza' | 'verde' | 'vermelho';
	/** Botões de link embaixo do botão de pedir. */
	links: { nome: string; url: string; emoji?: string }[];
	caixa: boolean;
	divisores: boolean;
	/** A barra usa a cor da imagem (calculada ao salvar e guardada em `cor`). */
	corDaImagem: boolean;
	imagemEmbaixo: boolean;
	botaoEmbaixo: boolean;
	/** Qual aparência de fábrica o painel já tem (sem isto, é de antes do banner embaixo do texto). */
	modelo?: number;
}

/** Um painel de pedir estoque: a mensagem num canal, com os textos e o formulário dele. */
export interface PainelDePedidos {
	id: string;
	/** Canal onde chegam os pedidos desse painel. */
	canalLogs: string | null;
	/** A última mensagem enviada com o botão de pedir (é atualizada quando os textos mudam). */
	mensagem: MensagemDePedidos | null;
	textos: TextosDoPedido;
	visual: VisualDoPedido;
	formulario: FormularioDoPedido;
	/** Minutos entre um pedido e outro da mesma pessoa nesse painel (0 = sem espera). */
	cooldown: number;
	/** Cor da barra da mensagem (null = sem cor). */
	cor: number | null;
	/** Pedidos recebidos e clientes avisados desde o começo. */
	total: number;
	avisados: number;
	criadoEm: number;
}

/** Pedir estoque: um ou mais painéis (cada um pode ficar num canal diferente). */
export interface ConfigEstoque {
	paineis: PainelDePedidos[];
}

export interface PedidoEstoque {
	id: string;
	userId: string;
	/** Nome de usuário na hora do pedido (aparece no log). */
	usuario: string;
	produto: string;
	descricao: string;
	link: string | null;
	criadoEm: number;
	/** Mensagem do pedido no canal de logs. */
	logCanalId: string;
	logMensagemId: string | null;
	avisadoEm: number | null;
	avisadoPor: string | null;
	/** O painel por onde veio (os pedidos de antes dos painéis são do primeiro). */
	painelId?: string;
}
