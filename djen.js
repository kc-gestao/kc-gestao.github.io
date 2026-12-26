// Leitura do Comunica PJe (DJEN/CNJ). API pública, sem chave; só responde a acessos do Brasil.
// Referência: https://github.com/rvsanches/skills-datajud-djen
const SUFIXOS = ['', '-O', '-A', '-N', '-B', '-S', '-E'];
export const dorme = ms => new Promise(r => setTimeout(r, ms));
export const dig = s => String(s || '').replace(/\D/g, '');

export function limpa(h) {
  const d = new DOMParser().parseFromString(String(h || '').replace(/<br\s*\/?>|<\/(p|div|td|li|tr|h\d)>/gi, ' '), 'text/html');
  d.querySelectorAll('style,script').forEach(x => x.remove());
  return d.body.textContent.replace(/\s+/g, ' ').trim().slice(0, 5000);
}
const iniciais = n => { const t = String(n || '').replace(/[.\-]/g, ' ').split(/\s+/).filter(x => x && !/^(da|de|do|das|dos|e)$/i.test(x)); return t.length > 0 && t.every(x => x.length === 1); };
export const ehSigilo = i => /sigilo|segredo de justi/i.test(String(i.texto || '').slice(0, 400))
  || (i.destinatarios || []).some(d => /sigilo|segredo/i.test(d.nome) || iniciais(d.nome))
  || /fam[ií]lia|^vara da inf[aâ]ncia/i.test(i.nomeOrgao || '')
  || /fam[ií]lia|aliment|div[oó]rcio|guarda|interdi|filia|crian[cç]a|poder familiar/i.test(i.nomeClasse || '');
const soMovimento = (i, t) => {
  const m = t.match(/movimento \(seq\. \d+\)[^()]{3,150}\(\d\d\/\d\d\/\d{4}\)/i);
  return m ? m[0][0].toUpperCase() + m[0].slice(1) + '.' : 'Publicação de ' + (i.tipoDocumento || i.tipoComunicacao || 'ato') + '. Consulte os autos.';
};
export const frase = s => { s = String(s || '').toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); };
export function municipio(o, trib) {
  o = o.replace(/do Trabalho (?=de )/i, '');
  if (trib === 'TJSP' && /foro regional|foro central|regional [ivx]+\b/i.test(o)) return 'São Paulo';
  const N = "([A-ZÀ-Ú][\\wÀ-ú']+(?: (?:(?:d[aeo]s?|D[aeo]s?) )?[A-ZÀ-Ú][\\wÀ-ú']+)*)";
  const m = o.match(new RegExp('[Cc]omarca de ' + N)) || o.match(new RegExp('^Foro de ' + N)) || o.match(new RegExp('^Vara de ' + N + ' - ')) || o.match(new RegExp('\\b(?:de|do) ' + N + '$'));
  const r = m ? m[1].trim() : (o.match(/ - ([A-ZÀ-Ú][a-zà-ú]+(?: [A-ZÀ-Ú][a-zà-ú]+)*)$/) || o.match(/^([A-ZÀ-Ú][a-zà-ú]+(?: (?:d[aeo]s? )?[A-ZÀ-Ú][a-zà-ú]+)*) - /) || [])[1] || '';
  return /vara|juizado|fam[ií]lia|fazenda|sucess|execu|fiscal|c[aâ]mara|turma|c[ií]vel|criminal|trabalho|assento/i.test(r) ? '' : r;
}
const area = s => /trabalh/i.test(s) ? 'Trabalhista' : /inss|previd|seguro social/i.test(s) ? 'Previdenciário' : /criminal|penal|pris[aã]o|habeas/i.test(s) && !/c[ií]vel e criminal/i.test(s) ? 'Criminal' : '';

const BASE = 'https://comunicaapi.pje.jus.br/api/v1/';
/** Chamada à API com novas tentativas. Em excesso de consultas ela devolve página HTML ou erro 5xx/429. */
export async function chamaApi(caminho) {
  for (let t = 0; ; t++) {
    let r, falha = 'o DJEN não respondeu';
    try {
      r = await fetch(BASE + caminho, { headers: { Accept: 'application/json' } });
      if (r.status === 403) falha = 'o DJEN recusou o acesso; ele só aceita internet do Brasil (desligue a VPN) e limita consultas em excesso';
      else if (r.ok) return JSON.parse(await r.text());
    } catch (e) { /* tenta de novo */ }
    if (t > 3) throw new Error(falha);
    await dorme([2000, 5000, 12000, 25000][t]);
  }
}
const pega = q => chamaApi('comunicacao?' + q);
/** Lê as publicações das OABs desde a data (ou todas). Nos sigilosos, só a movimentação sai daqui. */
export async function lerPublicacoes(oabs, desde, { sigilosos = [], liberados = [] } = {}) {
  const tudo = new Map(); let faltou = 0;
  for (const o of oabs) for (const s of SUFIXOS) {
    let n = 0, c = 0, vazia = 0;
    for (let p = 1; p <= 200; p++) {
      const q = new URLSearchParams({ numeroOab: o.numero + s, ufOab: o.uf, itensPorPagina: 50, pagina: p }); if (desde) q.set('dataDisponibilizacaoInicio', desde);
      const d = await pega(q), it = d.items || []; c = d.count || 0; n += it.length; it.forEach(i => i.id && i.numero_processo && tudo.set(i.id, i));
      if (n >= c) break; if (!it.length) { if (++vazia > 2) break; p--; } await dorme(500);
    }
    faltou += Math.max(0, c - n); await dorme(350);
  }
  return { itens: converte(tudo, sigilosos, liberados), faltou };
}
/** Todas as publicações de um processo, pelo número. */
export async function lerProcesso(numero, sigilosos, liberados) {
  const tudo = new Map(); let n = 0;
  for (let p = 1; p <= 40; p++) { const d = await pega(new URLSearchParams({ numeroProcesso: numero, itensPorPagina: 50, pagina: p })), it = d.items || []; n += it.length; it.forEach(i => i.id && tudo.set(i.id, i)); if (!it.length || n >= d.count) break; await dorme(500); }
  return converte(tudo, sigilosos, liberados);
}
function converte(tudo, sigilosos = [], liberados = []) {
  const sig = new Set(sigilosos), lib = new Set(liberados);
  tudo.forEach(i => { if (ehSigilo(i)) sig.add(dig(i.numero_processo)); }); lib.forEach(x => sig.delete(x));
  return [...tudo.values()].map(i => {
    const t = limpa(i.texto), b = { id: i.id, processo: i.numeroprocessocommascara || i.numero_processo, data: i.data_disponibilizacao, tribunal: i.siglaTribunal || '', tipo: i.tipoComunicacao || '', documento: i.tipoDocumento || '', cancelada: !!i.motivo_cancelamento };
    if (sig.has(dig(i.numero_processo))) return { ...b, sigilo: true, texto: soMovimento(i, t), hash: '', partes: [] };
    const orgao = i.nomeOrgao || '', partes = (i.destinatarios || []).map(d => ({ nome: String(d.nome || '').replace(/\s+\d{11,14}$/, ''), polo: d.polo }));
    return { ...b, texto: t, hash: i.hash || '', orgao, municipio: municipio(orgao, i.siglaTribunal), classe: frase(i.nomeClasse), area: area(orgao + ' ' + i.nomeClasse + ' ' + partes.map(p => p.nome).join(' ')), partes };
  });
}
