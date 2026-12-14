/**
 * Fim de cada rodada (turno) da batalha: encerra os efeitos que duram até o fim da cena.
 *
 * Cada turno da batalha em massa é tratado como uma cena: ao encerrar o turno (depois do Teste dos Generais),
 * os efeitos com duração "fim da cena" saem dos atores da batalha (heróis, generais e substitutos).
 * Só esses efeitos: condições sem duração, efeitos em turnos/rodadas e magias sustentadas não mudam.
 */
import { L } from "./modulo.js";

const escapar = (texto) => foundry.utils.escapeHTML(String(texto ?? ""));

/** Atores da batalha, sem repetição (um herói pode estar como token e como ator). */
async function atoresDaBatalha(estado) {
	const uuids = new Set([
		...(estado.herois ?? []).map((h) => h.uuid),
		...(estado.exercitos ?? []).flatMap((ex) => [ex.general?.uuid, ex.substituto?.uuid])
	].filter(Boolean));
	const atores = new Map();
	for (const uuid of uuids) {
		const doc = await fromUuid(uuid).catch(() => null);
		const ator = doc?.documentName === "Actor" ? doc : doc?.actor ?? null;
		if (ator) atores.set(ator.uuid, ator);
	}
	return [...atores.values()];
}

/** @returns {Promise<{nome: string, efeitos: string[]}[]>} o que foi removido */
export async function encerrarEfeitosDeCena(estado) {
	const removidos = [];
	for (const ator of await atoresDaBatalha(estado)) {
		const efeitos = ator.effects.filter((e) => e.duration?.expiry === "sceneEnd");
		if (!efeitos.length) continue;
		try {
			await ator.deleteEmbeddedDocuments("ActiveEffect", efeitos.map((e) => e.id));
			removidos.push({ nome: ator.token?.name ?? ator.name, efeitos: efeitos.map((e) => e.name) });
		} catch (erro) {
			console.warn("t20-batalha-em-massa |", erro);
		}
	}
	if (removidos.length) await mensagemFimDeCena(estado.turno, removidos);
	return removidos;
}

async function mensagemFimDeCena(turno, removidos) {
	const itens = removidos
		.map(({ nome, efeitos }) => `<li><b>${escapar(nome)}:</b> ${efeitos.map(escapar).join(", ")}</li>`)
		.join("");
	const content = `
		<div class="t20bm-fim-cena">
			<h3><i class="fa-solid fa-clapperboard"></i> ${escapar(L("Cena.Titulo", { turno }))}</h3>
			<ul>${itens}</ul>
		</div>`;
	await ChatMessage.create({ content, speaker: ChatMessage.getSpeaker({ alias: L("Titulo") }) });
}
