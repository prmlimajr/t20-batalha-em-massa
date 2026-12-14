/**
 * Estado de uma batalha e operações puras sobre a coleção de batalhas (sem Foundry: testável em Node).
 *
 * As batalhas não dependem de cena. Ficam numa configuração do mundo (ver armazenamento.js):
 *   batalhas = { [id]: estado }   exibida = id | ""
 */
import { caminho } from "./modulo.js";

export const VERSAO_ESTADO = 1;
// Etapas e posições (com modificadores) ficam em constantes.js (T3). Etapa "pre" = antes do Turno 1.

function exercitoPadrao(lado) {
	return {
		nome: lado === 0 ? "Seu exército" : "Exército inimigo",
		pontosIniciais: 0,
		pontos: 0,
		general: { uuid: null, nome: "", img: null, guerra: null },
		substituto: { uuid: null, nome: "", img: null, guerra: null },
		personalidades: [],
		estandartes: [],
		modificadores: []
	};
}

/** Estado inicial de uma batalha nova. */
export function estadoPadrao(nome = "") {
	return {
		v: VERSAO_ESTADO,
		nome,
		local: "",
		tamanho: "media",
		iniciada: false,
		turno: 0,
		etapa: "pre",
		imagens: {
			fundo: caminho("assets/fundo.png"),
			campo: caminho("assets/campodebatalha.png")
		},
		opcionais: {
			preBatalha: false,
			acoesAbertas: false,
			posicionamentoAvancado: false,
			lobosSolitarios: false,
			limiarVariado: false,
			danoMedio: false
		},
		exercitos: [exercitoPadrao(0), exercitoPadrao(1)],
		herois: [],
		grupoArea: 1,
		fugindo: null, // exército que começou a fugir no fim da rodada anterior (0/1)
		fim: null, // { tipo: "destruicao"|"fuga", vencedor, turno } quando a batalha termina
		tabelaInimigos: [],
		areas: [
			// O subtítulo de cada área é fixo: o nome da posição (constantes.POSICOES).
			{ posicao: "acampamento", nome: "Acampamento" },
			{ posicao: "retaguarda", nome: "Retaguarda" },
			{ posicao: "front", nome: "Front" },
			{ posicao: "atras", nome: "Atrás das linhas inimigas" }
		],
		// Combate aéreo opcional (área 4, "Sob os céus"): nome, imagem e modificador do evento.
		ceu: { ativo: false, nome: "Combate aéreo", imagem: caminho("assets/sobosceus.jpeg"), mod: 5 },
		rodada: novaRodada(),
		historico: []
	};
}

/**
 * Dados de uma rodada (zerados a cada turno):
 *   prontos   { [etapa]: userIds }  jogadores que concluíram a Preparação / o Posicionamento
 *   inicio    { grupo, herois: { uuid: área } }  posições no início do Posicionamento
 *   eventos   { [área]: { total, d20, chave, nome } }   evento sorteado em cada área ocupada
 *   inimigos  { [área]: { face, uuid, nome, img } }    tipo de inimigo sorteado em cada área ocupada
 *   ajustes   { [área]: -2 | 0 | 2 }                  Posicionamento avançado (regra opcional)
 *   rolaGeneral  usuário sorteado para rolar o general aliado
 *   generais  { 0|1: { d20, bonus, total, por } }        rolagens do Teste dos Generais
 */
/** Estado de batalha de um herói zerado: sem estandarte e vivo (o voo é do personagem, fica). */
export const estadoInicialDoHeroi = (h) => ({ ...h, estandarte: false, morto: false });

export function novaRodada() {
	return {
		prontos: {}, inicio: null, eventos: {}, inimigos: {}, ajustes: {}, rolaGeneral: null, rolaEvento: null, generais: {},
		danoTotal: 0, bonusEvento: 0, testesPericia: 0, resultadoGenerais: null
	};
}

/* ---------------- Completar / migrar ---------------- */

