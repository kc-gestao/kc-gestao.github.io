// Radar da Comarca: uma linha por processo, a partir das publicações do DJEN.
// Não guarda nome de parte ou de advogado nem teor: só número, vara, tipo de ação, fase estimada, último andamento e se há advogado citado.
import { chamaApi, limpa, ehSigilo, frase, dig, dorme } from './djen.js?v=11';

const sem = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
export const chaveRadar = (trib, comarca) => trib + '_' + sem(comarca).replace(/[^a-z0-9]+/g, '-');
export const listaTribunais = async () => [...new Set((await chamaApi('comunicacao/tribunal')).flatMap(u => (u.instituicoes || []).map(i => i.sigla)))].filter(s => /^(TJ|TRF|TRT)/.test(s)).sort();
export async function listaVaras(trib, comarca) {
  const q = sem(comarca); if (q.length < 3) return [];
  return (await chamaApi('orgaos/' + encodeURIComponent(trib))).filter(o => sem(o.nome).includes(q)).map(o => ({ id: o.id, nome: o.nome })).sort((a, b) => a.nome.localeCompare(b.nome));
}

/* O que o ato diz, sem copiar o texto (que traz nomes). */
const ATOS = [[/julgo\s+(?:totalmente\s+)?procedente/i, 'pedido julgado procedente'], [/julgo\s+parcialmente\s+procedente|procedente em parte/i, 'pedido julgado procedente em parte'], [/julgo\s+(?:totalmente\s+)?improcedente/i, 'pedido julgado improcedente'],
  [/(?:julgo|declaro)\s+extint|extin(?:to|ção) (?:o|do) (?:processo|feito)/i, 'extinção do processo'], [/homolog/i, 'homologação'], [/indefiro/i, 'pedido indeferido'], [/(?:^|[^n])defiro/i, 'pedido deferido'], [/audi[êe]ncia/i, 'menciona audiência'],
  [/penhora|sisbajud|bloqueio de (?:valores|ativos)/i, 'penhora ou bloqueio'], [/cite-se|citem-se/i, 'determina citação'], [/arquiv(?:e-se|em-se|amento)/i, 'arquivamento'], [/contrarraz/i, 'contrarrazões'], [/contesta[çc]/i, 'contestação'], [/per[íi]cia|laudo/i, 'perícia']];
