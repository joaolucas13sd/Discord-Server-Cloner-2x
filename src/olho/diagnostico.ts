import type { Endereco, Evidencia } from './sinais';

/**
 * De uma evidência para as causas e o que fazer. Cada regra só vale quando o erro traz a prova dela (um código, um
 * status, um texto que o próprio bot escreve); sem prova, digo que não sei em vez de adivinhar.
 */
export interface Diagnostico {
	causas: string[];
	solucoes: string[];
}

interface Regra extends Diagnostico {
	vale(e: Evidencia): boolean;
}
const discord = (...codigos: number[]) => (e: Evidencia) => e.nome === 'DiscordAPIError' && codigos.some((c) => e.codigo === String(c));
const codigo = (r: RegExp) => (e: Evidencia) => !!e.codigo && r.test(e.codigo);
const diz = (r: RegExp) => (e: Evidencia) => r.test(e.mensagem);
const algum =
	(...f: ((e: Evidencia) => boolean)[]) =>
	(e: Evidencia) =>
		f.some((x) => x(e));

const REGRAS: readonly Regra[] = [
	{ vale: algum(discord(50013), diz(/estou sem permissão|missing permissions/i)), causas: ['Falta uma permissão do bot no servidor ou no canal, ou o cargo dele está abaixo do cargo que ele tentou mexer.'], solucoes: ['Confira em **Configurações → Diagnóstico** qual permissão falta.', 'Deixe o cargo do bot acima dos cargos que ele dá ou tira.'] },
	{ vale: algum(discord(50001), diz(/não consigo acessar esse canal|missing access/i)), causas: ['O bot não vê o canal que tentou usar.'], solucoes: ['Dê ao bot a permissão **Ver canal** nele ou escolha outro canal.'] },
	{ vale: algum(discord(10003), diz(/canal (?:não existe mais|foi apagado)|unknown channel/i)), causas: ['O canal foi apagado do servidor.'], solucoes: ['Escolha outro canal em **Configurações → Canais**.'] },
	{ vale: discord(10008), causas: ['A mensagem que o bot foi atualizar foi apagada.'], solucoes: ['Poste a mensagem de novo pelo painel do módulo, se ela ainda for usada.'] },
	{ vale: algum(discord(30013, 30005), diz(/maximum number of (?:guild )?channels/i)), causas: ['O servidor chegou ao limite de canais ou de cargos do Discord.'], solucoes: ['Apague canais ou cargos que não são mais usados.'] },
	{ vale: algum(discord(50035), diz(/o Discord recusou o conteúdo/i)), causas: ['O Discord recusou o conteúdo da mensagem: algum campo está fora do formato ou grande demais.'], solucoes: ['Veja no texto do erro qual campo foi recusado.', 'Se for um texto ou uma imagem escolhidos no painel, troque e tente de novo.'] },
	{ vale: algum(discord(40005), codigo(/^413$/)), causas: ['O arquivo passa do limite de envio do servidor.'], solucoes: ['Use um arquivo menor.'] },
	{ vale: codigo(/^demorou$/), causas: ['O Discord espera 3 segundos pela primeira resposta, e o bot não respondeu a tempo (ou a resposta já tinha sido dada).'], solucoes: ['Se acontecer muito, veja no painel o uso de memória e a latência.', 'Confira se não há duas cópias do bot ligadas.'] },
	{ vale: algum(codigo(/^ENOSPC$/), diz(/ENOSPC|no space left/i)), causas: ['O disco da hospedagem está cheio.'], solucoes: ['Libere espaço na hospedagem ou aumente o plano.'] },
	{ vale: algum(codigo(/^(?:EACCES|EPERM|EROFS)$/), diz(/EACCES|EPERM|EROFS/)), causas: ['O bot não tem permissão para gravar na pasta de dados.'], solucoes: ['Confira as permissões da pasta `data/` na hospedagem.'] },
	{ vale: algum(codigo(/^(?:ENOTFOUND|EAI_AGAIN)$/), diz(/ENOTFOUND|EAI_AGAIN/)), causas: ['O endereço não foi encontrado: a internet da hospedagem falhou, ou o endereço mudou.'], solucoes: ['Se só um serviço falha, confira o endereço dele no painel.', 'Se todos falham, é a rede da hospedagem.'] },
	{ vale: algum(codigo(/^(?:ECONN|ETIMEDOUT|EPIPE|UND_ERR|ENETUNREACH|EHOSTUNREACH|tempo esgotado)/), (e) => /^(?:TimeoutError|AbortError)$/.test(e.nome ?? ''), diz(/demorou demais para responder|não respondeu|fetch failed/i)), causas: ['O outro lado não respondeu a tempo ou cortou a conexão.'], solucoes: ['Costuma passar sozinho: o bot tenta de novo.', 'Se continuar, confira se o serviço está fora do ar.'] },
	{ vale: algum((e) => e.status === 401, diz(/erro 401|recusou (?:o segredo|a chave|a credencial)|chave .{0,30}(?:inválida|recusada|não vale)|invalid token/i)), causas: ['A chave ou o segredo usado foi recusado: foi trocado, venceu ou está errado.'], solucoes: ['Conecte de novo o serviço no painel, com a chave atual.'] },
	{ vale: algum((e) => e.status === 429, diz(/erro 429|limite de (?:uso|pedidos)|rate limit/i)), causas: ['O serviço está limitando a quantidade de pedidos.'], solucoes: ['Espere o limite renovar.', 'Se acontecer todo dia, aumente o plano do serviço ou o intervalo entre as leituras.'] },
	{ vale: algum((e) => (e.status ?? 0) >= 500, diz(/está com problema \(erro 5\d\d\)|\berro 5\d\d\b/i)), causas: ['O serviço do outro lado respondeu com erro interno. O problema é nele, e não no bot.'], solucoes: ['Espere: o bot tenta de novo sozinho.', 'Se durar, fale com o suporte do serviço.'] },
	{ vale: diz(/a chave do cofre mudou|não consigo abrir a chave/i), causas: ['O arquivo `data/cofre.chave` (ou a variável COFRE_CHAVE) mudou, e o que estava cifrado não abre mais.'], solucoes: ['Volte a chave antiga, ou conecte de novo pelo painel.'] },
	{ vale: (e) => /^(?:TypeError|ReferenceError|RangeError)$/.test(e.nome ?? '') && !!e.onde, causas: ['Defeito no código do bot: ele encontrou um valor que não esperava.'], solucoes: ['Mande esta ocorrência a quem cuida do código: o lugar exato está na evidência.'] },
	{ vale: (e) => e.nome === 'SyntaxError' || /unexpected token|is not valid JSON/i.test(e.mensagem), causas: ['Uma resposta ou um arquivo veio num formato que não dá para ler.'], solucoes: ['Se for de um serviço externo, confira se ele está funcionando.'] },
	{ vale: diz(/^o site recusou \d+ chaves?\b/i), causas: ['O site só aceita as chaves no formato e com os prêmios que a página tem, e estas estão fora disso. O bot está funcionando: as outras chaves valem.'], solucoes: ['Abra **Prêmios** no painel: a tela do produto mostra o motivo de cada chave recusada.', 'Corrija o valor da chave, ou peça ao site para aceitar esse prêmio e toque em **Enviar ao site**.', 'Não venda essas chaves até lá: o código delas não funciona na página.'] },
	{ vale: diz(/^falta (?:escolher|conectar|receber)/i), causas: ['A função está ligada, mas falta uma parte da configuração.'], solucoes: ['Termine a configuração no painel do módulo, ou desligue a função.'] },
	{ vale: diz(/me dê permissão em/i), causas: ['O bot não tem as permissões de que precisa nesse canal.'], solucoes: ['Dê ao bot as permissões citadas no problema.'] },
	{ vale: diz(/foi apagado|foram apagados/i), causas: ['O canal ou o cargo escolhido foi apagado do servidor.'], solucoes: ['Escolha outro no painel do módulo.'] },
];

export function diagnosticarErro(e: Evidencia, discordFora: Readonly<Endereco> | null = null): Diagnostico {
	const regra = REGRAS.find((r) => r.vale(e));
	const causas = [...(regra?.causas ?? [])];
	const solucoes = [...(regra?.solucoes ?? [])];
	if (discordFora && e.nome === 'DiscordAPIError' && (e.status ?? 0) >= 500) causas.push('A API do Discord está falhando neste momento.');
	if (!causas.length) return { causas: ['Ainda não identifiquei: o erro não traz prova suficiente. O texto dele está na evidência.'], solucoes: ['Veja se acontece de novo e o que estava sendo feito na hora.', 'Procure o mesmo horário no log da hospedagem, que tem o erro completo.'] };
	return { causas, solucoes };
}

/** O que foi visto, em linhas para a equipe. */
export function evidenciasDe(e: Evidencia): string[] {
	const tecnico = [e.nome, e.codigo && `código ${e.codigo}`, e.status && `HTTP ${e.status}`, e.rota].filter(Boolean).join(' · ');
	return [e.mensagem, tecnico, e.onde && `no código: ${e.onde}`].filter((x): x is string => !!x);
}