/**
 * Junta o estado salvo aos padrões e migra versões antigas (campos novos aparecem sem migração manual).
 * Devolve uma cópia: alterar o retorno não altera o salvo.
 */
export function completarEstado(salvo) {
	const padrao = estadoPadrao();
	if (!salvo || typeof salvo !== "object") return padrao;
	const estado = mesclar(padrao, structuredClone(salvo));
	// Listas com tamanho fixo: garantir 2 exércitos e 4 áreas mesmo se o salvo estiver incompleto.
	estado.exercitos = [0, 1].map((i) => mesclar(padrao.exercitos[i], estado.exercitos?.[i] ?? {}));
	estado.areas = padrao.areas.map((a, i) => ({ nome: estado.areas?.[i]?.nome || a.nome, posicao: a.posicao }));
	if (!estado.ceu.imagem) estado.ceu.imagem = padrao.ceu.imagem; // imagem vazia: a padrão do mapa aéreo
	delete estado.limiar; // v0 guardava o limiar; agora é sempre calculado (regras.limiarVitoria)
	delete estado.opcionais.rolandoPelosGenerais; // virou o padrão (sorteio de jogador, T11)
	delete estado.rodada.evento; // v0: um evento só; agora um por área (rodada.eventos)
	delete estado.rodada.movidos; // v0: um movimento por rodada; agora livre dentro de ±1 do início
	if (Array.isArray(estado.rodada.prontos)) estado.rodada.prontos = { preparacao: estado.rodada.prontos };
	estado.v = VERSAO_ESTADO;
	return estado;
}

/** Mescla profunda só de objetos simples; arrays e valores do salvo substituem os do padrão. */
function mesclar(padrao, salvo) {
	if (!eObjeto(padrao) || !eObjeto(salvo)) return salvo === undefined ? padrao : salvo;
	const saida = { ...padrao };
	for (const [k, v] of Object.entries(salvo)) saida[k] = k in padrao ? mesclar(padrao[k], v) : v;
	return saida;
}

const eObjeto = (x) => x !== null && typeof x === "object" && !Array.isArray(x);

/* ---------------- Ciclo de vida de uma batalha ---------------- */

/** Mantém toda a configuração e volta a batalha ao início (placar inicial, turno 0, heróis na Retaguarda). */
export function reiniciarBatalha(estado) {
	const e = completarEstado(estado);
	e.iniciada = false;
	e.turno = 0;
	e.etapa = "pre";
	e.grupoArea = 1;
	e.herois = e.herois.map(estadoInicialDoHeroi).map((h) => ({ ...h, area: 1 }));
	for (const ex of e.exercitos) {
		ex.pontos = ex.pontosIniciais;
		ex.estandartes = ex.estandartes.map((s) => ({ ...s, carregadoPor: null }));
	}
	e.rodada = novaRodada();
	e.historico = [];
	e.fugindo = null;
	e.fim = null;
	return e;
}

/* ---------------- Coleção de batalhas (puro: recebe e devolve cópias) ---------------- */

export function criarNaColecao(colecao, id, nome) {
	return { ...colecao, [id]: estadoPadrao(nome) };
}

/** Cópia com a mesma configuração, do início, com " (cópia)" no nome. */
export function duplicarNaColecao(colecao, idOrigem, idNovo, sufixo = " (cópia)") {
	const origem = colecao[idOrigem];
	if (!origem) return colecao;
	const copia = reiniciarBatalha(origem);
	copia.nome = `${copia.nome}${sufixo}`;
	return { ...colecao, [idNovo]: copia };
}

export function removerDaColecao(colecao, id) {
	const { [id]: _removida, ...resto } = colecao;
	return resto;
}

/** Lista ordenada por nome, para exibir no gerenciador. */
export function listarColecao(colecao) {
	return Object.entries(colecao ?? {})
		.map(([id, salvo]) => ({ id, ...completarEstado(salvo) }))
		.sort((a, b) => (a.nome || "").localeCompare(b.nome || "", "pt-BR"));
}
