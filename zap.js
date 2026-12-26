// Aba WhatsApp: fala com o servidor do escritório, que só responde a quem fez login.
export const SERVIDOR = 'https://kc-atendimento.marcusalves2703.workers.dev';
const E = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';'), $ = s => document.querySelector(s);
const hora = t => { const d = new Date(t), h = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); return d.toDateString() === new Date().toDateString() ? h : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ' ' + h; };
export const fone = f => { const m = String(f).match(/^55(\d\d)(\d{4,5})(\d{4})$/); return m ? `(${m[1]}) ${m[2]}-${m[3]}` : '+' + f; };
const ST = { accepted: 'Enviando', sent: 'Enviada', delivered: 'Entregue', read: 'Lida', failed: 'Não entregue' };
const Z = { conv: null, sel: '', msg: [], rasc: {}, arq: {}, cita: null, emo: false, erro: '', envia: false, us: [], chave: '', tro: {} };
const EMO = [...new Intl.Segmenter().segment('😀😃😄😁😊🙂😉😍🥰😘😅😂🤣🤗🤔😐😕😔😢😭😳😮😴🤒😷🙄😡👍👎👌👏🙌🙏🤝💪👋✌️🤞☝️👇👉👈✍️❤️💙💚💛🖤💐🌹🎉🎂⭐✨🔥✅❌⚠️❗❓📌📎📄📑📝📅⏰📞📱💻📧📍🏠🏢⚖️💰💳🧾🔒🚗✈️☕')].map(x => x.segment);
const ACEITA = '.jpg,.jpeg,.png,.webp,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.mp3,.ogg,.m4a,.aac,.amr,.mp4,.3gp';
let pegaToken = null, temLead = () => false, mudou = () => {}, ficha = () => '', comum = () => false, eu = () => '', tm;
export function ligaZap(o) { pegaToken = o.token; temLead = o.temLead; mudou = o.mudou; ficha = o.ficha; comum = o.comum; eu = o.eu; }
export const papelZap = () => chama('eu').then(r => { Z.us = r.usuarios || []; Z.chave = r.chave || ''; avisosZap(false).catch(() => {}); return r.papel; });
const nomeU = e => (Z.us.find(u => u.email === String(e).toLowerCase()) || {}).nome || String(e).split('@')[0];
const tr = c => { try { return JSON.parse(c.tr || 'null'); } catch { return null; } }, minha = c => { const t = tr(c); return t && !t.vista && t.para === eu().toLowerCase() ? t : null; };
export async function atendeZap(f, atende, aberta) { await chama('atende', { fone: f, atende }); await rodaZap(aberta); }
export async function transfereZap(f, para, obs, aberta) { await chama('transferir', { fone: f, para, obs }); delete Z.tro[f]; await rodaZap(aberta); }
export const rascTr = (f, k, v) => { (Z.tro[f] ??= {})[k] = v; };
const podeAviso = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
/** Liga os avisos neste aparelho. pede = true só no clique do botão. */
export async function avisosZap(pede) {
  if (!podeAviso() || !Z.chave) throw new Error('Este navegador não aceita avisos.');
  if ((pede ? await Notification.requestPermission() : Notification.permission) !== 'granted') { if (pede) throw new Error('Os avisos estão bloqueados. Libere nas permissões do site, no cadeado ao lado do endereço.'); return; }
  await navigator.serviceWorker.register('/sw.js'); const r = await navigator.serviceWorker.ready, op = { userVisibleOnly: true, applicationServerKey: Z.chave };
  let s = await r.pushManager.getSubscription(); if (!s) s = await r.pushManager.subscribe(op); await chama('push', { endpoint: s.endpoint });
}
export const faltaAviso = () => SERVIDOR && podeAviso() && Notification.permission !== 'granted';
/** Faixa no alto, em qualquer aba, enquanto houver transferência não vista. */
function faixa() {
  let e = $('#zn'); if (!e) { e = document.createElement('div'); e.id = 'zn'; e.setAttribute('role', 'alert'); document.body.append(e); }
  const h = (Z.conv || []).filter(minha).map(c => { const t = tr(c); return `<div><span><b>${E(nomeU(t.de))} transferiu para você: ${E(c.nome || fone(c.fone))}</b>${t.obs ? `<br>${E(t.obs)}` : ''}</span><button class="b" data-a="zir:${E(c.fone)}">Abrir</button></div>`; }).join(''); if (e.dataset.h !== h) { e.dataset.h = h; e.innerHTML = h; }
}
export function saiZap() { clearTimeout(tm); Object.assign(Z, { conv: null, sel: '', msg: [], rasc: {}, arq: {}, cita: null, emo: false, erro: '', tro: {} }); faixa(); }
export const novasZap = () => (Z.conv || []).reduce((n, c) => n + (c.novas || (minha(c) ? 1 : 0)), 0), atual = () => (Z.conv || []).find(c => c.fone === Z.sel);
async function chama(rota, corpo) {
  const r = await fetch(SERVIDOR + '/api/' + rota, { method: corpo ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + await pegaToken(), ...(corpo && !(corpo instanceof FormData) ? { 'content-type': 'application/json' } : {}) }, body: !corpo ? undefined : corpo instanceof FormData ? corpo : JSON.stringify(corpo) });
  if (rota.startsWith('midia') && r.ok) return r.blob(); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.erro || 'O servidor não respondeu.'); return j;
}
/** Lê as conversas a cada 8 s com a aba WhatsApp aberta e a cada 20 s nas outras. */
export async function rodaZap(aberta) {
  clearTimeout(tm); if (!SERVIDOR) return;
  if (!document.hidden) try {
    const antes = JSON.stringify([Z.conv, Z.erro]), sel = Z.sel; Z.conv = await chama('conversas'); Z.erro = '';
    const c = atual(); if (aberta() && c) { const l = await chama('mensagens?fone=' + encodeURIComponent(sel)); if (Z.sel === sel) { const novo = JSON.stringify(l) !== JSON.stringify(Z.msg); Z.msg = l; if (c.novas) { c.novas = 0; chama('lida', { fone: sel }).catch(() => {}); } if (minha(c)) { c.tr = JSON.stringify({ ...tr(c), vista: true }); chama('vista', { fone: sel }).catch(() => {}); } if (novo) pintaMsg(); } }
    faixa();
    if (JSON.stringify([Z.conv, Z.erro]) !== antes) { if ($('#zl')) { $('#zl').innerHTML = lista(); $('#ze').textContent = ''; } mudou(); }
  } catch (e) { if (pegaToken) { Z.erro = 'Sem ligação com o WhatsApp: ' + e.message; if ($('#ze')) $('#ze').textContent = Z.erro; } }
  clearTimeout(tm); tm = setTimeout(() => rodaZap(aberta), aberta() ? 8000 : 20000);
}
const lista = () => !Z.conv ? '<p class="vz" style="padding:16px">Carregando...</p>' : Z.conv.map(c => `<button data-a="zabre:${E(c.fone)}"${c.fone === Z.sel ? ' aria-current="true"' : ''}><strong><span>${E(c.nome || fone(c.fone))}</span><small>${hora(c.ts)}</small></strong><p>${E(c.texto)}</p>${c.novas ? `<span class="tag w">${c.novas} ${c.novas > 1 ? 'novas' : 'nova'}</span> ` : ''}${minha(c) ? '<span class="tag w">Transferida para você</span>' : c.atende ? `<span class="tag">${E(nomeU(c.atende))}</span>` : ''}</button>`).join('') || '<p class="vz" style="padding:16px">Nenhuma conversa ainda. Quando alguém escrever para o número do escritório, aparece aqui.</p>';
const balao = m => m.dir === 'i' ? `<div class="nt"><b>${E(nomeU(m.quem))} ${m.nome === m.quem ? 'assumiu a conversa' : 'transferiu para ' + E(nomeU(m.nome))}</b>${m.texto ? '\n' + E(m.texto) : ''}<small>${hora(m.ts)}, nota interna: o cliente não vê</small></div>` : `<div${m.dir === 's' ? ' class="s"' : ''}>${m.midia ? `<span class="zx"><strong>${E(m.nome || 'Arquivo')}</strong><button class="b g" data-a="zmidia:${E(m.id)}">Abrir</button><button class="b g" data-a="zbaixa:${E(m.id)}">Baixar</button></span>` : ''}${E(m.texto)}<small>${hora(m.ts)}${m.dir === 's' ? ', ' + (ST[m.st] || 'Enviada').toLowerCase() + (m.quem && m.quem !== eu() ? ', por ' + E(nomeU(m.quem)) : '') : ''}${m.dir === 's' && m.tipo === 'text' && Date.now() - (atual()?.entrada || 0) < 864e5 ? ` <button class="zl" data-a="zcorrige:${E(m.id)}">Corrigir</button>` : ''}</small></div>`;
function pintaMsg() { const e = $('#zm'); if (!e) return; const fim = e.scrollHeight - e.scrollTop - e.clientHeight < 80; e.innerHTML = Z.msg.map(balao).join(''); if (fim) e.scrollTop = e.scrollHeight; }
function conversa() {
  const c = atual(); if (!c) return '<div class="wc"><div class="wh"><div>Escolha uma conversa.</div></div></div>';
  let an = ''; try { an = JSON.parse(c.anuncio || '{}').titulo || ''; } catch {}
  const livre = Date.now() - c.entrada < 864e5;
  return `<div class="wc"><div class="wh"><div><strong>${E(c.nome || fone(c.fone))}</strong><br><small>${E(fone(c.fone))}${an ? ', veio do anúncio ' + E(an) : ''}${c.atende ? ', atendente: ' + E(nomeU(c.atende)) : ', sem atendente'}</small></div><div>${temLead(c.fone) ? '<span class="tag">Já é lead</span>' : ''}${comum() ? '' : `<button class="b g" data-a="zapaga:${E(c.fone)}">Apagar conversa</button>`}</div></div>
  <div class="wm" id="zm" tabindex="0" aria-label="Mensagens">${Z.msg.map(balao).join('')}</div>
  <div class="wr">${livre ? `${Z.cita ? `<div class="za"><span>Corrigindo: <b>${E(Z.cita.texto.slice(0, 90))}</b><br><small>O WhatsApp não deixa editar o que já foi enviado. A correção vai como nova mensagem, respondendo a essa.</small></span><button class="b g" data-a="zsemcita">Cancelar</button></div>` : ''}${Z.arq[c.fone] ? `<div class="za"><span>Anexo: <b>${E(Z.arq[c.fone].name)}</b></span><button class="b g" data-a="zsemarq">Tirar</button></div>` : ''}${Z.emo ? `<div class="zem" role="group" aria-label="Emojis">${EMO.map(x => `<button type="button" data-a="zpoe:${x}">${x}</button>`).join('')}</div>` : ''}
  <form data-s="z:${E(c.fone)}"><div class="zf"><button type="button" class="b g" data-a="zemo" aria-expanded="${Z.emo}" aria-label="Emojis">😊</button><button type="button" class="b g" data-a="zanexa">Anexar</button><input type="file" id="zarq" accept="${ACEITA}" hidden></div><textarea id="zt" name="texto" maxlength="4096" rows="1" aria-label="Resposta" placeholder="Escreva a resposta">${E(Z.rasc[c.fone] || '')}</textarea><button class="b" type="submit"${Z.envia ? ' disabled' : ''}>${Z.envia ? 'Enviando' : 'Enviar'}</button></form><small>Enter envia. Shift + Enter pula linha.</small>` : '<small>Passaram 24 horas da última mensagem da pessoa. O WhatsApp só libera resposta quando ela escrever de novo.</small>'}</div></div><aside class="wf" aria-label="Informações do lead"><label class="wat">Atendente<select id="zat"${comum() ? ' disabled' : ''}><option value="">Ninguém escolhido</option>${Z.us.map(u => `<option value="${E(u.email)}"${u.email === c.atende ? ' selected' : ''}>${E(u.nome)}</option>`).join('')}</select></label><form class="ztr" data-s="zt:${E(c.fone)}"><h2>Transferir conversa</h2><label>Para<select name="para" required><option value="">Escolha</option>${Z.us.filter(u => u.email !== c.atende).map(u => `<option value="${E(u.email)}"${(Z.tro[c.fone] || {}).para === u.email ? ' selected' : ''}>${E(u.nome)}${u.email === eu().toLowerCase() ? ' (eu)' : ''}</option>`).join('')}</select></label><label>Observação<textarea name="obs" maxlength="1000" placeholder="O que a pessoa precisa saber">${E((Z.tro[c.fone] || {}).obs)}</textarea></label><button class="b" type="submit">Transferir</button></form><fieldset${comum() ? ' disabled' : ''}>${ficha(c)}</fieldset></aside>`;
}
export const telaZap = () => SERVIDOR ? `<p id="ze" role="status" style="margin-bottom:10px">${E(Z.erro)}</p><div class="wa${Z.sel ? ' tem' : ''}"><div class="wl" id="zl">${lista()}</div>${conversa()}</div>`
  : '<div class="con"><span><b>Número (11) 93621-5477 registrado na Meta.</b> Falta ligar o servidor que recebe as mensagens.</span></div><p>Enquanto isso, cadastre quem chamar como lead.</p><div class="acts"><button class="b" data-a="novo">Novo lead</button></div>';
