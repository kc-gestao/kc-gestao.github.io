// CRM do escritório. Só código aqui: os dados ficam no Firestore, protegidos por login e por regra de acesso.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { getFirestore, collection, doc, onSnapshot, getDoc, setDoc, updateDoc, deleteDoc, writeBatch } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { lerPublicacoes, lerProcesso } from './djen.js?v=14';
import { chaveRadar, listaTribunais, listaVaras, lerVara, previa, FASES } from './radar.js?v=14';
import { ligaZap, papelZap, atendeZap, transfereZap, rascTr, avisosZap, faltaAviso, saiZap, rodaZap, telaZap, novasZap, atual, abreZap, rascunho, enviaZap, apagaZap, midiaZap, desceZap, fone, anexaZap, tiraAnexo, trocaEmo, semCita, corrigeZap, poeEmo } from './zap.js?v=14';

// Identificadores públicos do projeto (não são senha; quem protege os dados é a regra do Firestore).
const app = initializeApp({
  apiKey: 'AIzaSyDdNd1zCZ3EGA8TATImNP6iELd1gcAtBYc',
  authDomain: 'crm-escritorio-4f6f6.firebaseapp.com',
  projectId: 'crm-escritorio-4f6f6',
  storageBucket: 'crm-escritorio-4f6f6.firebasestorage.app',
  messagingSenderId: '1067444119393',
  appId: '1:1067444119393:web:4599679b531ff667214720',
});
const auth = getAuth(app), db = getFirestore(app);
const OABS = [{ numero: '518890', uf: 'SP' }];

/* ---------- utilidades ---------- */
const $ = s => document.querySelector(s);
const E = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';');
const iso = (n = 0) => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const br = s => s ? String(s).split('-').reverse().join('/') : '';
const dias = s => Math.round((new Date(s + 'T12:00') - new Date(iso() + 'T12:00')) / 864e5);
const R = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dig = s => String(s || '').replace(/\D/g, '');
const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const ETAPAS = ['Novo', 'Em triagem', 'Aguardando advogada', 'Consulta agendada', 'Consulta realizada', 'Contrato fechado'], FIM = ['Perdido', 'Não qualificado'];
const AREAS = ['Previdenciário', 'Trabalhista', 'Família', 'Consumidor', 'Cível', 'Criminal', 'Outra'];
const ORIG = ['Anúncio Meta', 'Direct Instagram', 'WhatsApp direto', 'Indicação', 'Google Ads', 'Site', 'Outro'];
const SIT = ['Em andamento', 'Suspenso', 'Sentenciado', 'Em recurso', 'Arquivado'];
const VISTAS = { inicio: 'Início', leads: 'Leads', whatsapp: 'WhatsApp', processos: 'Processos', movimentacoes: 'Movimentações', radar: 'Radar', painel: 'Painel' };

/* ---------- estado ---------- */
const vazio = () => ({ leads: [], proc: [], mov: [], cfg: {}, pronto: new Set() });
let papel = ''; const DELA = ['leads', 'whatsapp', 'processos', 'movimentacoes', 'radar'], comum = () => papel === 'comum', pronta = () => S.pronto.size === 4 || (comum() && ['leads', 'proc', 'mov'].every(k => S.pronto.has(k)));
let S = vazio(), U = { f: {}, fl: '', fm: 'nao', lim: 60, sync: '' }, v = 'inicio', user = null, soltar = [], buscando = false;

const ref = (c, id) => doc(db, c, String(id));
const falha = e => { console.error(e); aviso(e && e.code === 'permission-denied' ? 'Sem permissão para gravar.' : 'Não consegui salvar. Confira a internet.'); };
const grava = (p, ok) => p.then(() => ok && aviso(ok)).catch(falha);

/* ---------- entrada ---------- */
$('#entrar').onclick = async () => {
  $('#lm').textContent = 'Abrindo a janela do Google...';
  const g = new GoogleAuthProvider(); g.setCustomParameters({ prompt: 'select_account' });
  try { await signInWithPopup(auth, g); } catch (e) {
    $('#lm').textContent = e.code === 'auth/popup-blocked' ? 'O navegador bloqueou a janela do Google. Libere os pop-ups deste site e tente de novo.'
      : e.code === 'auth/unauthorized-domain' ? 'Este endereço ainda não foi liberado no login.' : 'A entrada não foi concluída. Tente de novo.';
  }
};
onAuthStateChanged(auth, async u => {
  soltar.forEach(f => f()); soltar = []; S = vazio(); RD.salvas = []; RD.linhas = null; RD.id = ''; RD.parar = true; saiZap(); for (const x in FZ) delete FZ[x]; user = u; papel = ''; $('#car').hidden = true;
  if (!u) { $('#d').close(); return des(); }
  $('#car').hidden = false;
  // acesso comum: responde no WhatsApp e só lê Leads, Processos, Movimentações e Radar no banco (a regra do Firestore recusa o resto)
  const pp = await Promise.race([papelZap().catch(() => ''), new Promise(r => setTimeout(r, 6000, ''))]); if (user !== u) return;
  if (pp === 'comum') { papel = pp; if (!DELA.includes(v)) v = 'whatsapp'; }
  document.body.classList.toggle('comum', comum());
  const ouve = (col, campo) => onSnapshot(collection(db, col), q => {
    S[campo] = q.docs.map(d => ({ ...d.data(), id: d.id })); chegou(campo);
  }, negado);
  soltar = [ouve('leads', 'leads'), ouve('processos', 'proc'), ouve('movimentacoes', 'mov'),
    onSnapshot(collection(db, 'radar'), q => { RD.salvas = q.docs.map(d => ({ ...d.data(), id: d.id })); if (v === 'radar' && !RD.lendo) { des(); entraRadar(); } }, negado)];
  if (!comum()) soltar.push(onSnapshot(ref('config', 'geral'), d => { S.cfg = d.data() || {}; chegou('cfg'); }, negado));
});
function negado(e) {
  if (!user) return;
  if (e.code === 'permission-denied') { $('#lm').textContent = 'A conta ' + (user.email || '') + ' não tem acesso. Entre com a conta cadastrada.'; signOut(auth); }
  else { console.error(e); aviso('Perdi a conexão com o banco. Recarregue a página.'); }
}
function chegou(k) {
  const antes = pronta(); S.pronto.add(k);
  if (!pronta()) return;
  $('#car').hidden = true; des();
  if (!antes) { rodaZap(naZap); if (v === 'radar') entraRadar(); if (comum()) return; const u = S.cfg.ultimaBusca; if (!u || Date.now() - new Date(u) > 3 * 36e5) buscar(false); }
}

