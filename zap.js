// Aba WhatsApp: fala com o servidor do escritório, que só responde a quem fez login.
export const SERVIDOR = ''; // endereço do servidor, preenchido quando ele for publicado
const E = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';'), $ = s => document.querySelector(s);
const hora = t => { const d = new Date(t), h = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); return d.toDateString() === new Date().toDateString() ? h : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ' ' + h; };
export const fone = f => { const m = String(f).match(/^55(\d\d)(\d{4,5})(\d{4})$/); return m ? `(${m[1]}) ${m[2]}-${m[3]}` : '+' + f; };
const ST = { accepted: 'Enviando', sent: 'Enviada', delivered: 'Entregue', read: 'Lida', failed: 'Não entregue' };
const Z = { conv: null, sel: '', msg: [], rasc: {}, erro: '', envia: false };
let pegaToken = null, temLead = () => false, mudou = () => {}, tm;
export function ligaZap(o) { pegaToken = o.token; temLead = o.temLead; mudou = o.mudou; }
export function saiZap() { clearTimeout(tm); Object.assign(Z, { conv: null, sel: '', msg: [], rasc: {}, erro: '' }); }
export const novasZap = () => (Z.conv || []).reduce((n, c) => n + c.novas, 0), atual = () => (Z.conv || []).find(c => c.fone === Z.sel);
async function chama(rota, corpo) {
  const r = await fetch(SERVIDOR + '/api/' + rota, { method: corpo ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + await pegaToken(), ...(corpo ? { 'content-type': 'application/json' } : {}) }, body: corpo ? JSON.stringify(corpo) : undefined });
  if (rota.startsWith('midia') && r.ok) return r.blob(); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.erro || 'O servidor não respondeu.'); return j;
}
/** Lê as conversas a cada 8 s com a aba WhatsApp aberta e a cada 60 s nas outras. */
export async function rodaZap(aberta) {
  clearTimeout(tm); if (!SERVIDOR) return;
  if (!document.hidden) try {
    const antes = JSON.stringify([Z.conv, Z.erro]), sel = Z.sel; Z.conv = await chama('conversas'); Z.erro = '';
    const c = atual(); if (aberta() && c) { const l = await chama('mensagens?fone=' + encodeURIComponent(sel)); if (Z.sel === sel) { const novo = JSON.stringify(l) !== JSON.stringify(Z.msg); Z.msg = l; if (c.novas) { c.novas = 0; chama('lida', { fone: sel }).catch(() => {}); } if (novo) pintaMsg(); } }
    if (JSON.stringify([Z.conv, Z.erro]) !== antes) { if ($('#zl')) { $('#zl').innerHTML = lista(); $('#ze').textContent = ''; } mudou(); }
  } catch (e) { if (pegaToken) { Z.erro = 'Sem ligação com o WhatsApp: ' + e.message; if ($('#ze')) $('#ze').textContent = Z.erro; } }
  clearTimeout(tm); tm = setTimeout(() => rodaZap(aberta), aberta() ? 8000 : 60000);
}
const lista = () => !Z.conv ? '<p class="vz" style="padding:16px">Carregando...</p>' : Z.conv.map(c => `<button data-a="zabre:${E(c.fone)}"${c.fone === Z.sel ? ' aria-current="true"' : ''}><strong><span>${E(c.nome || fone(c.fone))}</span><small>${hora(c.ts)}</small></strong><p>${E(c.texto)}</p>${c.novas ? `<span class="tag w">${c.novas} ${c.novas > 1 ? 'novas' : 'nova'}</span>` : ''}</button>`).join('') || '<p class="vz" style="padding:16px">Nenhuma conversa ainda. Quando alguém escrever para o número do escritório, aparece aqui.</p>';
const balao = m => `<div${m.dir === 's' ? ' class="s"' : ''}>${m.midia ? `<button class="b g" data-a="zmidia:${E(m.id)}">Abrir ${E((m.nome || 'arquivo').toLowerCase())}</button>${m.texto ? '\n' : ''}` : ''}${E(m.texto)}<small>${hora(m.ts)}${m.dir === 's' ? ', ' + (ST[m.st] || 'Enviada').toLowerCase() : ''}</small></div>`;
function pintaMsg() { const e = $('#zm'); if (!e) return; const fim = e.scrollHeight - e.scrollTop - e.clientHeight < 80; e.innerHTML = Z.msg.map(balao).join(''); if (fim) e.scrollTop = e.scrollHeight; }
function conversa() {
  const c = atual(); if (!c) return '<div class="wc"><div class="wh"><div>Escolha uma conversa.</div></div></div>';
  let an = ''; try { an = JSON.parse(c.anuncio || '{}').titulo || ''; } catch {}
  const livre = Date.now() - c.entrada < 864e5;
  return `<div class="wc"><div class="wh"><div><strong>${E(c.nome || fone(c.fone))}</strong><br><small>${E(fone(c.fone))}${an ? ', veio do anúncio ' + E(an) : ''}</small></div><div>${temLead(c.fone) ? '<span class="tag">Já é lead</span>' : `<button class="b g" data-a="zlead:${E(c.fone)}">Virar lead</button>`}<button class="b g" data-a="zapaga:${E(c.fone)}">Apagar conversa</button></div></div>
  <div class="wm" id="zm" tabindex="0" aria-label="Mensagens">${Z.msg.map(balao).join('')}</div>
  <div class="wr">${livre ? `<form data-s="z:${E(c.fone)}"><textarea id="zt" name="texto" required maxlength="4096" rows="1" aria-label="Resposta" placeholder="Escreva a resposta">${E(Z.rasc[c.fone] || '')}</textarea><button class="b"${Z.envia ? ' disabled' : ''}>Enviar</button></form>` : '<small>Passaram 24 horas da última mensagem da pessoa. O WhatsApp só libera resposta quando ela escrever de novo.</small>'}</div></div>`;
}
export const telaZap = () => SERVIDOR ? `<p id="ze" role="status" style="margin-bottom:10px">${E(Z.erro)}</p><div class="wa"><div class="wl" id="zl">${lista()}</div>${conversa()}</div>`
  : '<div class="con"><span><b>Número (11) 93621-5477 registrado na Meta.</b> Falta ligar o servidor que recebe as mensagens.</span></div><p>Enquanto isso, cadastre quem chamar como lead.</p><div class="acts"><button class="b" data-a="novo">Novo lead</button></div>';
export const desceZap = () => { const e = $('#zm'); if (e) e.scrollTop = e.scrollHeight; };
export async function abreZap(f, aberta) { Z.sel = f; Z.msg = []; await rodaZap(aberta); }
export const rascunho = t => { if (Z.sel) Z.rasc[Z.sel] = t; };
export async function enviaZap(f, texto, aberta) { if (Z.envia) return; Z.envia = true; try { await chama('enviar', { fone: f, texto }); Z.rasc[f] = ''; } finally { Z.envia = false; } await rodaZap(aberta); }
export async function apagaZap(f, aberta) { await chama('apagar', { fone: f }); if (Z.sel === f) { Z.sel = ''; Z.msg = []; } await rodaZap(aberta); }
export async function midiaZap(id) { const b = await chama('midia?id=' + encodeURIComponent(id)), u = URL.createObjectURL(b), a = document.createElement('a'), ver = /^(image\/(jpeg|png|webp)|audio\/|video\/|application\/pdf)/.test(b.type); a.href = u; if (ver) { a.target = '_blank'; a.rel = 'noopener'; } else a.download = 'arquivo-whatsapp'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 6e4); }
