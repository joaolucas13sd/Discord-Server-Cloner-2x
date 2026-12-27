import { GLOBAL, lerModulo, mudarModulo, verModulo } from '../armazenamento';
import { cifrar, decifrar } from '../util/cofre';
import type { ImagemEnviada } from '../util/links';

/**
 * As configurações do Auth. O que é de cada servidor (cargos, painel, mensagens) fica com as outras configurações dele e
 * vai junto no backup. O aplicativo do Discord (Client ID e Client Secret) vale para o bot inteiro: só o dono do bot
 * mexe, e o segredo fica cifrado. As contas e o histórico ficam no banco (banco.ts).
 */

export const MODULO_AUTH = 'auth';
/** O Discord aceita até tantos cargos por vez sem demorar; mais que isso é engano. */
export const MAX_CARGOS = 10;
export const MAX_PAINEIS = 5;
/** Em dias (null = não vence). */
export const VALIDADES: readonly (number | null)[] = [null, 30, 90, 180, 365];

export interface AparenciaDoPainel {
	titulo: string;
	texto: string;
	botao: string;
	/** O que o botão "Por que verificar?" responde (vazio = sem o botão). */
	porque: string;
	/** null = sem cor. */
	cor: number | null;
	imagem: ImagemEnviada | null;
}
export interface PainelPublicado {
	canalId: string;
	mensagemId: string;
}
export interface ConfigDoAuth {
	ativo: boolean;
	/** Os cargos de quem se verifica. */
	dar: string[];
	/** Os de quem ainda não se verificou: saem na verificação. */
	tirar: string[];
	/** Dá os cargos de `tirar` a quem entra sem estar verificado. */
	naEntrada: boolean;
	validade: number | null;
	/** Quando a verificação vence, os cargos voltam como eram antes dela. */
	tirarAoVencer: boolean;
	aparencia: AparenciaDoPainel;
	paineis: PainelPublicado[];
	/** A marca do painel que está nos canais (null = de antes de eu guardar). Diferente da de agora, ele é refeito sozinho. */
	visual: string | null;
	/** Vazias = as mensagens padrão. */
	certo: string;
	erro: string;
	/** O último problema que a equipe precisa resolver. */
	ultimoErro: { em: number; motivo: string } | null;
}

export const aparenciaPadrao = (): AparenciaDoPainel => ({
	titulo: 'Verificação',
	texto: 'Para liberar o seu acesso ao **{servidor}**, confirme que a conta é sua com o login oficial do Discord.\n\nLeva menos de um minuto.',
	botao: 'Verificar minha conta',
	porque:
		'A verificação protege o servidor de contas falsas e de golpes contra os clientes.\n\nEu uso o **login oficial do Discord** e só vejo o seu nome e o seu ID. Não vejo senha, e-mail nem mensagens, não coloco você em servidor nenhum e não fico com acesso à sua conta.',
	cor: null,
	imagem: null,
});
export const CERTO_PADRAO = 'Pronto, {pessoa}! O seu acesso ao **{servidor}** está liberado.';
export const ERRO_PADRAO = 'Não consegui verificar a sua conta: {motivo}.';

const padrao = (): ConfigDoAuth => ({
	ativo: false,
	dar: [],
	tirar: [],
	naEntrada: false,
	validade: null,
	tirarAoVencer: true,
	aparencia: aparenciaPadrao(),
	paineis: [],
	visual: null,
	certo: '',
	erro: '',
	ultimoErro: null,
});
export const lerConfig = (guildId: string): ConfigDoAuth => lerModulo(guildId, MODULO_AUTH, padrao);
/** Sem copiar: para o que roda a cada pessoa que entra. */
export const estaLigado = (guildId: string): boolean => verModulo<ConfigDoAuth>(guildId, MODULO_AUTH)?.ativo === true;
export const mudarConfig = (guildId: string, f: (c: ConfigDoAuth) => void): ConfigDoAuth => mudarModulo(guildId, MODULO_AUTH, padrao, f);

/** Troca {servidor}, {pessoa} e {motivo}. O que vem de fora já chega sem formatação. */
export const preencher = (t: string, valores: Record<string, string>): string => t.replace(/\{(\w+)\}/g, (inteiro, nome: string) => (Object.hasOwn(valores, nome) ? valores[nome] : inteiro));

// ---------- O aplicativo do Discord ----------

const MODULO_DO_APLICATIVO = 'auth_aplicativo';
const USO_DO_SEGREDO = 'auth:client_secret';

interface DadosDoAplicativo {
	/** null = o próprio aplicativo do bot. */
	clientId: string | null;
	/** Cifrado (src/util/cofre.ts). */
	segredo: string | null;
	/** Um endereço próprio da loja, no lugar do endereço do Worker. */
	retorno: string | null;
	/** A última conferência do Client Secret com o Discord (problema null = tudo certo). Recusado, ninguém começa um login. */
	conferido: { em: number; problema: string | null } | null;
}
const semAplicativo = (): DadosDoAplicativo => ({ clientId: null, segredo: null, retorno: null, conferido: null });
export const lerAplicativo = (): Readonly<DadosDoAplicativo> => lerModulo(GLOBAL, MODULO_DO_APLICATIVO, semAplicativo);
export const mudarAplicativo = (f: (d: DadosDoAplicativo) => void) => mudarModulo(GLOBAL, MODULO_DO_APLICATIVO, semAplicativo, f);

const doEnv = (nome: string) => process.env[nome]?.trim() || null;
export const segredoNoEnv = (): boolean => !!doEnv('AUTH_CLIENT_SECRET');

/** O Client ID e o Client Secret (null = falta o segredo). O .env vale mais que o painel. */
export function credenciais(idDoBot: string): { clientId: string; segredo: string } | null {
	const d = lerAplicativo();
	const segredo = doEnv('AUTH_CLIENT_SECRET') ?? decifrar(d.segredo, USO_DO_SEGREDO);
	return segredo ? { clientId: doEnv('AUTH_CLIENT_ID') ?? d.clientId ?? idDoBot, segredo } : null;
}
export const clientIdEmUso = (idDoBot: string): string => doEnv('AUTH_CLIENT_ID') ?? lerAplicativo().clientId ?? idDoBot;
/** Há um segredo guardado que não abre mais (a chave do cofre mudou). */
export const segredoIlegivel = (): boolean => !segredoNoEnv() && !!lerAplicativo().segredo && !decifrar(lerAplicativo().segredo, USO_DO_SEGREDO);
export const guardarSegredo = (segredo: string | null) => mudarAplicativo((d) => {
	d.segredo = segredo && cifrar(segredo, USO_DO_SEGREDO);
	d.conferido = null;
});