/* ---------- busca no Comunica PJe ---------- */
async function buscar(manual) {
  if (buscando || !user) return; buscando = true;
  const u = S.cfg.ultimaBusca, desde = u ? new Date(new Date(u) - 7 * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }) : null;
  const diz = t => { U.sync = t; const e = $('#sy'); if (e) e.textContent = t; };
  try {
    diz('Buscando publicações no Comunica PJe...');
    const conhecidos = new Map(S.proc.map(p => [p.id, p]));
    const { itens, faltou } = await lerPublicacoes(OABS, desde, {
      sigilosos: S.proc.filter(p => p.sigilo).map(p => p.id), liberados: S.proc.filter(p => p.naoSigilo).map(p => p.id) });
    for (const p of S.proc.filter(p => p.acompanhar)) itens.push(...await lerProcesso(p.id, p.sigilo ? [p.id] : [], p.naoSigilo ? [p.id] : []));
    const novas = await gravaItens(itens, conhecidos, diz);
    if (!faltou) await setDoc(ref('config', 'geral'), { ultimaBusca: new Date().toISOString() }, { merge: true });
    diz(faltou ? faltou + ' publicações não vieram. Busque de novo.' : novas ? novas + (novas === 1 ? ' publicação nova.' : ' publicações novas.') : 'Nenhuma publicação nova.');
    if (manual || novas) aviso(U.sync);
  } catch (e) { console.error(e); diz('Não consegui buscar: ' + (e.message || 'tente de novo em alguns minutos') + '.'); if (manual) aviso(U.sync); }
  finally { buscando = false; }
}
/** Grava publicações novas e cria os processos que faltam. Devolve quantas são novas. */
async function gravaItens(itens, conhecidos, diz = () => {}) {
  const ja = new Map(S.mov.map(m => [m.id, m])), ops = [], novosP = new Map(), vistos = new Set(); let novas = 0;
  for (const i of itens) {
    const id = String(i.id), pid = dig(i.processo), m = ja.get(id), p = conhecidos.get(pid); if (vistos.has(id)) continue; vistos.add(id);
    if (!m) { novas++; ops.push([ref('movimentacoes', id), { p: pid, data: i.data, tribunal: i.tribunal, tipo: i.tipo, documento: i.documento, texto: i.texto, hash: i.hash, cancelada: i.cancelada, lida: dias(i.data) < -15 }]); }
    else if (i.cancelada && !m.cancelada) ops.push([ref('movimentacoes', id), { cancelada: true, lida: false }]);
    if (p && i.sigilo && !p.sigilo) { fechar(p.id).forEach(o => ops.push(o)); p.sigilo = true; }
    if (!p || p.vazio) {
      const n = novosP.get(pid) || { i, A: new Set(), P: new Set() }; if (i.data > n.i.data) n.i = i;
      i.partes.forEach(x => n[x.polo] && n[x.polo].add(x.nome)); novosP.set(pid, n);
    }
  }
  for (const [pid, n] of novosP) {
    const i = n.i, dados = i.sigilo ? { sigilo: true } : { ativo: [...n.A].join('; '), passivo: [...n.P].join('; '), trib: i.tribunal, mun: i.municipio, vara: i.orgao, tipo: i.classe, area: i.area };
    const base = { numero: i.processo, cliente: '', ativo: '', passivo: '', trib: '', mun: '', vara: '', tipo: '', area: '', sit: 'Em andamento', prazo: '', obs: '', sigilo: false };
    if (conhecidos.has(pid)) { ops.push([ref('processos', pid), i.sigilo ? { ...dados, cliente: '', obs: '' } : Object.fromEntries(Object.entries(dados).filter(([, x]) => x))]); } else ops.push([ref('processos', pid), { ...base, ...dados }]);
  }
  for (let k = 0; k < ops.length; k += 400) { diz('Gravando ' + Math.min(k + 400, ops.length) + ' de ' + ops.length + '...'); const b = writeBatch(db); ops.slice(k, k + 400).forEach(([r, d]) => b.set(r, d, { merge: true })); await b.commit(); }
  return novas;
}
/** Cadastra um processo pelo número e traz tudo o que o DJEN tem dele. */
async function puxar(pid) {
  try { aviso('Buscando as publicações do processo...'); const it = await lerProcesso(pid); const n = await gravaItens(it, new Map([[pid, { id: pid, vazio: true }]])); aviso(n ? 'Processo cadastrado com ' + pl(n, 'publicação', 'publicações') + '.' : 'Processo cadastrado. O DJEN não tem publicações dele.'); }
  catch (e) { console.error(e); aviso('Cadastrei, mas não consegui buscar: ' + e.message + '.'); }
}