export function resumoAto(i, t) {
  const doc = frase(i.tipoDocumento || i.tipoComunicacao || 'Publicação').replace(/^Distribuicao de processo$/, 'Distribuição do processo');
  const m = t.match(/movimento \(seq\. \d+\)\s*([A-ZÀ-Ú ,/-]{5,90})\s*\(/); if (m) return 'Movimento: ' + m[1].trim().toLowerCase();
  if (/distribui/i.test(i.tipoComunicacao || '')) return 'Distribuição do processo';
  const a = ATOS.filter(x => x[0].test(t)).slice(0, 2).map(x => x[1]), p = t.match(/prazo\s+(?:legal\s+|comum\s+|improrrog[áa]vel\s+)?de\s+(\d{1,3})/i);
  return doc + (a.length ? ': ' + a.join(', ') : '') + (p ? '. Prazo citado: ' + (+p[1]) + ' dias' : '');
}
export const FASES = ['Inicial', 'Em andamento', 'Sentenciado', 'Recurso', 'Execução ou cumprimento', 'Carta precatória', 'Arquivamento', 'Pré-processual'];
export function faseDe(i, t) {
  const c = i.nomeClasse || '', d = (i.tipoDocumento || '') + ' ' + (i.tipoComunicacao || '');
  if (/carta (?:precat|de ordem)/i.test(c)) return 'Carta precatória'; if (/pr[ée]-processual/i.test(c)) return 'Pré-processual';
  if (/arquive-se|arquivem-se|arquivamento definitivo/i.test(t)) return 'Arquivamento';
  if (/recurso|apela[çc]|agravo/i.test(c)) return 'Recurso'; if (/cumprimento de senten|execu[çc][ãa]o/i.test(c)) return 'Execução ou cumprimento';
  if (/senten[çc]a|ac[óo]rd[ãa]o|extin[çc][ãa]o|julgamento/i.test(d) || /julgo\s+(?:\w+\s+)?(?:im)?procedente|julgo\s+extint/i.test(t)) return 'Sentenciado';
  if (/distribui|cita[çc]/i.test(d) || /cite-se/i.test(t)) return 'Inicial'; return '';
}

/** Valor em R$ citado no texto: o valor da causa, quando aparece; senão, o maior valor citado. */
export function valorDe(t) {
  const num = x => +x.replace(/\./g, '').replace(',', '.'), N = '(\\d{1,3}(?:\\.\\d{3})+(?:,\\d{2})?|\\d+(?:,\\d{2})?)';
  const c = t.match(new RegExp('(?:[àa]\\s+causa\\s+o\\s+valor|valor\\s+(?:atribu[íi]do\\s+|dado\\s+)?(?:à|a|da)\\s+(?:causa|a[çc][ãa]o))[^$]{0,40}?R\\$\\s*' + N, 'i')); if (c && num(c[1]) > 0) return [num(c[1]), 1];
  const l = [...t.matchAll(new RegExp('R\\$\\s*' + N, 'g'))].map(m => num(m[1])).filter(x => x > 0); return l.length ? [Math.max(...l), 0] : null;
}
/** Junta as publicações: uma entrada por processo, sempre com o andamento mais recente. */
export function junta(mapa, itens, cont) {
  for (const i of itens) {
    const n = dig(i.numero_processo); if (n.length !== 20 || i.motivo_cancelamento) continue;
    const t = limpa(i.texto), sig = ehSigilo(i), d = i.data_disponibilizacao, o = mapa.get(n) || { n, v: i.idOrgao, u: '', c: '', d: '', a: '', f: '', fd: '', s: 0, g: 0 };
    if (sig) o.s = 1;
    // Advogado: 2 = alguma publicação cita; 1 = há publicação e nenhuma cita; 0 = só a distribuição foi publicada.
    if ((i.destinatarioadvogados || []).length) o.g = 2; else if (!o.g && !/distribui/i.test(i.tipoComunicacao || '')) o.g = 1;
    if (/distribui/i.test(i.tipoComunicacao || '') && (!o.d || d < o.d)) o.d = d;
    if (d > o.u || (d === o.u && /distribui/i.test(o.a))) { o.u = d; o.v = i.idOrgao; o.a = resumoAto(i, t); o.c = frase(i.nomeClasse) || o.c; }
    const w = sig ? null : valorDe(t); if (w && (w[1] > (o.rc || 0) || (w[1] === (o.rc || 0) && w[0] > (o.r || 0)))) { o.r = w[0]; o.rc = w[1]; }
    const f = faseDe(i, t); if (f && d >= o.fd) { o.f = f; o.fd = d; }
    if (o.s) { o.c = ''; o.f = ''; delete o.r; delete o.rc; }
    mapa.set(n, o);
    // Estatística por tipo de ação: totais.
    if (!sig) { const k = frase(i.nomeClasse) || 'Outros', x = cont[k] ||= { t: new Set(), a: new Set() }; x.t.add(n); if ((i.destinatarioadvogados || []).length) x.a.add(n); }
  }
}
const soma = (s, n) => { const d = new Date(s + 'T12:00'); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
/** Lê uma vara no período, em janelas de 30 dias. */
export async function lerVara(trib, id, desde, ate, mapa, cont, { passo, parar } = {}) {
  let lidas = 0, faltou = 0;
  for (let a = desde; a <= ate; a = soma(a, 30)) {
    const b = soma(a, 29) < ate ? soma(a, 29) : ate; let n = 0, c = 0, vazia = 0;
    for (let p = 1; p <= 200; p++) {
      if (parar && parar()) return { lidas, faltou, parou: true };
      const r = await chamaApi('comunicacao?' + new URLSearchParams({ siglaTribunal: trib, orgaoId: id, dataDisponibilizacaoInicio: a, dataDisponibilizacaoFim: b, itensPorPagina: 50, pagina: p })), it = r.items || [];
      c = r.count || 0; n += it.length; lidas += it.length; junta(mapa, it, cont); passo && passo(lidas);
      if (n >= c) break; if (!it.length) { if (++vazia > 2) break; p--; } await dorme(900);
    }
    faltou += Math.max(0, c - n); await dorme(500);
  }
  return { lidas, faltou };
}

/* ---------- prévia dos últimos andamentos ---------- */
const semAcento = { a: '[aáàâãä]', e: '[eéèêë]', i: '[iíìîï]', o: '[oóòôõö]', u: '[uúùûü]', c: '[cç]', n: '[nñ]' };
const padrao = n => sem(n).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[aeioucn]/g, x => semAcento[x]).replace(/\s+/g, '\\s+');
/** Troca nomes e dados pessoais por marcadores. É o melhor possível: nome citado só no meio do texto pode passar. */
export function oculta(t, i) {
  const troca = (l, m) => l.filter(n => sem(n).length > 3).sort((a, b) => b.length - a.length).forEach(n => { t = t.replace(new RegExp(padrao(n), 'gi'), m); });
  troca((i.destinatarioadvogados || []).map(a => (a.advogado || {}).nome || ''), '[advogado]');
  troca((i.destinatarios || []).map(d => String(d.nome || '').replace(/\s+\d{11,14}$/, '')), '[parte]');
  return t.replace(/\b(autora?|r[ée]u|r[ée]|requerente|requerid[oa]|exequente|executad[oa]|reclamante|reclamad[oa]|impetrante|impetrad[oa]|recorrente|recorrid[oa]|apelante|apelad[oa]|embargante|embargad[oa]|polo ativo|polo passivo)(\(?[as]?\)?\s*:\s*)(?!\[)[A-ZÀ-Ú][^:;\n]{3,80}?(?=\s+(?:[A-ZÀ-Ú][a-zà-ú]+\s*:|ADV|OAB|R[ÉE]U|REQ|EXEC|DESPACHO|DECIS|SENTEN|ATO |Vistos|-|–)|[;.\n]|$)/gi, '$1$2[parte]')
    .replace(/\bADV(?:OGAD[OA])?(?:\([AS]+\))?\s*:\s*(?!\[)[^:;]{3,70}?\(OAB[^)]*\)/gi, 'ADV: [advogado]').replace(/\(?OAB\s*(?:\/?\s*[A-Z]{2})?\s*(?:n[º°.]*\s*)?[\d.]+(?:-?[A-Z])?(?:\s*\/\s*[A-Z]{2})?\)?/g, '')
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-\d{2}\b|\b\d{2}\.?\d{3}\.?\d{3}\/\d{4}-?\d{2}\b/g, '[documento]').replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[e-mail]').replace(/(?:\+?55\s*)?\(?\d{2}\)?\s*9?\s?\d{4}[-\s.]\d{4}\b/g, '[telefone]').replace(/\s+/g, ' ').trim();
}
/** Os últimos andamentos publicados de um processo, para olhar antes de cadastrar. */
export async function previa(n, quantos = 2) {
  const r = await chamaApi('comunicacao?' + new URLSearchParams({ numeroProcesso: n, itensPorPagina: 50, pagina: 1 }));
  const l = (r.items || []).filter(i => !i.motivo_cancelamento).sort((a, b) => b.data_disponibilizacao.localeCompare(a.data_disponibilizacao) || b.id - a.id), sig = l.some(ehSigilo), vistos = new Set(), out = [];
  for (const i of l) {
    const t = limpa(i.texto), k = i.data_disponibilizacao + t; if (vistos.has(k)) continue; vistos.add(k);
    const x = oculta(t, i); out.push({ data: i.data_disponibilizacao, ato: sig ? resumoAto(i, '') : resumoAto(i, t), texto: sig ? '' : x.length > 900 ? x.slice(0, 900).trimEnd() + '...' : x }); if (out.length >= quantos) break;
  }
  return { sigilo: sig, total: r.count || 0, l: out };
}
