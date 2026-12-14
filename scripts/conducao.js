/**
 * T8 — Condução das etapas (puro, testável em Node): pré-batalha (terreno, motivação), iniciar, avançar e voltar.
 * Recebe e devolve estados completos (cópias); quem grava é o mestre (armazenamento.gravarBatalha).
 */
import { MODIFICADORES_GUERRA, ETAPA_PRE, ETAPAS } from "./constantes.js";
import { completarEstado, novaRodada, estadoInicialDoHeroi } from "./estado.js";
import { proximaEtapa, etapaAnterior, motivacao } from "./regras.js";
import { registrarInicio } from "./posicionamento.js";

const modificadorB2 = (chave, valor) => {
	const m = MODIFICADORES_GUERRA.find((x) => x.chave === chave);
	return { chave, nome: m.nome, detalhe: m.detalhe, valor: valor ?? m.valor, automatico: true };
};

/** Tira de um exército os modificadores com estas chaves (para refazer terreno/motivação sem duplicar). */
const semChaves = (lista, chaves) => lista.filter((m) => !chaves.includes(m.chave));

/* ---------------- Pré-batalha ---------------- */

/** Terreno: o vencedor do teste oposto de Sobrevivência recebe Terreno favorável (+2); refazer substitui. */
export function aplicarTerreno(salvo, vencedor) {
	const e = completarEstado(salvo);
	e.exercitos.forEach((ex, i) => {
		ex.modificadores = semChaves(ex.modificadores, ["terreno"]);
		if (i === vencedor) ex.modificadores.push(modificadorB2("terreno"));
	});
	return e;
}

/** Motivação de um exército pelo total do teste de Atuação: motivadas (+1, +1 a cada 5) ou desmotivadas (−2). */
export function aplicarMotivacao(salvo, lado, total) {
	const e = completarEstado(salvo);
	const ex = e.exercitos[lado];
	ex.modificadores = semChaves(ex.modificadores, ["motivadas", "desmotivadas"]);
	const valor = motivacao(total);
	if (valor > 0) ex.modificadores.push(modificadorB2("motivadas", valor));
	else if (valor < 0) ex.modificadores.push(modificadorB2("desmotivadas", valor));
	return { estado: e, valor };
}

/* ---------------- Etapas ---------------- */

export const etapaAtual = (salvo) => completarEstado(salvo).etapa;

/**
 * Avança uma etapa. Da pré-batalha, inicia a batalha (Turno 1, Preparação) e trava Lobos solitários.
 * Depois do Teste dos Generais, começa o turno seguinte com uma rodada nova.
 * @returns {{ estado: object, entrou: string, novoTurno: boolean }}
 */
export function avancarEtapa(salvo) {
	const e = completarEstado(salvo);
	if (e.fim) return { estado: e, entrou: e.etapa, novoTurno: false }; // batalha encerrada: nada avança
	const prox = proximaEtapa(e.etapa, e.turno);
	if (e.etapa === ETAPA_PRE) {
		// A batalha começa: o estado de cada herói (estandarte, morto) começa do zero.
		e.iniciada = true;
		e.herois = e.herois.map(estadoInicialDoHeroi);
	}
	e.etapa = prox.etapa;
	e.turno = prox.turno;
	if (prox.novaRodada) e.rodada = novaRodada();
	// Posicionamento: registra onde cada token começa (o movimento é medido a partir daqui).
	const final = e.etapa === "posicionamento" ? registrarInicio(e) : e;
	return { estado: final, entrou: e.etapa, novoTurno: prox.novaRodada };
}

/** Volta uma etapa dentro do turno (não volta para antes da Preparação nem para a pré-batalha). */
export function voltarEtapa(salvo) {
	const e = completarEstado(salvo);
	if (e.fim) return { estado: e, mudou: false };
	const ant = etapaAnterior(e.etapa, e.turno);
	const mudou = ant.etapa !== e.etapa;
	e.etapa = ant.etapa;
	return { estado: e, mudou };
}

/* ---------------- Preparação e Posicionamento: jogadores prontos ---------------- */

/** Etapas em que cada jogador marca que concluiu, e a etapa avança quando todos marcam. */
export const ETAPAS_COM_PRONTOS = ["preparacao", "posicionamento"];

/** Marca (ou desmarca) que um jogador concluiu a etapa atual (ou a informada). */
export function marcarPronto(salvo, userId, pronto = true, etapa = null) {
	const e = completarEstado(salvo);
	const chave = etapa ?? e.etapa;
	const atuais = new Set(e.rodada.prontos?.[chave] ?? []);
	if (pronto) atuais.add(userId);
	else atuais.delete(userId);
	e.rodada.prontos = { ...e.rodada.prontos, [chave]: [...atuais] };
	return e;
}

export const prontosDa = (salvo, etapa = null) => {
	const e = completarEstado(salvo);
	return e.rodada.prontos?.[etapa ?? e.etapa] ?? [];
};

/** Todos os jogadores obrigatórios marcaram a etapa atual? (Sem obrigatórios, nunca avança sozinho.) */
export function todosProntos(salvo, obrigatorios, etapa = null) {
	const prontos = new Set(prontosDa(salvo, etapa));
	return obrigatorios.length > 0 && obrigatorios.every((id) => prontos.has(id));
}

/* ---------------- Evento: sorteios por área ---------------- */

export function registrarEvento(salvo, area, evento) {
	const e = completarEstado(salvo);
	e.rodada.eventos = { ...e.rodada.eventos, [area]: evento };
	return e;
}

/* ---------------- Evento: jogador sorteado rola os eventos da rodada ---------------- */

export function definirQuemRolaEvento(salvo, userId) {
	const e = completarEstado(salvo);
	e.rodada.rolaEvento = userId;
	return e;
}

/**
 * Pode rolar o evento desta área? Só na etapa Evento e em área com herói.
 * Mestre: sempre (inclusive rolar de novo); jogador sorteado: uma vez por área.
 */
export function podeRolarEvento(salvo, area, { ehGM, userId }) {
	const e = completarEstado(salvo);
	if (e.etapa !== "evento" || e.fim) return false;
	if (!e.herois.some((h) => h.area === area)) return false;
	if (ehGM) return true;
	return !!userId && e.rodada.rolaEvento === userId && !e.rodada.eventos?.[area];
}

export function registrarInimigo(salvo, area, inimigo) {
	const e = completarEstado(salvo);
	e.rodada.inimigos = { ...e.rodada.inimigos, [area]: inimigo };
	return e;
}

export const podeVoltar = (salvo) => {
	if (completarEstado(salvo).fim) return false;
	const etapa = completarEstado(salvo).etapa;
	return ETAPAS.findIndex((x) => x.chave === etapa) > 0;
};