/* ---------- radar da comarca ---------- */
const RD = { salvas: [], id: '', linhas: null, est: [], f: { ord: 'u' }, lim: 60, trib: 'TJAM', com: 'Humaitá', tribs: ['TJAM', 'TJSP'], varas: null, sel: new Set(), per: 90, lendo: false, parar: false, msg: '' };
const mask = n => n.replace(/^(\d{7})(\d\d)(\d{4})(\d)(\d\d)(\d{4})$/, '$1-$2.$3.$4.$5.$6');
const rdiz = t => { RD.msg = t; const e = $('#rs'); if (e) e.textContent = t; };
function entraRadar() {
  if (v !== 'radar' || !user) return;
  if (RD.tribs.length < 3) listaTribunais().then(l => { if (l.length) { RD.tribs = l; const e = $('#rtrib'); if (e) e.innerHTML = op(l, RD.trib); } }).catch(() => {}); if (!RD.id && RD.salvas.length) abrirRadar(RD.salvas[0].id);
}
async function abrirRadar(id) {
  const m = RD.salvas.find(x => x.id === id); if (!m) return; RD.id = id; RD.linhas = null; RD.f = { ord: 'u' }; RD.lim = 60; des();
  try { const ps = await Promise.all(Array.from({ length: m.partes }, (_, k) => getDoc(ref('radardados', id + '_' + k)))); if (RD.id !== id) return; RD.linhas = ps.flatMap(p => JSON.parse((p.data() || { j: '[]' }).j)); }
  catch (e) { console.error(e); RD.linhas = []; rdiz('Não consegui abrir a comarca salva.'); }
  des();
}
async function salvarRadar(id, meta, mapa) {
  const l = [...mapa.values()], T = 2500, partes = Math.max(1, Math.ceil(l.length / T));
  for (let k = 0; k < partes; k++) await setDoc(ref('radardados', id + '_' + k), { j: JSON.stringify(l.slice(k * T, k * T + T)) });
  await setDoc(ref('radar', id), { ...meta, partes, total: l.length, atualizado: new Date().toISOString() });
}
async function lerRadar(atualizar) {
  if (RD.lendo) return; const hoje = iso(); let id, meta, mapa = new Map(), alvo;
  if (atualizar) {
    const m = RD.salvas.find(x => x.id === RD.id); if (!m || !RD.linhas) return; id = m.id; meta = { trib: m.trib, comarca: m.comarca, varas: m.varas.map(x => ({ ...x })), est: m.est || {}, valor: m.valor || 0 };
    RD.linhas.forEach(x => mapa.set(x.n, x)); alvo = meta.varas.map(x => [x, x.ate ? new Date(new Date(x.ate + 'T12:00') - 2 * 864e5).toLocaleDateString('en-CA') : x.desde]);
  } else {
    const vs = (RD.varas || []).filter(x => RD.sel.has(x.id)); if (!vs.length) return aviso('Escolha pelo menos uma vara.');
    id = chaveRadar(RD.trib, RD.com); const desde = iso(-RD.per); meta = { trib: RD.trib, comarca: RD.com.trim(), varas: vs.map(x => ({ ...x, desde, ate: '' })), est: {}, valor: 1 }; alvo = meta.varas.map(x => [x, desde]);
    if (RD.id === id && RD.linhas) RD.linhas.forEach(x => mapa.set(x.n, { ...x }));
  }
  RD.lendo = true; RD.parar = false; des(); let falta = 0, k = 0; const cont = {}, resto = {};
  try {
    for (const [vara, desde] of alvo) {
      k++; const r = await lerVara(meta.trib, vara.id, desde, hoje, mapa, vara.ate ? resto : cont, { parar: () => RD.parar || !user, passo: n => rdiz(`Vara ${k} de ${alvo.length}: ${n} publicações lidas, ${mapa.size} processos até agora. Deixe esta página aberta.`) });
      if (r.parou) break; falta += r.faltou; vara.ate = hoje;
    }
    if (!user) return;
    for (const [c, x] of Object.entries(cont)) { const e = meta.est[c] || { t: 0, a: 0 }; meta.est[c] = { t: e.t + x.t.size, a: e.a + x.a.size }; }
    await salvarRadar(id, meta, mapa); RD.id = id; RD.linhas = [...mapa.values()]; RD.varas = null; RD.f = { ord: 'u' };
    rdiz(RD.parar ? 'Leitura interrompida. O que já foi lido está salvo; use Atualizar para completar.' : falta ? falta + ' publicações não vieram. Use Atualizar mais tarde.' : 'Leitura concluída.');
  } catch (e) {
    console.error(e); if (mapa.size && user) { try { await salvarRadar(id, meta, mapa); RD.id = id; RD.linhas = [...mapa.values()]; } catch (x) { console.error(x); } } rdiz('A leitura parou: ' + (e.message || 'erro') + '. O que já foi lido está salvo; use Atualizar para completar.');
  } finally { RD.lendo = false; des(); }
}
function telaRadar() {
  const m = RD.salvas.find(x => x.id === RD.id), f = RD.f, pers = [[90, 'Últimos 3 meses'], [30, 'Últimos 30 dias'], [7, 'Últimos 7 dias'], [1, 'Ontem e hoje']];
  let h = top('Radar da Comarca', 'Uma linha por processo, sempre com o último andamento publicado no DJEN.', m && !RD.lendo ? '<div class="acts" style="margin:0"><button class="b" data-a="ratual">Atualizar</button><button class="b g" data-a="rreler">Reler tudo</button></div>' : '') + `<p id="rs" role="status">${E(RD.msg)}</p>`;
  if (RD.lendo) return h + '<div class="acts"><button class="b g" data-a="rparar">Parar e salvar o que já leu</button></div>';
  if (RD.salvas.length) h += `<div class="acts" style="margin:0 0 18px">${RD.salvas.map(x => `<button class="b${x.id === RD.id ? '' : ' g'}" data-a="rabre:${E(x.id)}">${E(x.comarca)} (${E(x.trib)})</button>`).join('')}</div>`;
  h += `<details class="rb"${RD.varas || !RD.salvas.length ? ' open' : ''}><summary>Ler outra comarca</summary><div class="fil"><label>Comarca<input id="rcom" value="${E(RD.com)}"></label><label>Tribunal<select id="rtrib">${op(RD.tribs, RD.trib)}</select></label><label>Período<select id="rper">${pers.map(([n, t]) => `<option value="${n}"${n === RD.per ? ' selected' : ''}>${t}</option>`).join('')}</select></label></div><button class="b g" data-a="rvaras">Listar varas</button>
  ${RD.varas ? RD.varas.length ? `<fieldset class="vs"><legend>${pl(RD.varas.length, 'vara encontrada', 'varas encontradas')}</legend>${RD.varas.map(x => `<label><input type="checkbox" data-v="${E(x.id)}"${RD.sel.has(x.id) ? ' checked' : ''}><span>${E(x.nome)}</span></label>`).join('')}</fieldset><div class="acts"><button class="b" data-a="rler">Ler processos</button><button class="b g" data-a="rtodas">${RD.sel.size === RD.varas.length ? 'Desmarcar todas' : 'Marcar todas'}</button></div><p><small>Três meses de uma comarca pequena levam cerca de 10 minutos. Em capital, escolha poucas varas.</small></p>` : vz('Nenhuma vara com esse nome neste tribunal.') : ''}</details>`;
  if (!m) return h; if (!RD.linhas) return h + vz('Abrindo a comarca...');
  const nv = new Map(m.varas.map(x => [String(x.id), x.nome])), curto = s => String(s || '').replace(new RegExp('\\s*da comarca de ' + m.comarca.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '');
  const un = k => [...new Set(RD.linhas.map(x => x[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b)), qd = dig(f.q);
  const r = RD.linhas.filter(x => (!qd || x.n.includes(qd)) && (!f.v || String(x.v) === f.v) && (!f.c || x.c === f.c) && (!f.f || (x.f || 'Em andamento') === f.f && !x.s) && (!f.g || (!x.s && String(x.g || 0) === f.g)) && (!f.vm || (x.r || 0) >= +f.vm) && (!f.vx || (x.r && x.r <= +f.vx)) && (!f.a || x.a.startsWith(f.a)) && (!f.de || (f.ord === 'd' ? x.d : x.u) >= f.de) && (!f.at || ((f.ord === 'd' ? x.d : x.u) || '9') <= f.at) && (f.ord !== 'd' || x.d)).sort((a, b) => (b[f.ord] || '').localeCompare(a[f.ord] || '') || a.n.localeCompare(b.n));
  const at = [...new Set(RD.linhas.map(x => x.a.split(/[:.]/)[0]))].filter(Boolean).sort(), sel = (k, t, o) => `<label>${t}<select id="rf${k}" data-r="${k}">${o}</select></label>`, tem = new Set(S.proc.map(p => p.id));
  h += `<div class="fil rf"><label>Número<input id="rfq" type="search" data-r="q" value="${E(f.q)}" inputmode="numeric"></label>${sel('v', 'Vara', '<option value="">Todas</option>' + m.varas.map(x => `<option value="${E(x.id)}"${f.v === String(x.id) ? ' selected' : ''}>${E(curto(x.nome))}</option>`).join(''))}${sel('c', 'Tipo de ação', op(un('c'), f.c, 'Todos'))}${sel('f', 'Fase (estimada)', op(FASES, f.f, 'Todas'))}${sel('g', 'Advogado', [['', 'Todos'], ['1', 'Sem advogado citado'], ['2', 'Com advogado citado'], ['0', 'Sem informação']].map(([k, t]) => `<option value="${k}"${(f.g || '') === k ? ' selected' : ''}>${t}</option>`).join(''))}${sel('a', 'Último ato', op(at, f.a, 'Todos'))}
  ${sel('ord', 'Considerar a data de', `<option value="u"${f.ord === 'u' ? ' selected' : ''}>Último andamento</option><option value="d"${f.ord === 'd' ? ' selected' : ''}>Distribuição</option>`)}<label>De<input id="rfde" type="date" data-r="de" value="${E(f.de)}"></label><label>Até<input id="rfat" type="date" data-r="at" value="${E(f.at)}"></label><label>Valor citado, de (R$)<input id="rfvm" type="number" min="0" step="100" data-r="vm" value="${E(f.vm)}"></label><label>Valor citado, até (R$)<input id="rfvx" type="number" min="0" step="100" data-r="vx" value="${E(f.vx)}"></label></div>
  <p class="acts" style="margin:0 0 12px"><b>${pl(r.length, 'processo', 'processos')}</b> de ${RD.linhas.length}. "Sem advogado citado" vale para as publicações lidas; confira nos autos. ${m.valor ? `${pl(RD.linhas.filter(x => x.r).length, 'processo tem', 'processos têm')} valor em R$ citado nas publicações; os demais somem ao filtrar por valor.` : 'Para usar o filtro de valor, clique em Reler tudo.'} Atualizado em ${E(new Date(m.atualizado).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }))}.</p>
  ${r.length ? `<table><thead><tr><th>Processo</th><th>Vara</th><th>Tipo de ação</th><th>Fase</th><th>Último andamento</th><th></th></tr></thead><tbody>${r.slice(0, RD.lim).map(x => `<tr><td><strong class="nn">${mask(x.n)}</strong>${x.d ? `<br><small>Distribuído em ${br(x.d)}</small>` : ''}</td><td>${x.s ? '' : `<small>${E(curto(nv.get(String(x.v)) || ''))}</small>`}</td><td>${x.s ? 'Sigiloso' : E(x.c) + `<br><small>${['', 'Sem advogado citado', 'Com advogado'][x.g || 0]}</small>`}</td><td>${x.s ? '' : E(x.f || 'Em andamento')}</td><td><small>${br(x.u)}</small><br>${E(x.s ? x.a.split(':')[0] : x.a)}${x.r ? `<br><small>${x.rc ? 'Valor da causa' : 'Maior valor citado'}: ${R(x.r)}</small>` : ''}</td><td><button class="b g" data-a="${tem.has(x.n) ? 'p' : 'rcad'}:${x.n}">${tem.has(x.n) ? 'Ver processo' : 'Cadastrar processo'}</button>${tem.has(x.n) ? '' : `<button class="b g pv" data-a="rver:${x.n}">Ver andamentos</button>`}</td></tr>`).join('')}</tbody></table>${r.length > RD.lim ? '<div class="acts"><button class="b g" data-a="rmais">Mostrar mais</button></div>' : ''}` : vz('Nenhum processo com esses filtros.')}`;
  const es = Object.entries(m.est || {}).filter(([, e]) => e.t >= 5).map(([c, e]) => [c, e.t, Math.round((e.t - e.a) / e.t * 100)]).sort((a, b) => b[1] - a[1]).slice(0, 12), mx = Math.max(1, ...es.map(e => e[1]));
  if (es.length) h += `<section style="margin-top:38px"><h2>O que mais corre em ${E(m.comarca)}</h2><p style="margin:8px 0 14px"><small>Total de processos por tipo de ação e, ao lado, em quantos por cento nenhuma publicação lida trazia advogado. É uma estimativa para orientar conteúdo e anúncios.</small></p>${es.map(([c, t, s]) => `<div class="br r3"><span>${E(c)}</span><span><i style="width:${t / mx * 100}%"></i></span><b>${t}</b><small>${s}% sem advogado</small></div>`).join('')}</section>`;
  return h;
}
async function fichaPrevia(n) {
  const x = (RD.linhas || []).find(x => x.n === n); if (!x) return;
  const topo = cab(x.s ? 'Processo sigiloso' : x.c || 'Processo', mask(n)), pe = `<div class="acts" style="margin-top:22px"><button class="b" data-a="rcad:${n}">Cadastrar processo</button></div>`;
  abre(topo + `<div id="pv" data-n="${n}" role="status">${vz('Buscando os últimos andamentos...')}</div>` + pe);
  let h; try {
    const p = await previa(n);
    h = p.l.length ? p.l.map(m => `<div class="h"><small>${br(m.data)}</small><br><strong>${E(m.ato)}</strong>${m.texto ? `<p style="margin-top:6px">${E(m.texto)}</p>` : ''}</div>`).join('') + `<p style="margin-top:14px"><small>${p.sigilo ? 'Processo sigiloso: só o andamento aparece.' : `Mostrando ${p.l.length} de ${pl(p.total, 'publicação', 'publicações')}. As partes e os advogados ficam ocultos até o cadastro; outros nomes citados no texto podem aparecer.`}</small></p>` : vz('O DJEN não trouxe publicações deste processo.');
  } catch (e) { h = vz('Não consegui buscar: ' + E(e.message) + '.'); }
  const e = $('#pv'); if (e && e.dataset.n === n) e.innerHTML = h;
}
function fichaCad(n) {
  const x = (RD.linhas || []).find(x => x.n === n); if (!x) return;
  abre(cab('Cadastrar processo', mask(n)) + `<p style="margin-bottom:16px">Ao cadastrar, o sistema traz as partes, o teor e todas as publicações, e passa a acompanhar o processo.</p><form data-s="c:${n}"><div class="gr"><label class="f">Cliente do escritório neste processo<input name="cliente" required></label><label class="f">Como o cliente chegou<select name="vinculo" required><option value="">Escolha</option><option>Já é cliente do escritório</option><option>Procurou o escritório</option><option>Indicação de cliente ou colega</option></select></label></div><div class="acts"><button class="b">Cadastrar e trazer tudo</button></div></form>`);
}
/** Gravações que deixam um processo só com a movimentação. */
function fechar(pid) {
  return [[ref('processos', pid), { sigilo: true, naoSigilo: false, cliente: '', ativo: '', passivo: '', trib: '', mun: '', vara: '', tipo: '', area: '', obs: '' }],
    ...S.mov.filter(m => m.p === pid).map(m => [ref('movimentacoes', m.id), { texto: 'Publicação de ' + (m.documento || m.tipo || 'ato') + '. Consulte os autos.', hash: '' }])];
}

/* ---------- telas ---------- */
const op = (a, x, t) => (t !== undefined ? `<option value="">${E(t)}</option>` : '') + (x && !a.includes(x) ? [x, ...a] : a).map(o => `<option${o === x ? ' selected' : ''}>${E(o)}</option>`).join('');
const top = (t, s, b = '') => `<div class="top"><div><h1>${E(t)}</h1><p>${E(s)}</p></div>${b}</div>`;
const vz = t => `<p class="vz">${t}</p>`, pl = (n, a, b) => n + ' ' + (n === 1 ? a : b);
const naoLidas = () => S.mov.filter(m => !m.lida).sort((a, b) => b.data.localeCompare(a.data));
const prazos = () => S.proc.filter(p => p.prazo).sort((a, b) => a.prazo.localeCompare(b.prazo));
const quando = n => n < 0 ? 'Vencido' : n === 0 ? 'Hoje' : n === 1 ? 'Amanhã' : 'Em ' + n + ' dias';
const nomeP = p => p.sigilo ? 'Processo sigiloso' : (p.cliente || p.ativo || p.passivo || 'Cliente a preencher');
const num = pid => (S.proc.find(p => p.id === pid) || {}).numero || pid;
const tx = m => (m.cancelada ? 'PUBLICAÇÃO CANCELADA. ' : '') + m.texto;
const corta = (t, n) => t.length > n ? t.slice(0, n).trimEnd() + '...' : t;
const item = (a, d, t, s, g, w) => `<button class="it" data-a="${E(a)}"><time>${+d.slice(8)}<small>${MES[+d.slice(5, 7) - 1]}</small></time><span><strong>${E(t)}</strong><small>${E(s)}</small></span>${g ? `<span class="tag${w ? ' w' : ''}">${E(g)}</span>` : ''}</button>`;
const T = {
  inicio() {
    const n = naoLidas(), pr = prazos(), lv = S.leads.filter(l => l.etapa === 'Novo').sort((a, b) => b.data.localeCompare(a.data)), u = pr.filter(p => dias(p.prazo) <= 5).length;
    const ac = S.leads.filter(l => l.prox && !FIM.includes(l.etapa)), nome = (user.displayName || '').split(' ')[0];
    return top('Bom trabalho' + (nome ? ', ' + nome : ''), `${pl(u, 'prazo', 'prazos')} até ${br(iso(5)).slice(0, 5)}, ${pl(n.length, 'publicação não lida', 'publicações não lidas')} e ${pl(lv.length, 'lead esperando', 'leads esperando')} resposta.`) +
      `<p id="sy" role="status">${E(U.sync)}</p><div class="dia"><div><section><h2>Próximos prazos</h2>${pr.slice(0, 12).map(p => item('p:' + p.id, p.prazo, nomeP(p), p.numero, quando(dias(p.prazo)), dias(p.prazo) <= 5)).join('') || vz('Nenhum prazo cadastrado. Abra um processo e preencha o próximo prazo.')}</section>
    <section><h2>Publicações não lidas</h2>${n.slice(0, 8).map(m => item('p:' + m.p, m.data, corta(tx(m), 150), num(m.p), m.tipo)).join('') || vz('Tudo lido.')}${n.length > 8 ? '<p class="acts"><a href="#movimentacoes">Ver todas</a></p>' : ''}</section></div>
    <div><section><h2>Leads novos</h2>${lv.slice(0, 8).map(l => item('l:' + l.id, l.data, l.nome, l.resumo, l.area)).join('') || vz('Nenhum lead esperando.')}</section>
    <section><h2>Próximas ações</h2>${ac.slice(0, 10).map(l => item('l:' + l.id, l.data, l.prox, l.nome + ', lead desde ' + br(l.data).slice(0, 5), l.etapa)).join('') || vz('Nada pendente.')}</section></div></div>`;
  },
  leads() {
    const q = U.fl.toLowerCase(), ls = S.leads.filter(l => !q || [l.nome, l.area, l.resumo, l.origem, l.fone].join(' ').toLowerCase().includes(q)).sort((a, b) => b.data.localeCompare(a.data)), fim = ls.filter(l => FIM.includes(l.etapa));
    return top('Leads', 'Arraste o cartão entre as colunas ou abra para mudar a etapa.', '<button class="b" data-a="novo">Novo lead</button>') +
      `<div class="fil"><input id="fl" type="search" placeholder="Buscar por nome, área ou origem" aria-label="Buscar leads" value="${E(U.fl)}"></div>
    <div class="fun">${ETAPAS.map(e => { const c = ls.filter(l => l.etapa === e); return `<div class="col" data-e="${e}"><h3>${e}<span>${c.length}</span></h3>${c.map(l => `<button class="ld" draggable="true" data-l="${E(l.id)}" data-a="l:${E(l.id)}"><strong>${E(l.nome)}</strong><p>${E(l.resumo)}</p><span class="tag">${E(l.area)}</span> <small>${E(l.origem)}</small></button>`).join('')}</div>`; }).join('')}</div>
    ${fim.length ? `<h2 style="margin:26px 0 8px">Encerrados</h2>${fim.map(l => item('l:' + l.id, l.data, l.nome, l.resumo, l.etapa)).join('')}` : ''}`;
  },
  whatsapp() { return top('WhatsApp', 'Conversas do número do escritório.', faltaAviso() ? '<button class="b g" data-a="zaviso">Ativar avisos neste aparelho</button>' : '') + telaZap(); },
  processos() {
    const f = U.f, u = k => [...new Set(S.proc.map(p => p[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b)), q = (f.q || '').toLowerCase(), qd = dig(q), ult = new Map();
    S.mov.forEach(m => { const x = ult.get(m.p); if (!x || m.data > x.data) ult.set(m.p, m); });
    const r = S.proc.filter(p => (!q || [p.numero, p.cliente, p.ativo, p.passivo, p.vara, p.tipo].join(' ').toLowerCase().includes(q) || (qd.length > 4 && p.id.includes(qd))) && ['mun', 'trib', 'area', 'sit'].every(k => !f[k] || p[k] === f[k]))
      .sort((a, b) => ((ult.get(b.id) || {}).data || '').localeCompare((ult.get(a.id) || {}).data || ''));
    return top('Processos', `${r.length} de ${pl(S.proc.length, 'processo', 'processos')}. Sigilosos mostram só a movimentação.`, '<button class="b" data-a="novop">Novo processo</button>') +
      `<div class="fil"><input id="fq" type="search" data-f="q" placeholder="Número, parte, vara ou tipo de ação" aria-label="Buscar processos" value="${E(f.q)}">${[['mun', 'Município'], ['trib', 'Tribunal'], ['area', 'Área'], ['sit', 'Situação']].map(([k, t]) => `<select id="f${k}" data-f="${k}" aria-label="${t}">${op(u(k), f[k], t)}</select>`).join('')}</div>
    ${r.length ? `<table><thead><tr><th>Processo</th><th>Partes</th><th>Onde corre</th><th>Tipo de ação</th><th>Última movimentação</th></tr></thead><tbody>${r.map(p => { const m = ult.get(p.id);
        return `<tr><td><button class="n" data-a="p:${E(p.id)}">${E(p.numero)}</button>${p.prazo ? `<br><span class="tag${dias(p.prazo) <= 5 ? ' w' : ''}">Prazo ${br(p.prazo).slice(0, 5)}</span>` : ''}</td><td>${p.sigilo ? 'Sigiloso' : (p.cliente ? `<strong>${E(p.cliente)}</strong><br>` : '') + `<small>${E([p.ativo, p.passivo].filter(Boolean).join(' x '))}</small>`}</td><td>${p.sigilo ? '' : E([p.mun, p.trib].filter(Boolean).join(', ')) + `<br><small>${E(p.vara)}</small>`}</td><td>${p.sigilo ? '' : E(p.tipo) + `<br><small>${E(p.sit)}</small>`}</td><td>${m ? `<small>${br(m.data)}</small><span class="tx">${E(corta(tx(m), 220))}</span>` : ''}</td></tr>`; }).join('')}</tbody></table>`
      : vz(S.proc.length ? 'Nenhum processo com esses filtros.' : buscando ? 'Trazendo os processos do Comunica PJe...' : 'Nenhum processo ainda. Use Buscar novas em Movimentações.')}`;
  },
  radar: () => telaRadar(),
  movimentacoes() {
    const r = U.fm === 'todas' ? [...S.mov].sort((a, b) => b.data.localeCompare(a.data)) : naoLidas(), ub = S.cfg.ultimaBusca;
    return top('Movimentações', ub ? 'Última busca no Comunica PJe: ' + new Date(ub).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) + '.' : 'Publicações do Comunica PJe.', '<button class="b" data-a="buscar">Buscar novas</button>') +
      `<p id="sy" role="status">${E(U.sync)}</p><div class="fil"><select id="fm" aria-label="Mostrar"><option value="nao"${U.fm === 'nao' ? ' selected' : ''}>Não lidas</option><option value="todas"${U.fm === 'todas' ? ' selected' : ''}>Todas</option></select></div>
    ${r.slice(0, U.lim).map(m => `<article class="mv${m.lida ? '' : ' nl'}"><time>${br(m.data)}</time><div><button class="n" data-a="p:${E(m.p)}">${E(num(m.p))}</button><p>${E(corta(tx(m), 600))}</p><small>${E([m.tipo, m.tribunal].filter(Boolean).join(', '))}</small></div><button class="b g" data-a="lida:${E(m.id)}">${m.lida ? 'Marcar não lida' : 'Marcar lida'}</button></article>`).join('') || vz('Tudo lido por aqui.')}
    ${r.length > U.lim ? '<div class="acts"><button class="b g" data-a="mais">Mostrar mais</button></div>' : ''}<p class="vz"><small>Ferramenta de apoio: a contagem de prazo e a consulta oficial no tribunal continuam com a advogada responsável.</small></p>`;
  },
  painel() {
    const n = S.leads.length, pagos = S.leads.filter(l => l.origem === 'Anúncio Meta').length, ct = S.leads.filter(l => l.etapa === 'Contrato fechado').length, vb = +S.cfg.verba || 0;
    const ba = (ks, k) => { const c = ks.map(x => [x, S.leads.filter(l => l[k] === x).length]).filter(x => x[1]).sort((a, b) => k === 'etapa' ? 0 : b[1] - a[1]), mx = Math.max(1, ...c.map(x => x[1])); return c.map(([x, q]) => `<div class="br"><span>${x}</span><span><i style="width:${q / mx * 100}%"></i></span><b>${q}</b></div>`).join('') || vz('Aparece quando houver leads.'); };
    return top('Painel', 'Calculado com os leads cadastrados.', `<label>Investido em anúncios (R$)<input id="verba" type="number" min="0" step="10" value="${vb || ''}"></label>`) +
      `<div class="num"><div><b>${n}</b><span>${n === 1 ? 'lead recebido' : 'leads recebidos'}</span></div><div><b>${pagos && vb ? R(vb / pagos) : 'sem dado'}</b><span>por lead de anúncio</span></div><div><b>${ct}</b><span>${ct === 1 ? 'contrato fechado' : 'contratos fechados'}</span></div><div><b>${n ? Math.round(ct / n * 100) : 0}%</b><span>dos leads viram contrato</span></div></div>
    <div class="duo"><section><h2>De onde vêm</h2><br>${ba(ORIG, 'origem')}</section><section><h2>Em que etapa estão</h2><br>${ba([...ETAPAS, ...FIM], 'etapa')}</section><section><h2>Áreas procuradas</h2><br>${ba(AREAS, 'area')}</section>
    <section><h2>Cópia dos dados</h2><br><p>O plano grátis não faz cópia automática. Baixe uma por semana e guarde em lugar seguro: o arquivo tem dados de clientes.</p><div class="acts"><button class="b" data-a="copia">Baixar cópia</button><button class="b g" data-a="sair">Sair do sistema</button></div></section></div>`;
  },
};
function nav() {
  const b = { leads: S.leads.filter(l => l.etapa === 'Novo').length, movimentacoes: naoLidas().length, whatsapp: novasZap() };
  $('#nav').innerHTML = `<div class="l">Kélita Cavalcante Advocacia</div>` + Object.entries(VISTAS).filter(([k]) => !comum() || DELA.includes(k)).map(([k, t]) => `<a href="#${k}"${k === v ? ' aria-current="page"' : ''}>${k === 'movimentacoes' && innerWidth <= 860 ? 'Moviment.' : t}${b[k] ? `<b>${b[k]}</b>` : ''}</a>`).join('') + `<div class="q">${E(user.displayName || user.email)}<br><button data-a="sair">Sair</button></div>`;
  const nv = $('#nav'), at = nv.querySelector('[aria-current]'); if (at) nv.scrollLeft = at.offsetLeft - 120;
}
const naZap = () => v === 'whatsapp', so = f => String(f || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '').replace(/^(\d\d)9(\d{8})$/, '$1$2');
ligaZap({ token: () => { if (!user) throw new Error('entre de novo'); return user.getIdToken(); }, temLead: f => S.leads.some(l => so(l.fone) && so(l.fone) === so(f)), mudou: () => user && pronta() && nav(), ficha: fichaZ, comum, eu: () => user?.email || '' });
const leadDe = f => S.leads.find(l => so(l.fone) && so(l.fone) === so(f)), FZ = {};
function fichaZ(c) {
  const l = leadDe(c.fone), p = { nome: c.nome || '', cidade: '', area: 'Outra', etapa: 'Novo', resumo: '', prox: '', lgpd: 'Pendente', origem: c.anuncio ? 'Anúncio Meta' : 'WhatsApp direto', nota: '', ...(l || {}), ...(FZ[c.fone] || {}) }, h = ((l || {}).hist || []).slice(-4).reverse();
  if (comum() && !l) return '<h2>Informações do lead</h2><p><small>Ainda não foi cadastrado como lead.</small></p>';
  return `<h2>Informações do lead</h2><p><small>${l ? 'Entrou em ' + br(l.data) + (comum() ? '.' : '. O que você salvar aqui aparece na aba Leads.') : 'Ainda não é lead. Preencha e salve para cadastrar.'}</small></p><form data-s="zl:${E(c.fone)}">
  <label>Nome<input name="nome" required value="${E(p.nome)}"></label><label>Cidade<input name="cidade" value="${E(p.cidade)}"></label><label>Área<select name="area">${op(AREAS, p.area)}</select></label><label>Etapa<select name="etapa">${op([...ETAPAS, ...FIM], p.etapa)}</select></label><label>Origem<select name="origem">${op(ORIG, p.origem)}</select></label>
  <label>Resumo do caso<textarea name="resumo">${E(p.resumo)}</textarea></label><label>Próxima ação<input name="prox" value="${E(p.prox)}"></label><label>Consentimento LGPD<select name="lgpd">${op(['Sim', 'Não', 'Pendente'], p.lgpd)}</select></label><label>Nova anotação<textarea name="nota" placeholder="O que foi conversado">${E(p.nota)}</textarea></label>
  <button class="b" type="submit">${l ? 'Salvar' : 'Cadastrar lead'}</button></form>${h.length ? `<h3>Histórico</h3>${h.map(x => `<div class="h"><small>${br(x.d)}</small><br>${E(x.t)}</div>`).join('')}` : ''}`;
}
const foco = () => { des(); const t = $('#zt'); if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); } };
const anexa = a => anexaZap(a).then(foco).catch(e => aviso(e.message));
document.addEventListener('keydown', ev => { if (ev.target.id === 'zt' && ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); if (!ev.repeat) ev.target.form.requestSubmit(); } });
document.addEventListener('paste', ev => { const a = ev.target.id === 'zt' && ev.clipboardData.files[0]; if (a) { ev.preventDefault(); anexa(a); } });
document.addEventListener('change', ev => { if (ev.target.id === 'zat') { const c = atual(); if (c) atendeZap(c.fone, ev.target.value, naZap).then(() => { des(); aviso('Atendente salvo'); }).catch(e => { des(); aviso(e.message); }); return; } if (ev.target.id === 'zarq' && ev.target.files[0]) anexa(ev.target.files[0]); });
function des() {
  const on = !!user && pronta(); $('#login').hidden = !!user; $('#app').hidden = !on; if (!on) return;
  const a = document.activeElement, id = a && a.id, ps = id && (a.type === 'search' || id === 'zt') ? a.selectionStart : null, fx = $('.fun')?.scrollLeft || 0;
  const zr = $('#zm')?.scrollTop, zf = $('.wf')?.scrollTop; nav(); $('#v').innerHTML = T[v](); if (zr != null && $('#zm')) $('#zm').scrollTop = zr; if (zf && $('.wf')) $('.wf').scrollTop = zf; if ($('.fun')) $('.fun').scrollLeft = fx;
  if (id && $('#' + CSS.escape(id))) { const e = $('#' + CSS.escape(id)); e.focus(); if (ps != null) e.setSelectionRange(ps, ps); }
}
function rota() { const h = location.hash.slice(1); v = comum() ? (DELA.includes(h) ? h : 'whatsapp') : VISTAS[h] ? h : 'inicio'; U.lim = 60; des(); scrollTo(0, 0); entraRadar(); if (naZap()) rodaZap(naZap); }
let tm; function aviso(t) { const a = $('#av'); a.textContent = t; a.hidden = false; clearTimeout(tm); tm = setTimeout(() => a.hidden = true, 3200); }

/* ---------- fichas ---------- */
const D = $('#d'), abre = h => { D.innerHTML = h; if (comum()) D.querySelectorAll('input,select,textarea').forEach(e => { e.disabled = true; }); if (!D.open) D.showModal(); D.scrollTop = 0; };
const cab = (t, s) => `<div class="fh"><div><h2>${E(t)}</h2><small>${E(s)}</small></div><button type="button" class="b g" data-a="fecha">Fechar</button></div>`;
function fichaL(id) {
  const n = !id, l = n ? { nome: '', fone: '', cidade: '', area: 'Previdenciário', origem: 'WhatsApp direto', etapa: 'Novo', resumo: '', prox: '', lgpd: 'Pendente', hist: [] } : S.leads.find(x => x.id === id); if (!l) return;
  abre(cab(n ? 'Novo lead' : l.nome, n ? 'Preencha o que já souber.' : 'Entrou em ' + br(l.data)) + `<form data-s="l:${E(id || '')}"><div class="gr">
  <label class="f">Nome<input name="nome" required value="${E(l.nome)}"></label><label>WhatsApp<input name="fone" type="tel" value="${E(l.fone)}"></label><label>Cidade<input name="cidade" value="${E(l.cidade)}"></label>
  <label>Área<select name="area">${op(AREAS, l.area)}</select></label><label>Origem<select name="origem">${op(ORIG, l.origem)}</select></label><label>Etapa<select name="etapa">${op([...ETAPAS, ...FIM], l.etapa)}</select></label><label>Consentimento LGPD<select name="lgpd">${op(['Sim', 'Não', 'Pendente'], l.lgpd)}</select></label>
  <label class="f">Resumo do caso<textarea name="resumo">${E(l.resumo)}</textarea></label><label class="f">Próxima ação<input name="prox" value="${E(l.prox)}"></label>${n ? '' : '<label class="f">Anotar no histórico<textarea name="nota" placeholder="O que foi conversado"></textarea></label>'}</div><div class="acts"><button class="b">Salvar</button>${n ? '' : `<button type="button" class="b x" data-a="apagal:${E(id)}">Excluir lead</button>`}</div></form>
  ${(l.hist || []).length ? `<h3>Histórico</h3>${[...l.hist].reverse().map(h => `<div class="h"><small>${br(h.d)}</small><br>${E(h.t)}</div>`).join('')}` : ''}`);
}
function fichaP(id) {
  const n = !id, p = n ? { numero: '', sit: 'Em andamento' } : S.proc.find(x => x.id === id); if (!p) return;
  const ms = S.mov.filter(m => m.p === id).sort((a, b) => b.data.localeCompare(a.data)), c = (k, t, f) => `<label${f ? ' class="f"' : ''}>${t}<input name="${k}" value="${E(p[k])}"></label>`;
  abre(cab(n ? 'Novo processo' : nomeP(p), n ? 'Para processos que ainda não apareceram no Comunica PJe.' : p.numero) + `<form data-s="p:${E(id || '')}"><div class="gr">
  ${n ? '<label class="f">Número do processo<input name="numero" required inputmode="numeric" placeholder="0000000-00.0000.0.00.0000"></label>' : ''}<label>Próximo prazo<input name="prazo" type="date" value="${E(p.prazo)}"></label><label>Sigiloso<select name="sigilo">${op(['Não', 'Sim'], p.sigilo ? 'Sim' : 'Não')}</select></label>
  ${p.sigilo ? '' : `${c('cliente', 'Cliente', 1)}<label>Situação<select name="sit">${op(SIT, p.sit)}</select></label><label>Área<select name="area">${op(AREAS, p.area, 'Escolha')}</select></label>${c('ativo', 'Polo ativo', 1)}${c('passivo', 'Polo passivo', 1)}${c('mun', 'Município')}${c('trib', 'Tribunal')}${c('vara', 'Vara ou órgão', 1)}${c('tipo', 'Tipo de ação', 1)}<label class="f">Observações<textarea name="obs">${E(p.obs)}</textarea></label>`}</div><div class="acts"><button class="b">Salvar</button></div></form>
  ${n ? '' : `<h3>Movimentações</h3>${ms.map(m => `<div class="h"><small>${br(m.data)}, ${E(m.tipo)}${m.lida ? '' : ' (não lida)'}</small><br>${E(tx(m))}${m.hash ? `<br><a href="https://comunicaapi.pje.jus.br/api/v1/comunicacao/${encodeURIComponent(m.hash)}/certidao" target="_blank" rel="noopener noreferrer">Abrir certidão</a>` : ''}</div>`).join('') || vz('Nenhuma movimentação ainda.')}`}`);
}
function mover(id, e) { if (comum()) return; const l = S.leads.find(x => x.id === id); if (!l || l.etapa === e) return; grava(updateDoc(ref('leads', id), { etapa: e, hist: [...(l.hist || []), { d: iso(), t: 'Etapa mudou para ' + e + '.' }] }), l.nome + ': ' + e); }
function copia() {
  const { leads, proc, mov, cfg } = S, a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ geradoEm: new Date().toISOString(), leads, processos: proc, movimentacoes: mov, config: cfg }, null, 1)], { type: 'application/json' }));
  a.download = 'copia-crm-' + iso() + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/* ---------- eventos ---------- */
