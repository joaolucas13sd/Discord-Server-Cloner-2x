/* O fuso do bot: de onde ele vem, quem muda e o que segue ele (mensagens automáticas, tickets, sorteio diário). */
import { execFileSync } from 'node:child_process';
import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { DONO, OUTRO, SRC, ate, banco, canal, cargo, clicar, conferir, criarServidor, igual, membro, novoId, ok, textos } from './apoio/discord';

const tempo = require(`${SRC}/util/tempo`);
const { proximoEnvio, lerData } = require(`${SRC}/agendamentos/tempo`);
const { seguirFusoDoBot } = require(`${SRC}/agendamentos/agendador`);
const { dentroDoHorario } = require(`${SRC}/tickets/dados`);
const { horaDeSortear, proximoSorteio, comecarNoHorario, padraoDiario } = require(`${SRC}/sorteios/diario`);

const HORA = 60 * 60_000;
/** O fuso que um bot recém-ligado usa, com essa variável. */
const fusoAoLigar = (FUSO_HORARIO: string) =>
	execFileSync(process.execPath, [...process.execArgv, '-e', `process.stdout.write(require('${SRC}/util/tempo').fusoDoBot())`], { env: { ...process.env, FUSO_HORARIO }, stdio: ['ignore', 'pipe', 'ignore'] }).toString();

