(function(){
  const $ = s => document.querySelector(s);
  const $$ = s => document.querySelectorAll(s);
  const byId = id => document.getElementById(id);

  // PWA
  const installBtn = byId('installBtn');
  let deferredPrompt;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; if (installBtn) installBtn.style.display='inline-block'; });
  installBtn && installBtn.addEventListener('click', async () => { if(!deferredPrompt) return; deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt=null; installBtn.style.display='none'; });
  if('serviceWorker' in navigator){ navigator.serviceWorker.register('./sw.js'); }

  // Helpers
  const DIGIT_MAP={'٠':'0','١':'1','٢':'2','٣':'3','٤':'4','٥':'5','٦':'6','٧':'7','٨':'8','٩':'9','۰':'0','۱':'1','۲':'2','۳':'3','۴':'4','۵':'5','۶':'6','۷':'7','۸':'8','۹':'9'};
  const normalizeDigits = s => String(s).replace(/[٠-٩۰-۹]/g, ch => DIGIT_MAP[ch] ?? ch);
  const normalizeNumericInput = el => el.addEventListener('input', ()=>{ const cur=el.value, norm=normalizeDigits(cur); if(cur!==norm){ const p=el.selectionStart; el.value=norm; try{ el.setSelectionRange(p,p);}catch{} } });
  const slugify = s => (s||'').trim().toLowerCase().replace(/\s+/g,'-').replace(/[^-\w\u0590-\u05FF\u0600-\u06FF]/g,'');
  const storageKey = ctx => ctx.slug ? `attendance_v6_4::${ctx.mode}::${ctx.slug}` : null;

  // Registries (keep same keys as V6.3 to preserve data)
  const WORKERS_KEY = 'attendance_v6_3::workers';
  const SITES_KEY = 'attendance_v6_3::sites';
  const loadWorkers = () => { try{return JSON.parse(localStorage.getItem(WORKERS_KEY)||'[]')}catch{return[]} };
  const saveWorkers = list => localStorage.setItem(WORKERS_KEY, JSON.stringify(list));
  const loadSites = () => { try{return JSON.parse(localStorage.getItem(SITES_KEY)||'[]')}catch{return[]} };
  const saveSites = list => localStorage.setItem(SITES_KEY, JSON.stringify(list));

  // Render workers chips
  function renderWorkers(){
    const ul = byId('workersList'); ul.innerHTML='';
    loadWorkers().forEach((name, idx)=>{
      const li = document.createElement('li');
      li.innerHTML = `<span class="chip-name" title="اضغط للدخول">${name}</span>
        <button class="enter">دخول</button>
        <button class="delete" data-idx="${idx}">حذف</button>`;
      li.querySelector('.enter').addEventListener('click', ()=> quickEnterWorker(name));
      li.querySelector('.chip-name').addEventListener('click', ()=> quickEnterWorker(name));
      li.querySelector('.delete').addEventListener('click', ()=>{
        const list = loadWorkers(); list.splice(idx,1); saveWorkers(list); renderWorkers();
      });
      ul.appendChild(li);
    });
  }
  function renderSites(){
    const ul = byId('sitesList'); ul.innerHTML='';
    loadSites().forEach((name, idx)=>{
      const li = document.createElement('li');
      li.innerHTML = `<span class="chip-name">${name}</span>
        <button class="delete" data-idx="${idx}">حذف</button>`;
      li.querySelector('.delete').addEventListener('click', ()=>{
        const list = loadSites(); list.splice(idx,1); saveSites(list); renderSites(); fillSitesSelects();
      });
      ul.appendChild(li);
    });
    fillSitesSelects();
  }
  function fillSitesSelects(){
    const names = loadSites();
    const sel = byId('entrySiteSelect');
    sel.innerHTML = `<option value="">— اختر —</option>` + names.map(n=>`<option>${n}</option>`).join('');
  }

  // Add by Enter
  byId('newWorkerName').addEventListener('keydown', (e)=>{
    if(e.key==='Enter'){
      byId('addWorkerBtn').click();
    }
  });
  byId('addWorkerBtn').addEventListener('click', ()=>{
    const name = byId('newWorkerName').value.trim();
    if(!name){ alert('أدخل اسم العامل'); return; }
    const list = loadWorkers();
    if(list.includes(name)){ alert('الاسم موجود مسبقًا'); return; }
    list.push(name); saveWorkers(list); byId('newWorkerName').value=''; renderWorkers();
  });
  byId('addSiteBtn').addEventListener('click', ()=>{
    const name = byId('newSiteName').value.trim();
    if(!name){ alert('أدخل اسم المكان'); return; }
    const list = loadSites();
    if(list.includes(name)){ alert('المكان موجود مسبقًا'); return; }
    list.push(name); saveSites(list); byId('newSiteName').value=''; renderSites();
  });

  // Context
  let ctx = { mode:'worker', name:'', slug:'', defaultCount:0, siteForSiteMode:'' };
  $$('input[name="mode"]').forEach(r => r.addEventListener('change', ()=>{
    ctx.mode = r.value; byId('sitePickerRow').classList.toggle('hidden', ctx.mode!=='site');
  }));
  const entryNameEl = byId('entryName'), entryDefaultCountEl = byId('entryDefaultCount'), entrySiteSelect = byId('entrySiteSelect');
  const enterBtn = byId('enterBtn'), entryError = byId('entryError');
  const contextBar = byId('contextBar'), contextText = byId('contextText');
  const switchBtn = byId('switchBtn'); const exitBtn = byId('exitBtn');

  const monthEl = byId('month'), yearEl = byId('year'), defaultWageEl = byId('defaultWage');
  const buildBtn = byId('buildBtn'), tableContainer = byId('tableContainer');
  const grandTotalEl = byId('grandTotal'), extraSummaryEl = byId('extraSummary');

  const openPdfWorkerBtn = byId('openPdfWorkerBtn'), openPdfSiteBtn = byId('openPdfSiteBtn');
  const saveBtn = byId('saveBtn'), exportCsvBtn = byId('exportCsvBtn'), backupBtn = byId('backupBtn'), importInput = byId('importInput'), resetBtn = byId('resetBtn');

  const printOverlay = byId('printOverlay'), printFrame = byId('printFrame'), printNowBtn = byId('printNowBtn'), printCloseBtn = byId('printCloseBtn');

  // normalize numeric main inputs
  ;[entryDefaultCountEl, monthEl, yearEl, defaultWageEl].forEach(normalizeNumericInput);

  function setContext(mode, name, defCount=0, siteName=''){
    ctx.mode = mode; ctx.name = name; ctx.slug = slugify(name); ctx.defaultCount = +normalizeDigits(defCount)||0; ctx.siteForSiteMode = siteName||'';
    if(!ctx.slug){ alert('الاسم غير صالح'); return false; }
    contextText.textContent = (ctx.mode==='worker'?'عامل رئيسي: ':'مكان عمل: ') + ctx.name;
    contextBar.classList.remove('hidden');
    return true;
  }
  function buildIfPossible(){
    // Build using saved state; if absent, build for current month/year
    const key = storageKey(ctx);
    const saved = key ? localStorage.getItem(key) : null;
    if(saved){
      loadState(); // will rebuild
    }else{
      const now = new Date();
      byId('month').value = now.getMonth()+1;
      byId('year').value = now.getFullYear();
      buildTable(now.getFullYear(), now.getMonth()+1);
      recalc();
    }
  }
  function quickEnterWorker(name){
    if(setContext('worker', name, 0)){
      buildIfPossible();
    }
  }
  enterBtn.addEventListener('click', ()=>{
    entryError.textContent='';
    const name = entryNameEl.value.trim();
    const defCount = +normalizeDigits(entryDefaultCountEl.value||'0')||0;
    if(!name){ entryError.textContent='اكتب الاسم أولاً'; return; }
    const siteName = (ctx.mode==='site') ? (entrySiteSelect.value || name) : '';
    if(setContext(ctx.mode, name, defCount, siteName)){
      buildIfPossible();
    }
  });
  switchBtn.addEventListener('click', ()=>{ contextBar.classList.add('hidden'); ctx = { mode:'worker', name:'', slug:'', defaultCount:0, siteForSiteMode:'' }; });
  exitBtn.addEventListener('click', ()=>{ saveState(); contextBar.classList.add('hidden'); ctx = { mode:'worker', name:'', slug:'', defaultCount:0, siteForSiteMode:'' }; });

  // Build table
  buildBtn.addEventListener('click', ()=>{
    if(!ctx.slug){ alert('ادخل الاسم أولاً'); return; }
    const m = +normalizeDigits(monthEl.value), y = +normalizeDigits(yearEl.value);
    if(!m || !y){ alert('أدخل الشهر والسنة'); return; }
    buildTable(y,m); loadState(); recalc();
  });
  const weekdayName = d => ['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'][d.getDay()];
  function buildTable(y,m){
    const days = new Date(y,m,0).getDate();
    const table = document.createElement('table'); table.className='table';
    const thirdHeader = (ctx.mode==='worker') ? 'مكان العمل' : 'ملاحظة';
    table.innerHTML = `<thead><tr><th>التاريخ</th><th>اليوم</th><th>${thirdHeader}</th><th>عدد العمال</th><th>اليومية (₪)</th><th>المجموع (₪)</th><th>+</th></tr></thead><tbody></tbody><tfoot><tr><td colspan="5">الإجمالي</td><td id="totalCell">0</td><td></td></tr></tfoot>`;
    const tbody = table.querySelector('tbody'); tableContainer.innerHTML=''; tableContainer.appendChild(table);
    for(let d=1; d<=days; d++){ const date=new Date(y,m-1,d); const dn=date.getDay(); if(dn===5||dn===6) continue; addRow(tbody,y,m,d); }
  }
  const siteDropdownHtml = () => { const names=loadSites(); const opts=['<option value="">— اختر —</option>',...names.map(n=>`<option>${n}</option>`)].join(''); return `<select class="siteSelect">${opts}</select>`; };
  function addRow(tbody,y,m,d,rowData){
    const tr=document.createElement('tr'); const dateStr=`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const thirdCell = (ctx.mode==='worker') ? siteDropdownHtml()+`<input type="text" class="siteInput" placeholder="أو اكتب مكانًا">` : `<input type="text" class="noteInput" placeholder="ملاحظة">`;
    tr.innerHTML = `<td class="date">${dateStr}</td><td class="day">${weekdayName(new Date(y,m-1,d))}</td><td>${thirdCell}</td><td><input type="number" min="0" step="1" class="count" placeholder="0" value="${ctx.defaultCount}" inputmode="numeric"></td><td><input type="number" min="0" step="0.01" class="wage" placeholder="0" inputmode="decimal"></td><td class="rowTotal">0</td><td><button class="add-row">+</button></td>`;
    tbody.appendChild(tr);
    const wage=tr.querySelector('.wage'), count=tr.querySelector('.count');
    [wage,count].forEach(normalizeNumericInput);
    const onChange=()=>{ recalc(); saveStateDebounced(); };
    [wage,count].forEach(el=>el.addEventListener('input', onChange));
    if(ctx.mode==='worker'){ const sel=tr.querySelector('.siteSelect'); const txt=tr.querySelector('.siteInput'); sel.addEventListener('change', onChange); txt.addEventListener('input', onChange); }
    else { tr.querySelector('.noteInput').addEventListener('input', onChange); }
    tr.querySelector('.wage').value = normalizeDigits(defaultWageEl.value || '');
    tr.querySelector('.add-row').addEventListener('click', ()=>{ addRow(tbody,y,m,d); recalc(); saveStateDebounced(); });
    if(rowData){
      count.value = normalizeDigits(rowData.count ?? ctx.defaultCount);
      wage.value = normalizeDigits(rowData.wage ?? (defaultWageEl.value || ''));
      if(ctx.mode==='worker'){ const sel=tr.querySelector('.siteSelect'); const txt=tr.querySelector('.siteInput'); const sites=loadSites(); if(rowData.site && sites.includes(rowData.site)) sel.value=rowData.site; else { sel.value=''; txt.value=rowData.site||''; } }
      if(ctx.mode==='site' && rowData.note) tr.querySelector('.noteInput').value=rowData.note;
    }
  }
  const uniqueKeyForRow = tr => tr.querySelector('.date').textContent;
  function checkDuplicates(){ const map=new Map(); let dup=false; $$('#tableContainer tbody tr').forEach(tr=>{ tr.classList.remove('dup'); const key=uniqueKeyForRow(tr); if(map.has(key)){ tr.classList.add('dup'); dup=true; } else map.set(key,true); }); return dup; }
  function recalc(){
    let total=0, days=0, workers=0;
    $$('#tableContainer tbody tr').forEach(tr=>{
      const c=+normalizeDigits(tr.querySelector('.count').value||'0')||0;
      const w=+normalizeDigits(tr.querySelector('.wage').value||'0')||0;
      const t=c*w; tr.querySelector('.rowTotal').textContent=t.toFixed(2);
      total+=t; if(c>0) days+=1; workers+=c;
    });
    const totalCell=byId('totalCell'); if(totalCell) totalCell.textContent=total.toFixed(2);
    grandTotalEl.textContent = total ? `المجموع الكلي للشهر: ₪ ${total.toFixed(2)}` : '';
    extraSummaryEl.textContent = `عدد أيام الدوام: ${days} — مجموع عدد العمال: ${workers}`;
    checkDuplicates();
  }

  // Save
  function saveState(ctxRef=ctx){
    const key=storageKey(ctxRef); if(!key) return;
    const state={ ctx: ctxRef, month:+normalizeDigits(monthEl.value||'0')||null, year:+normalizeDigits(yearEl.value||'0')||null, defaultWage:+normalizeDigits(defaultWageEl.value||'0')||0, rows: collectRows() };
    localStorage.setItem(key, JSON.stringify(state));
  }
  function collectRows(){
    const rows=[];
    $$('#tableContainer tbody tr').forEach(tr=>{
      const sel=tr.querySelector('.siteSelect'); const txt=tr.querySelector('.siteInput');
      const site = sel ? (sel.value || txt.value || '') : '';
      rows.push({ date: tr.querySelector('.date').textContent, day: tr.querySelector('.day').textContent, site, note: tr.querySelector('.noteInput')?.value || '', count:+normalizeDigits(tr.querySelector('.count').value||'0')||0, wage:+normalizeDigits(tr.querySelector('.wage').value||'0')||0, total:+tr.querySelector('.rowTotal').textContent||0 });
    });
    return rows;
  }
  let saveTimer=null; const saveStateDebounced = ()=>{ clearTimeout(saveTimer); saveTimer=setTimeout(()=>saveState(),250); };

  // Aggressive autosave
  ['visibilitychange','pagehide','beforeunload'].forEach(ev=>{ window.addEventListener(ev, ()=>{ try{ saveState(); }catch{} }); });

  // Manual Save & Backup/Import/Reset
  byId('saveBtn').addEventListener('click', ()=>{ saveState(); alert('تم الحفظ.'); });
  byId('backupBtn').addEventListener('click', ()=>{
    const key=storageKey(ctx); if(!key){ alert('ادخل الاسم أولاً'); return; }
    const raw=localStorage.getItem(key)||'{}'; const blob=new Blob([raw],{type:'application/json;charset=utf-8;'});
    const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download=`backup_${ctx.mode}_${ctx.slug}.json`; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  });
  byId('importInput').addEventListener('change', e=>{
    if(!e.target.files[0]) return;
    const reader=new FileReader(); reader.onload=()=>{ try{ const data=JSON.parse(reader.result); const key=storageKey(ctx); if(!key){ alert('ادخل الاسم أولاً'); return; } localStorage.setItem(key, JSON.stringify(data)); alert('تم الاستيراد لهذه المساحة.'); location.reload(); }catch{ alert('ملف غير صالح'); } };
    reader.readAsText(e.target.files[0],'utf-8');
  });
  byId('resetBtn').addEventListener('click', ()=>{ const key=storageKey(ctx); if(!key){ alert('ادخل الاسم أولاً'); return; } if(confirm('مسح بيانات هذه المساحة؟')){ localStorage.removeItem(key); location.reload(); } });

  // CSV
  byId('exportCsvBtn').addEventListener('click', ()=>{
    if(checkDuplicates()){ alert('هناك تكرار في نفس اليوم. أصلحه قبل التصدير.'); return; }
    const rows=collectRows();
    const headers=['المساحة','التاريخ','اليوم','مكان العمل/ملاحظة','عدد العمال','اليومية','المجموع'];
    const lines=[headers.join(',')];
    rows.forEach(r=>{
      const space=`${ctx.mode}:${ctx.name}`;
      const cell3=(ctx.mode==='worker')?r.site:r.note;
      const line=[space,r.date,r.day,cell3,r.count,r.wage,r.total].map(v=>`"${String(v).replace(/"/g,'""')}"`).join(',');
      lines.push(line);
    });
    const csv=lines.join('\\n'); const blob=new Blob([csv],{type:'text/csv;charset=utf-8;'});
    const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download=`سجل_${ctx.mode}_${ctx.slug}.csv`; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  });

  // Print via Blob (preferred) → avoids popup blockers; overlay fallback
  function buildReportHtml(type){
    const rows=collectRows(); const y=+normalizeDigits(yearEl.value||''); const m=+normalizeDigits(monthEl.value||'');
    let filtered=rows.slice(); let title=''; let c3='';
    if(type==='worker'){ title='تقرير العامل الرئيسي: '+ctx.name; c3='مكان العمل'; }
    else { const siteName = ctx.mode==='site' ? (ctx.siteForSiteMode||ctx.name) : prompt('اكتب اسم مكان العمل للطباعة:'); if(!siteName) return null; filtered = rows.filter(r => (r.site||'').trim()===siteName.trim()); title='תقرير مكان העבודה: '+siteName; c3 = (ctx.mode==='worker')?'العامل الرئيسي':'ملاحظة'; }
    const total = filtered.reduce((s,r)=>s+(+r.total||0),0); const days = filtered.reduce((s,r)=> s + ((+r.count||0)>0?1:0), 0); const workers = filtered.reduce((s,r)=> s + (+r.count||0), 0);
    let table='<table style="width:100%;border-collapse:collapse;font-size:14px">'; table+='<thead><tr>'; ['التاريخ','اليوم',c3,'عدد العمال','اليومية (₪)','المجموع (₪)'].forEach(h=> table+=`<th style="border:1px solid #ddd;padding:6px;background:#f3f3f3">${h}</th>` ); table+='</tr></thead><tbody>';
    filtered.forEach(r=>{ const col3 = (type==='worker') ? (r.site||'') : (ctx.mode==='worker' ? ctx.name : (r.note||'')); table += '<tr>' + [r.date,r.day,col3,r.count,r.wage,(+r.total).toFixed(2)].map(td=>`<td style="border:1px solid #ddd;padding:6px;text-align:center">${td}</td>`).join('') + '</tr>'; });
    table += `</tbody><tfoot><tr><td colspan="5" style="border:1px solid #ddd;padding:6px;text-align:left"><strong>الإجمالي</strong></td><td style="border:1px solid #ddd;padding:6px;text-align:center"><strong>${total.toFixed(2)}</strong></td></tr><tr><td colspan="6" style="border:1px solid #ddd;padding:6px;text-align:left">عدد أيام الدوام: ${days} — مجموع عدد العمال: ${workers}</td></tr></tfoot></table>`;
    const html = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"><title>PDF</title><style>@page{{size:A4;margin:12mm}}body{{font-family:-apple-system,system-ui,'Segoe UI',Tahoma,Arial,'Noto Naskh Arabic','Noto Sans Hebrew','Noto Kufi Arabic',sans-serif;background:#fff;color:#000}}.head{{display:flex;align-items:center;gap:10px;justify-content:space-between}}.brand{{display:flex;align-items:center;gap:10px}}.brand .t1{{font-weight:800;font-size:18px}}.brand .t2{{color:#444}}img.logo{{height:48px;border-radius:6px}}h1{{font-size:22px;margin:10px 0}}.muted{{color:#666}}</style></head><body><div class="head"><div class="brand"><img class="logo" src="logo.jpeg" alt="logo"><div><div class="t1">{brand}</div><div class="t2 muted">سجل الحضور اليومي</div></div></div><div class="muted">التاريخ: ${new Date().toISOString().slice(0,10)}</div></div><h1>${title}</h1><div class="muted">الشهر: ${m} / السنة: ${y}</div>${table}<p class="muted">للحفظ كـ PDF: اختر Print ثم Save as PDF.</p></body></html>`;
    return html;
  }
  function openPdf(type){
    if(checkDuplicates()){ alert('هناك تكرار في نفس اليوم. أصلحه قبل التصدير.'); return; }
    const html = buildReportHtml(type); if(!html) return;
    try {
      // Preferred: Blob + anchor (user gesture) → fewer pop-up blocks
      const blob = new Blob([html], {type:'text/html'});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.target = '_blank'; a.rel = 'noopener';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(()=>URL.revokeObjectURL(url), 30000);
    } catch (e) {
      // Fallback overlay
      byId('printOverlay').classList.remove('hidden');
      const doc = byId('printFrame').contentWindow.document; doc.open(); doc.write(html); doc.close();
    }
  }
  byId('openPdfWorkerBtn').addEventListener('click', ()=> openPdf('worker'));
  byId('openPdfSiteBtn').addEventListener('click', ()=> openPdf('site'));
  byId('printCloseBtn').addEventListener('click', ()=>{ byId('printOverlay').classList.add('hidden'); byId('printFrame').src='about:blank'; });
  byId('printNowBtn').addEventListener('click', ()=>{ const f=byId('printFrame'); f.contentWindow.focus(); f.contentWindow.print(); });

  // Load saved state for current context
  function loadState(){
    const key=storageKey(ctx); if(!key) return;
    const raw=localStorage.getItem(key); if(!raw) return;
    try{
      const s=JSON.parse(raw);
      if(s.month) monthEl.value=s.month; if(s.year) yearEl.value=s.year; if(s.defaultWage!==undefined) defaultWageEl.value=s.defaultWage;
      if(s.month && s.year){
        buildTable(s.year,s.month);
        const tbody=$('#tableContainer tbody'); const byDate={};
        (s.rows||[]).forEach(r=>{ if(!byDate[r.date]) byDate[r.date]=[]; byDate[r.date].push(r); });
        Object.entries(byDate).forEach(([date,list])=>{
          const [yy,mm,dd]=date.split('-').map(Number);
          const have = Array.from(tbody.querySelectorAll('tr')).filter(tr=>tr.querySelector('.date').textContent===date).length;
          for(let i=have;i<list.length;i++) addRow(tbody,yy,mm,dd);
          const rowsForDate = Array.from(tbody.querySelectorAll('tr')).filter(tr=>tr.querySelector('.date').textContent===date);
          list.forEach((r,idx)=>{
            const tr=rowsForDate[idx];
            tr.querySelector('.count').value=normalizeDigits(r.count||0);
            tr.querySelector('.wage').value=normalizeDigits(r.wage||0);
            if(ctx.mode==='worker'){
              const sel=tr.querySelector('.siteSelect'); const txt=tr.querySelector('.siteInput'); const sites=loadSites();
              if(r.site && sites.includes(r.site)) sel.value=r.site; else { sel.value=''; txt.value=r.site||''; }
            }
            if(ctx.mode==='site') tr.querySelector('.noteInput').value=r.note||'';
          });
        });
        recalc();
      }
    }catch(e){ console.error(e); }
  }

  // Footer + defaults + render registries
  byId('yearNow').textContent = new Date().getFullYear();
  const now = new Date(); monthEl.value = now.getMonth()+1; yearEl.value = now.getFullYear();
  renderWorkers(); renderSites();

  // Global autosave on main fields
  ['month','year','defaultWage'].forEach(id=>{ const el=byId(id); normalizeNumericInput(el); el.addEventListener('input', ()=>{ recalc(); saveStateDebounced(); }); });
})();