document.addEventListener('click', ev => {
  if (ev.target === D) return D.close(); const b = ev.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a, i = a.indexOf(':'), k = i < 0 ? a : a.slice(0, i), x = a.slice(i + 1); if (comum() && !/^(z(?!lead|apaga)\w*|p|l|fecha|sair|rabre|rver|rmais|mais)$/.test(k)) return;
  if (k === 'l') fichaL(x); if (k === 'p') fichaP(x); if (k === 'novo') fichaL(); if (k === 'novop') fichaP(); if (k === 'fecha') D.close(); if (k === 'sair') signOut(auth); if (k === 'copia') copia();
  if (k === 'buscar') buscar(true); if (k === 'mais') { U.lim += 60; des(); }
  if (k === 'rabre') abrirRadar(x); if (k === 'ratual') lerRadar(true); if (k === 'rreler') { const m = RD.salvas.find(s => s.id === RD.id); if (m && RD.linhas) { RD.trib = m.trib; RD.com = m.comarca; RD.varas = m.varas.map(({ id, nome }) => ({ id, nome })); RD.sel = new Set(RD.varas.map(z => z.id)); lerRadar(false); } } if (k === 'rler') lerRadar(false); if (k === 'rmais') { RD.lim += 60; des(); } if (k === 'rcad') fichaCad(x); if (k === 'rver') fichaPrevia(x);
  if (k === 'rparar') { RD.parar = true; rdiz('Parando e salvando...'); }
  if (k === 'rtodas') { RD.sel = new Set(RD.sel.size === RD.varas.length ? [] : RD.varas.map(v => v.id)); des(); }
  if (k === 'rvaras') { b.disabled = true; rdiz('Buscando as varas...'); listaVaras(RD.trib, RD.com).then(l => { RD.varas = l; RD.sel = new Set(l.map(v => v.id)); rdiz(''); des(); }).catch(e => { rdiz('Não consegui listar: ' + e.message + '.'); des(); }); }
  if (k === 'zaviso') avisosZap(true).then(() => { des(); aviso('Avisos ativados neste aparelho'); }).catch(e => aviso(e.message));
  if (k === 'zir') { if (!naZap()) { v = 'whatsapp'; history.replaceState(null, '', '#whatsapp'); des(); } D.close(); abreZap(x, naZap).then(() => { des(); desceZap(); }); }
  if (k === 'zabre') { des(); abreZap(x, naZap).then(() => { des(); desceZap(); }); }
  if (k === 'zmidia' || k === 'zbaixa') { b.disabled = true; midiaZap(x, k === 'zbaixa').catch(e => aviso(e.message)).finally(() => { b.disabled = false; }); }
  if (k === 'zanexa') $('#zarq').click(); if (k === 'zpoe') poeEmo(x);
  if (k === 'zemo') { trocaEmo(); foco(); } if (k === 'zsemarq') { tiraAnexo(); foco(); } if (k === 'zsemcita') { semCita(); foco(); } if (k === 'zcorrige') { corrigeZap(x); foco(); }
  if (k === 'zapaga') { if (b.dataset.ok) apagaZap(x, naZap).then(() => { des(); aviso('Conversa apagada'); }).catch(e => aviso(e.message)); else { b.dataset.ok = 1; b.textContent = 'Confirmar: apagar de vez'; } }
  if (k === 'lida') { const m = S.mov.find(m => m.id === x); if (m) grava(updateDoc(ref('movimentacoes', x), { lida: !m.lida })); }
  if (k === 'apagal') { if (b.dataset.ok) { D.close(); grava(deleteDoc(ref('leads', x)), 'Lead excluído'); } else { b.dataset.ok = 1; b.textContent = 'Confirmar: excluir de vez'; } }
});
document.addEventListener('submit', async ev => {
  ev.preventDefault(); const f = ev.target, s = f.dataset.s, i = s.indexOf(':'), k = s.slice(0, i); if (comum() && k !== 'z' && k !== 'zt') return; let id = s.slice(i + 1);
  const o = Object.fromEntries([...new FormData(f)].map(([a, b]) => [a, String(b).trim()]));
  if (k === 'zt') { const bt = f.querySelector('[type=submit]'); bt.disabled = true; return transfereZap(id, o.para, o.obs, naZap).then(() => { des(); desceZap(); aviso('Conversa transferida'); }).catch(e => { bt.disabled = false; aviso(e.message); }); }
  if (k === 'zl') {
    const l = leadDe(id), nota = o.nota, hist = l ? [...(l.hist || [])] : [{ d: iso(), t: 'Criado pela conversa do WhatsApp.' }]; delete o.nota;
    if (l && l.etapa !== o.etapa) hist.push({ d: iso(), t: 'Etapa mudou para ' + o.etapa + '.' }); if (nota) hist.push({ d: iso(), t: nota }); if (!l) Object.assign(o, { fone: fone(id), data: iso() });
    return setDoc(ref('leads', l ? l.id : novoId()), { ...o, hist }, { merge: true }).then(() => { delete FZ[id]; des(); aviso(l ? 'Salvo' : 'Lead cadastrado'); }).catch(falha);
  }
  if (k === 'z') { const bt = f.querySelector('[type=submit]'); if (bt.disabled) return; bt.disabled = true; bt.textContent = 'Enviando'; return enviaZap(id, o.texto, naZap).then(() => { if (naZap()) { foco(); desceZap(); } }).catch(e => { if (naZap()) foco(); aviso(e.message); }); }
  if (k === 'l') {
    const nota = o.nota; delete o.nota; const l = S.leads.find(x => x.id === id), hist = l ? [...(l.hist || [])] : [{ d: iso(), t: 'Cadastrado à mão.' }];
    if (l && l.etapa !== o.etapa) hist.push({ d: iso(), t: 'Etapa mudou para ' + o.etapa + '.' }); if (nota) hist.push({ d: iso(), t: nota });
    if (!l) o.data = iso(); D.close(); return grava(setDoc(ref('leads', id || novoId()), { ...o, hist }, { merge: true }), 'Salvo');
  }
  if (k === 'c') { D.close(); return setDoc(ref('processos', id), { numero: mask(id), cliente: o.cliente, obs: 'Origem: ' + o.vinculo + '.', ativo: '', passivo: '', trib: '', mun: '', vara: '', tipo: '', area: '', sit: 'Em andamento', prazo: '', sigilo: false, acompanhar: true }).then(() => puxar(id)).catch(falha); }
  const novo = !id;
  if (!id) {
    id = dig(o.numero); if (id.length !== 20) return aviso('O número precisa ter 20 dígitos.'); if (S.proc.some(p => p.id === id)) { D.close(); fichaP(id); return aviso('Esse processo já está cadastrado.'); }
    o.numero = mask(id); o.acompanhar = true;
  }
  const p = S.proc.find(p => p.id === id), sig = o.sigilo === 'Sim'; delete o.sigilo; D.close();
  if (sig) { const b = writeBatch(db); if (!p || !p.sigilo) fechar(id).forEach(([r, d]) => b.set(r, d, { merge: true })); b.set(ref('processos', id), { sigilo: true, prazo: o.prazo || '', ...(o.numero ? { numero: o.numero } : {}) }, { merge: true }); return grava(b.commit(), 'Salvo'); }
  if (novo) return setDoc(ref('processos', id), { ...o, sigilo: false }, { merge: true }).then(() => puxar(id)).catch(falha);
  grava(setDoc(ref('processos', id), { ...o, sigilo: false, ...(p && p.sigilo ? { naoSigilo: true, sit: 'Em andamento' } : {}) }, { merge: true }), 'Salvo');
});
document.addEventListener('change', ev => { const t = ev.target; if (t.dataset.v) { const id = +t.dataset.v; t.checked ? RD.sel.add(id) : RD.sel.delete(id); } else if (t.id === 'rtrib') { RD.trib = t.value; RD.varas = null; } else if (t.id === 'rper') RD.per = +t.value; else if (t.dataset.r && t.type !== 'search') { RD.f[t.dataset.r] = t.value; RD.lim = 60; des(); } });
document.addEventListener('input', ev => { const t = ev.target; if (t.id === 'zt') return rascunho(t.value); const zl = t.form?.dataset.s; if (zl?.startsWith('zt:')) return rascTr(zl.slice(3), t.name, t.value); if (zl?.startsWith('zl:')) { (FZ[zl.slice(3)] ??= {})[t.name] = t.value; return; } if (t.id === 'rcom') { RD.com = t.value; return; } if (t.id === 'rfq') { RD.f.q = t.value; RD.lim = 60; return des(); } if (t.id === 'fl') { U.fl = t.value; des(); } else if (t.dataset.f) { U.f[t.dataset.f] = t.value; des(); } else if (t.id === 'fm') { U.fm = t.value; U.lim = 60; des(); } });
document.addEventListener('change', ev => { if (ev.target.id === 'verba') grava(setDoc(ref('config', 'geral'), { verba: Math.max(0, +ev.target.value || 0) }, { merge: true }), 'Investimento salvo'); });
let ar; document.addEventListener('dragstart', e => { const l = e.target.closest?.('[data-l]'); if (l) { ar = l.dataset.l; e.dataTransfer.setData('text/plain', ar); } });
document.addEventListener('dragover', e => { const c = e.target.closest?.('.col'); document.querySelectorAll('.col.on').forEach(x => x !== c && x.classList.remove('on')); if (c && ar) { e.preventDefault(); c.classList.add('on'); } });
document.addEventListener('drop', e => { const c = e.target.closest?.('.col'); if (c && ar) { e.preventDefault(); mover(ar, c.dataset.e); } ar = null; });
document.addEventListener('dragend', () => { ar = null; document.querySelectorAll('.col.on').forEach(x => x.classList.remove('on')); });
addEventListener('hashchange', rota); addEventListener('resize', () => user && pronta() && nav());
v = VISTAS[location.hash.slice(1)] ? location.hash.slice(1) : 'inicio';
