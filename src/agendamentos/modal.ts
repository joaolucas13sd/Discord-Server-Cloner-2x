import { CheckboxBuilder, CheckboxGroupBuilder, ModalBuilder, RadioGroupBuilder, type ModalSubmitInteraction } from 'discord.js';
import type { Agendamento, Horario, Repeticao } from '../tipos';
import { campo, rotulo } from '../util/ui';
import {
	DIAS,
	FUSO,
	dataISO,
	formatarData,
	formatarHorario,
	hojeNoFuso,
	instanteLocal,
	lerData,
	lerDataISO,
	lerHorario,
	nomeDoFuso,
	proximoEnvio,
	somarDias,
} from './tempo';

/** O que aparece preenchido no formulário de horário. */
export interface ValoresHorario {
	repetir: Repeticao;
	horario: string;
	data: string;
	dias: number[];
	apagarAnterior: boolean;
}

export function valoresDoAgendamento(a?: Agendamento): ValoresHorario {
	if (!a) return { repetir: 'diario', horario: '', data: '', dias: [], apagarAnterior: false };
	const data = lerDataISO(a.data);
	return {
		repetir: a.repetir,
		horario: formatarHorario(a.horario),
		data: data ? formatarData(data) : '',
		dias: a.dias,
		apagarAnterior: a.apagarAnterior,
	};
}

/** O que a pessoa digitou num formulário de horário que deu erro (para não digitar de novo). */
const tentativas = new Map<string, ValoresHorario>();
export const guardarTentativa = (chave: string, v: ValoresHorario) => tentativas.set(chave, v);
export function pegarTentativa(chave: string) {
	const v = tentativas.get(chave);
	tentativas.delete(chave);
	return v;
}

const NOMES_DOS_DIAS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];

export function modalHorario(customId: string, v: ValoresHorario, titulo = 'Agendar mensagem') {
	return new ModalBuilder()
		.setCustomId(customId)
		.setTitle(titulo)
		.addLabelComponents(
			rotulo('Repetir').setRadioGroupComponent(
				new RadioGroupBuilder()
					.setCustomId('repetir')
					.setRequired(true)
					.addOptions(
						{ label: 'Uma vez', value: 'uma_vez', description: 'Só no dia do campo Data', default: v.repetir === 'uma_vez' },
						{ label: 'Todo dia', value: 'diario', default: v.repetir === 'diario' },
						{
							label: 'Em alguns dias da semana',
							value: 'semanal',
							description: 'Marque os dias logo abaixo',
							default: v.repetir === 'semanal',
						},
					),
			),
			rotulo('Dias da semana', 'Só para "Em alguns dias da semana".').setCheckboxGroupComponent(
				new CheckboxGroupBuilder()
					.setCustomId('dias')
					.setRequired(false)
					.setMinValues(0)
					.setMaxValues(7)
					// Segunda primeiro
					.addOptions([1, 2, 3, 4, 5, 6, 0].map((d) => ({ label: NOMES_DOS_DIAS[d], value: String(d), default: v.dias.includes(d) }))),
			),
			rotulo('Horário', `Ex: 18:00 ou 9h30 (${nomeDoFuso(FUSO)}).`).setTextInputComponent(
				campo('horario', { dica: '18:00', max: 10, obrigatorio: true, valor: v.horario }),
			),
			rotulo('Data', 'Só para "Uma vez". Ex: 25/12, hoje ou amanhã. Vazio: a próxima vez nesse horário.').setTextInputComponent(
				campo('data', { dica: '25/12', max: 20, valor: v.data }),
			),
			rotulo('Apagar a mensagem anterior', 'Ao enviar de novo, apago a última que enviei, para não acumular.').setCheckboxComponent(
				new CheckboxBuilder().setCustomId('apagar').setDefault(v.apagarAnterior),
			),
		);
}

export type HorarioLido =
	| { horario: Horario; apagarAnterior: boolean; proximo: number }
	| { erro: string; valores: ValoresHorario };

/** Lê e confere o formulário de horário. */
export function lerModalHorario(i: ModalSubmitInteraction, agora = Date.now()): HorarioLido {
	const escolhido = i.fields.getRadioGroup('repetir');
	const valores: ValoresHorario = {
		repetir: escolhido === 'uma_vez' || escolhido === 'semanal' ? escolhido : 'diario',
		horario: i.fields.getTextInputValue('horario').trim(),
		data: i.fields.getTextInputValue('data').trim(),
		dias: i.fields
			.getCheckboxGroup('dias')
			.map(Number)
			.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6),
		apagarAnterior: i.fields.getCheckbox('apagar'),
	};
	const erro = (motivo: string): HorarioLido => ({ erro: motivo, valores });

	const minutos = lerHorario(valores.horario);
	if (minutos === null) return erro('horário inválido: use algo como 18:00 ou 9h30');

	let repetir = valores.repetir;
	let dias: number[] = [];
	let data: string | null = null;
	if (repetir === 'semanal') {
		dias = [...new Set(valores.dias)].sort();
		if (!dias.length) return erro(`marque pelo menos um dia da semana (ex.: ${DIAS[1]})`);
		if (dias.length === 7) {
			repetir = 'diario';
			dias = [];
		}
	}
	if (repetir === 'uma_vez') {
		if (valores.data) {
			const d = lerData(valores.data, agora, FUSO);
			if (!d) return erro('data inválida: use algo como 25/12, 25/12/2026, hoje ou amanhã');
			data = dataISO(d);
		} else {
			// Sem data: a próxima vez que esse horário acontecer (hoje ou amanhã)
			const hoje = hojeNoFuso(agora, FUSO);
			data = dataISO(instanteLocal(hoje, minutos, FUSO) > agora ? hoje : somarDias(hoje, 1));
		}
	}

	const horario: Horario = { repetir, horario: minutos, data, dias, fuso: FUSO };
	const proximo = proximoEnvio(horario, agora);
	if (proximo === null) return erro('esse dia e horário já passaram');
	return { horario, apagarAnterior: valores.apagarAnterior, proximo };
}
