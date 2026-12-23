import type { Guild } from 'discord.js';
import { registrarEvento } from '../logs/registrar';

type Registro = Parameters<typeof registrarEvento>[2];
export const avisarEntregas = (guild: Guild, tipo: string, r: Registro) => void registrarEvento(guild, `entregas_dm.${tipo}`, r);
export const avisarFeedback = (guild: Guild, tipo: string, r: Registro) => void registrarEvento(guild, `feedback_dm.${tipo}`, r);