export const desceZap = () => { const e = $('#zm'); if (e) e.scrollTop = e.scrollHeight; };
export async function abreZap(f, aberta) { Z.sel = f; Z.msg = []; Z.cita = null; Z.emo = false; await rodaZap(aberta); }
export const rascunho = t => { if (Z.sel) Z.rasc[Z.sel] = t; };
export async function enviaZap(f, texto, aberta) {
  if (Z.envia) return; texto = texto.trim(); const arq = Z.arq[f]; if (!texto && !arq) return; Z.envia = true;
  try {
    const som = arq && arq.type.startsWith('audio/'), cita = Z.cita?.id || '';
    if (arq) { const d = new FormData(); d.set('fone', f); d.set('texto', som ? '' : texto); d.set('cita', cita); d.set('arquivo', arq, arq.name); await chama('enviar', d); delete Z.arq[f]; } // áudio não leva legenda: o texto vai em seguida
    if (texto && (!arq || som)) await chama('enviar', { fone: f, texto, cita });
    Z.rasc[f] = ''; Z.cita = null; Z.emo = false;
  } finally { Z.envia = false; }
  await rodaZap(aberta);
}
const TIPOS = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', pdf: 'application/pdf', doc: 'application/msword', xls: 'application/vnd.ms-excel', ppt: 'application/vnd.ms-powerpoint', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', txt: 'text/plain', mp3: 'audio/mpeg', ogg: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac', amr: 'audio/amr', mp4: 'video/mp4', '3gp': 'video/3gpp' };
/** Guarda o anexo escolhido. Foto grande ou em formato que o WhatsApp não aceita vira JPEG menor. */
export async function anexaZap(a) {
  const f = Z.sel; if (!f || !a) return; const ext = a.name.split('.').pop().toLowerCase(); let tipo = TIPOS[ext];
  if (a.type.startsWith('image/') && (!/^image\/(jpeg|png)$/.test(tipo || a.type) || a.size > 5e6)) {
    let b; try { b = await createImageBitmap(a); } catch { throw new Error('Não consegui abrir essa foto. Use JPG ou PNG.'); }
    const e = Math.min(1, 2400 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = b.width * e; c.height = b.height * e; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height);
    const j = await new Promise(r => c.toBlob(r, 'image/jpeg', .86)); Z.arq[f] = new File([j], a.name.replace(/\.[^.]*$/, '') + '.jpg', { type: 'image/jpeg' }); return;
  }
  tipo = tipo || (a.type === 'image/png' || a.type === 'image/jpeg' ? a.type : ''); if (!tipo) throw new Error('O WhatsApp não aceita esse tipo de arquivo.');
  const lim = /^(audio|video)/.test(tipo) ? 16 : 25; if (a.size > lim * 1048576) throw new Error(`Arquivo grande demais. O limite é ${lim} MB.`);
  Z.arq[f] = new File([a], a.name, { type: tipo });
}
export const tiraAnexo = () => { delete Z.arq[Z.sel]; }, trocaEmo = () => { Z.emo = !Z.emo; }, semCita = () => { Z.cita = null; if (Z.sel) Z.rasc[Z.sel] = ''; };
export function corrigeZap(id) { const m = Z.msg.find(x => x.id === id); if (m) { Z.cita = { id, texto: m.texto }; Z.rasc[Z.sel] = m.texto; } }
export function poeEmo(x) { const t = $('#zt'); if (!t) return; t.setRangeText(x, t.selectionStart, t.selectionEnd, 'end'); rascunho(t.value); t.focus(); }
export async function apagaZap(f, aberta) { await chama('apagar', { fone: f }); if (Z.sel === f) { Z.sel = ''; Z.msg = []; } await rodaZap(aberta); }
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/aac': 'aac', 'audio/amr': 'amr', 'video/mp4': 'mp4', 'video/3gpp': '3gp', 'application/pdf': 'pdf' };
export async function midiaZap(id, baixa) {
  const b = await chama('midia?id=' + encodeURIComponent(id)), u = URL.createObjectURL(b), a = document.createElement('a'), t = b.type.split(';')[0], m = Z.msg.find(x => x.id === id) || {}, ver = !baixa && /^(image\/(jpeg|png|webp)|audio\/|video\/|application\/pdf)/.test(t);
  let n = m.nome || 'arquivo'; if (!/\.\w{2,5}$/.test(n)) n = n.toLowerCase() + '-whatsapp-' + new Date(m.ts || Date.now()).toISOString().slice(0, 10) + (EXT[t] ? '.' + EXT[t] : '');
  a.href = u; if (ver) { a.target = '_blank'; a.rel = 'noopener'; } else a.download = n; a.click(); setTimeout(() => URL.revokeObjectURL(u), 6e4);
}