conferir('fuso horário', async () => {
	// ---------- A lista ----------
	igual(tempo.FUSOS.length, 20, '20 fusos no painel');
	igual(new Set(tempo.FUSOS.map((f: any) => f.id)).size, 20, 'nenhum repetido');
	const invalidos = tempo.FUSOS.filter((f: any) => !tempo.fusoValido(f.id));
	igual(invalidos, [], 'o Node conhece todos');
	ok(tempo.FUSOS.every((f: any) => f.cidade.length <= 80 && f.onde.length <= 100), 'cabem no menu do Discord');
	ok(!tempo.fusoValido('Marte/Olimpo') && !tempo.mudarFuso('Marte/Olimpo'), 'fuso inventado é recusado');

	// ---------- De onde ele vem ----------
	delete process.env.FUSO_HORARIO;
	igual(tempo.fusoDoBot(), 'America/Sao_Paulo', 'sem escolha: Brasília');
	igual(fusoAoLigar(''), 'America/Sao_Paulo', 'ao ligar sem nada: Brasília');
	igual(fusoAoLigar('America/Manaus'), 'America/Manaus', 'ao ligar com o do .env');
	igual(fusoAoLigar('Nada/Disso'), 'America/Sao_Paulo', 'ao ligar com um inválido no .env: Brasília');

	// ---------- Contas ----------
	const meioDia = Date.UTC(2026, 11, 25, 12, 0);
	igual(tempo.instanteLocal({ ano: 2026, mes: 12, dia: 25 }, 9 * 60, 'America/Sao_Paulo'), meioDia, '09:00 em Brasília = 12:00 UTC');
	igual(tempo.instanteLocal({ ano: 2026, mes: 12, dia: 25 }, 8 * 60, 'America/Manaus'), meioDia, '08:00 em Manaus = 12:00 UTC');
	igual(tempo.partesNoFuso(Date.UTC(2026, 0, 1, 1, 0), 'America/Sao_Paulo'), { ano: 2025, mes: 12, dia: 31, hora: 22, minuto: 0, segundo: 0 }, 'virada do ano');
	// Horário de verão em Lisboa: a mesma hora local, com 1 hora a menos de intervalo
	const verao = { repetir: 'diaria', horario: 12 * 60, data: null, dias: [], fuso: 'Europe/Lisbon' };
	const sabado = tempo.instanteLocal({ ano: 2026, mes: 3, dia: 28 }, 12 * 60, 'Europe/Lisbon');
	igual((proximoEnvio(verao, sabado) - sabado) / HORA, 23, 'começo do horário de verão: continua ao meio-dia');
	igual(tempo.instanteLocal({ ano: 2026, mes: 3, dia: 8 }, 3 * 60 + 30, 'America/New_York'), Date.UTC(2026, 2, 8, 7, 30), 'logo depois da mudança de horário: o deslocamento certo');
	igual(lerData('hoje', Date.UTC(2026, 11, 25, 1, 0), 'America/Sao_Paulo'), { ano: 2026, mes: 12, dia: 24 }, '"hoje" é o dia do fuso');

	// ---------- Quem muda ----------
	const g = criarServidor(novoId(), 'Loja', DONO);
	const outroDono = novoId();
	const g2 = criarServidor(novoId(), 'Outra', outroDono);
	const dono = membro(g, DONO, []);
	const admin = membro(g, OUTRO, [cargo(g, novoId(), 'Admin', 10, PermissionFlagsBits.Administrator)]);
	const mudar = (servidor: any, quem: any, fuso: string) => clicar(servidor, 'lista', 'cfg:fuso-sel', quem, { values: [fuso] });
	const negado = await mudar(g, admin, 'Asia/Tokyo');
	igual(tempo.fusoDoBot(), 'America/Sao_Paulo', 'um administrador que não é o dono não muda');
	ok(/Só o dono do servidor/.test(negado.texto), 'e fica sabendo por quê', negado.texto.slice(0, 200));
	const logs = canal(g, novoId(), 'logs', ChannelType.GuildText);
	banco.salvarModulo(g.id, 'logs', { canalId: logs.id, grupos: {}, eventos: {} });

	// ---------- Mensagens automáticas ----------
	const base = { guildId: g.id, mensagem: { titulo: 'x', canalId: null }, ativo: true, apagarAnterior: false, ultimoEnvio: null, ultimoErro: null, dias: [], fuso: 'America/Sao_Paulo' };
	const agora = Date.now();
	const amanha = tempo.dataISO(tempo.somarDias(tempo.hojeNoFuso(agora), 2));
	const todoDia = { ...base, id: 'dia', repetir: 'diaria', data: null, horario: 18 * 60 };
	const umaVez = { ...base, id: 'uma', repetir: 'uma_vez', data: amanha, horario: 10 * 60 };
	// Daqui a 5 minutos em Brasília: em Tóquio essa hora já passou
	const jaja = tempo.partesNoFuso(agora + 5 * 60_000);
	const quase = { ...base, id: 'quase', repetir: 'uma_vez', data: tempo.dataISO(jaja), horario: jaja.hora * 60 + jaja.minuto };
	const pausada = { ...base, id: 'pausada', repetir: 'diaria', data: null, horario: 60, ativo: false };
	for (const a of [todoDia, umaVez, quase, pausada] as any[]) banco.criarAgendamento({ ...a, proximoEnvio: a.ativo ? proximoEnvio(a, agora) : null });
	const ler = (id: string) => structuredClone(banco.obterAgendamento(id));
	const antes = { dia: ler('dia'), uma: ler('uma'), quase: ler('quase') };

	const r = await mudar(g, dono, 'Asia/Tokyo');
	igual(tempo.fusoDoBot(), 'Asia/Tokyo', 'o dono muda');
	ok(/Tóquio/.test(r.texto), 'e vê a confirmação', r.texto.slice(0, 300));
	ok(await ate(() => logs.mensagens.length, 1000), 'e a troca vai para os registros');
	ok(/horário de Brasília → horário de Tóquio/.test(textos(logs.mensagens[0]).toString()), 'com o fuso de antes e o de agora', textos(logs.mensagens[0]));
	igual([ler('dia').horario, ler('dia').fuso], [18 * 60, 'Asia/Tokyo'], 'todo dia: a mesma hora, no fuso novo');
	const parte = tempo.partesNoFuso(ler('dia').proximoEnvio, 'Asia/Tokyo');
	igual([parte.hora, parte.minuto], [18, 0], 'todo dia: o próximo sai às 18:00 de Tóquio');
	igual((antes.uma.proximoEnvio - ler('uma').proximoEnvio) / HORA, 12, 'uma vez: 10:00 de Tóquio, 12 horas antes');
	igual(ler('quase').proximoEnvio, antes.quase.proximoEnvio, 'uma vez que já teria passado: sai no instante combinado');
	igual([ler('pausada').fuso, ler('pausada').proximoEnvio], ['Asia/Tokyo', null], 'pausada: segue o fuso e continua parada');
	seguirFusoDoBot();
	igual(ler('quase').proximoEnvio, antes.quase.proximoEnvio, 'ao ligar de novo: continua no instante combinado');

	// ---------- Tickets ----------
	const horario = { ligado: true, inicio: 9 * 60, fim: 18 * 60, dias: [0, 1, 2, 3, 4, 5, 6] };
	const meiaNoiteUtc = Date.UTC(2026, 11, 25, 1, 0); // 10:00 em Tóquio, 22:00 em Brasília
	ok(dentroDoHorario(horario, meiaNoiteUtc), 'tickets: aberto às 10:00 de Tóquio');
	tempo.mudarFuso('America/Sao_Paulo');
	ok(!dentroDoHorario(horario, meiaNoiteUtc), 'tickets: fechado às 22:00 de Brasília');

	// ---------- Sorteio diário ----------
	tempo.mudarFuso('Asia/Tokyo');
	const c = { ...padraoDiario(), ativo: true, horario: 9 * 60 };
	const manha = Date.UTC(2026, 11, 25, 0, 30); // 09:30 do dia 25 em Tóquio, 21:30 do dia 24 em Brasília
	ok(horaDeSortear(c, manha), 'sorteio: na hora, em Tóquio');
	c.ultimoDia = '2026-12-25';
	ok(!horaDeSortear(c, manha), 'sorteio: já saiu hoje');
	tempo.mudarFuso('America/Sao_Paulo');
	ok(!horaDeSortear(c, manha), 'fuso para trás: não sorteia de novo no dia 24');
	ok(!horaDeSortear(c, Date.UTC(2026, 11, 25, 13, 0)), 'fuso para trás: nem no dia 25, que já saiu');
	ok(horaDeSortear(c, Date.UTC(2026, 11, 26, 12, 0)), 'volta ao normal no dia 26');
	igual(proximoSorteio(c, manha), Date.UTC(2026, 11, 26, 12, 0), 'o próximo aparece certo no painel');
	const novo = { ...padraoDiario(), ativo: true, horario: 9 * 60 };
	ok(comecarNoHorario(novo, Date.UTC(2026, 11, 25, 15, 0)) && novo.ultimoDia === '2026-12-25', 'ligado depois da hora: começa amanhã');

	// ---------- O dono de outro servidor e o registro ----------
	await mudar(g2, membro(g2, outroDono, []), 'Europe/Lisbon');
	igual(tempo.fusoDoBot(), 'Europe/Lisbon', 'o dono do servidor muda');
	igual(fusoAoLigar('America/Manaus'), 'Europe/Lisbon', 'ao ligar de novo: a escolha do painel vale mais que o .env');
});
