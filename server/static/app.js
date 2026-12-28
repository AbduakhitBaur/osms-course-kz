/* ===== API ===== */
const api = async (path, data) => {
  const r = await fetch(path, data !== undefined ? {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)
  } : {});
  if (r.status === 401) { ME = {auth:false}; renderAuth(); throw new Error('unauth'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.detail || 'Ошибка запроса');
  return j;
};
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const fmt = t => String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0');
const scrollTop = () => window.scrollTo({top:0,behavior:'smooth'});
const dmy = s => s ? s.split('-').reverse().join('.') : '';
/* иконка Lucide из спрайта в index.html */
const ico = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;

/* ===== состояние ===== */
let ME={auth:false}, C=null, P=null, D=null, L=null, VIEW={name:'dash'}, EX=null, SEARCH='';
const LEVELS={1:'Базовый',2:'Продвинутый',3:'Экспертный'};
const KIND={mandatory:'Обязательный',recommended:'Рекомендуемый',optional:'Дополнительный',periodic:'Периодический'};
const ST_CHIP={completed:'done',in_progress:'open',not_started:'locked',failed:'warn',overdue:'crit',repeat_required:'crit'};

const courseById=id=>C.courses.find(c=>c.code===id);
const lessonById=id=>C.lessons.find(l=>l.code===id);
const dirById=id=>C.directions.find(d=>d.code===id);
const isPub=x=>x.status==='опубликован';
const dirCourses=d=>C.courses.filter(c=>c.direction_code===d).sort((a,b)=>a.step-b.step);
const pubCourses=d=>dirCourses(d).filter(isPub);
const soonChip='<span class="chip locked">Скоро</span>';
const modOf=code=>C.modules.find(m=>m.code===code);
/* строка модуля в составе курса: ссылка ведёт на оригинал, планируемый серый */
const modRow=m=>{ const o=m.link?modOf(m.link):null;
  return `<li class="modrow${isPub(m)?'':' soon'}"><span>${esc(m.title)}</span>${
    m.status==='ссылка'?(o?`<button class="linkbtn" data-course="${o.course_code}">→ оригинал: ${esc(o.title)}</button>`:'<span class="note">ссылка на оригинал</span>')
    :isPub(m)?'':soonChip}</li>`; };
const courseLessons=c=>C.lessons.filter(l=>l.course_code===c.code);
const courseModules=c=>C.modules.filter(m=>m.course_code===c.code);
const courseQ=c=>courseLessons(c).reduce((s,l)=>s+(l.questions||0),0);
const attemptsOf=c=>(P.attempts[c]||[]);
const passedC=c=>attemptsOf(c).some(a=>a.passed);
const caOf=c=>P.corrective.filter(x=>x.course_code===c);
const certOf=c=>P.certificates.find(x=>x.course_code===c);
const readL=l=>P.read.includes(l);
const isFav=(kind,ref)=>P.favorites.some(f=>f.kind===kind&&f.ref===ref);
const assignOf=c=>P.assignments.find(a=>a.course_code===c);
const levelChip=n=>`<span class="chip lvl${n}">${LEVELS[n]}</span>`;
const favBtn=(kind,ref)=>`<button class="favbtn${isFav(kind,ref)?' on':''}" data-fav="${kind}:${ref}"
  title="${isFav(kind,ref)?'Убрать из избранного':'В избранное'}" aria-label="Избранное">${ico('star')}</button>`;

function dirProgress(d){ const cl=pubCourses(d), done=cl.filter(c=>passedC(c.code)).length;
  return {done,total:cl.length,pct:cl.length?Math.round(done/cl.length*100):0}; }
function courseState(c){
  if(passedC(c.code)) return 'completed';
  const a=assignOf(c.code);
  if(a&&a.due_date&&a.due_date<new Date().toISOString().slice(0,10)) return 'overdue';
  if(attemptsOf(c.code).length) return 'failed';
  return courseLessons(c).some(l=>readL(l.code))?'in_progress':'not_started';
}
const stateChip=st=>`<span class="chip ${ST_CHIP[st]}">${
  {completed:'Завершён',in_progress:'В процессе',not_started:'Не начат',failed:'Не пройден',
   overdue:'Просрочен',repeat_required:'Требует повтора'}[st]}</span>`;

/* ===== оболочка: боковое меню, шапка, поиск, уведомления, профиль ===== */
const isOrg=()=>!!(ME.user&&ME.user.is_org_admin), isReg=()=>!!(ME.user&&ME.user.is_region_admin);
/* разделы меню; ok() — показывать ли раздел этому пользователю (права как на сервере) */
const NAV=[
  {g:'Обучение',items:[
    {v:'dash',t:'Главная',i:'house'},
    {v:'learning',t:'Моё обучение',i:'book-open',bdg:()=>D&&D.counts?D.counts.overdue:0},
    {v:'catalog',t:'Каталог курсов',i:'layout-grid'},
    {v:'drill',t:'Тестирование',i:'clipboard-check'},
    {v:'results',t:'Мои результаты',i:'chart-no-axes-column'},
    {v:'favorites',t:'Избранное',i:'star'},
    {v:'certs',t:'Сертификаты',i:'award'}]},
  {g:'Ресурсы',items:[{v:'about',t:'База знаний НПА',i:'scale'}]},
  {g:'Управление',items:[
    {v:'chief',t:'Кабинет руководителя',i:'briefcase',ok:isOrg},
    {v:'employees',t:'Сотрудники',i:'users',ok:isOrg},
    {v:'analytics',t:'Аналитика',i:'chart-no-axes-column',ok:()=>isOrg()||isReg()},
    {v:'assign',t:'Назначение обучения',i:'user-plus',ok:isOrg},
    {v:'admin',t:'Управление контентом',i:'layers',ok:isOrg},
    {v:'billing',t:'Подписка',i:'credit-card',ok:isOrg}]}];
const NAV_BOTTOM=[{v:'settings',t:'Настройки',i:'settings'},{v:'help',t:'Помощь и поддержка',i:'life-buoy'}];
const NOTIF_ICON={assigned:'pin',due_soon:'hourglass',overdue:'triangle-alert',result:'chart-no-axes-column',certificate:'award',cert_expiring:'clock',repeat:'repeat'};
/* какой пункт меню подсвечивать на вложенных экранах */
const navKey=v=>({direction:'catalog',course:'catalog',lesson:'catalog',cert:'certs',region:'analytics'})[v.name]||v.name;
const initials=n=>String(n||'').trim().split(/\s+/).slice(0,2).map(w=>w[0]||'').join('').toUpperCase()||'?';

function navBtn(it,cur){
  const b=it.bdg?it.bdg():0;
  return `<button class="ni${b?' has-bdg':''}" data-nav="${it.v}" title="${esc(it.t)}"${it.v===cur?' aria-current="page"':''}>${ico(it.i)}<span class="lbl">${esc(it.t)}</span>${b?`<span class="bdg crit" title="Просрочено курсов: ${b}">${b}</span>`:''}</button>`;
}
function drawNav(){
  if(!ME.auth||!ME.user) return;
  const cur=navKey(VIEW);
  $('#nav').innerHTML=NAV.map(g=>{
    const its=g.items.filter(i=>!i.ok||i.ok());
    return its.length?`<div class="ng"><div class="ng-t">${esc(g.g)}</div>${its.map(i=>navBtn(i,cur)).join('')}</div>`:'';}).join('');
  $('#side-f').innerHTML=NAV_BOTTOM.map(i=>navBtn(i,cur)).join('');
  $$('[data-nav]').forEach(b=>b.onclick=()=>{ stopExam(); go({name:b.dataset.nav}); });
}

/* тема: авто (по системе) / светлая / тёмная */
const themeMode=()=>{ try{ return localStorage.getItem('theme')||'auto'; }catch(e){ return 'auto'; } };
function setTheme(m){
  try{ if(m==='auto') localStorage.removeItem('theme'); else localStorage.setItem('theme',m); }catch(e){}
  if(m==='auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme=m;
}
const themeSeg=()=>`<div class="seg" role="group" aria-label="Тема оформления">${
  [['auto','Авто','monitor'],['light','Светлая','sun'],['dark','Тёмная','moon']].map(([k,t,i])=>
    `<button data-theme-set="${k}" aria-pressed="${themeMode()===k}">${ico(i)}${t}</button>`).join('')}</div>`;
function bindTheme(){
  $$('[data-theme-set]').forEach(b=>b.onclick=e=>{ e.stopPropagation(); setTheme(b.dataset.themeSet);
    $$('[data-theme-set]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.themeSet===themeMode()))); });
}

/* язык интерфейса: Рус / Қаз (сам перевод — в i18n.js) */
const langSeg=()=>`<div class="seg lang" role="group" aria-label="Язык интерфейса">${
  [['ru','Рус'],['kk','Қаз']].map(([k,t])=>
    `<button type="button" data-lang="${k}" lang="${k}" aria-pressed="${I18N.lang()===k}">${t}</button>`).join('')}</div>`;
function bindLang(){
  $$('[data-lang]').forEach(b=>b.onclick=e=>{ e.stopPropagation(); I18N.set(b.dataset.lang);
    $$('[data-lang]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.lang===I18N.lang()))); });
}
const drawLang=()=>{ const el=$('#hw-lang'); if(el){ el.innerHTML=langSeg(); bindLang(); } };

/* всплывающие панели шапки */
function closePops(){
  $$('.hw .pop').forEach(p=>p.classList.add('hidden'));
  $$('.hw [aria-expanded]').forEach(b=>b.setAttribute('aria-expanded','false'));
  closeSearch();
}
function togglePop(id){
  const el=$('#'+id), was=!el.classList.contains('hidden');
  closePops();
  if(!was){ el.classList.remove('hidden'); const b=el.parentElement.querySelector('[aria-expanded]'); if(b) b.setAttribute('aria-expanded','true'); }
}

function drawUser(){
  const u=ME.user, ini=initials(u.full_name);
  $('#hw-user').innerHTML=`<button class="ubtn" id="btn-user" aria-haspopup="menu" aria-expanded="false" aria-label="Профиль и настройки">
      <span class="avatar">${esc(ini)}</span>
      <span class="who"><b>${esc(u.full_name)}</b><span>${esc(u.role||'должность не указана')}</span></span>${ico('chevron-down')}</button>
    <div class="pop pm hidden" id="pm" role="menu">
      <div class="pm-h"><span class="avatar lg">${esc(ini)}</span>
        <div><b>${esc(u.full_name)}</b><span>${esc(u.email||'')}</span><span>${esc(u.role||'должность не указана')} · ${esc(u.org)}</span></div></div>
      <div class="pm-b">
        <button class="pm-i" role="menuitem" data-nav-pm="settings">${ico('user')}Профиль и настройки</button>
        <button class="pm-i" role="menuitem" data-nav-pm="learning">${ico('book-open')}Моё обучение</button>
        <button class="pm-i" role="menuitem" data-nav-pm="certs">${ico('award')}Сертификаты</button>
        <button class="pm-i" role="menuitem" data-nav-pm="help">${ico('life-buoy')}Помощь и поддержка</button>
        <div class="pm-s"></div>
        <div class="pm-th"><small>Тема оформления</small>${themeSeg()}</div>
        <div class="pm-th pm-lang"><small>Язык интерфейса</small>${langSeg()}</div>
        <div class="pm-s"></div>
        <button class="pm-i out" role="menuitem" id="btn-out">${ico('log-out')}Выйти</button>
      </div></div>`;
  $('#btn-user').onclick=e=>{ e.stopPropagation(); togglePop('pm'); };
  $$('[data-nav-pm]').forEach(b=>b.onclick=()=>{ closePops(); stopExam(); go({name:b.dataset.navPm}); });
  $('#btn-out').onclick=async()=>{ await api('/api/logout',{}); location.reload(); };
  $('#pm').onclick=e=>e.stopPropagation();
  bindTheme(); bindLang();
}

function drawBell(open){
  const list=((D&&D.notifications)||[]).slice(0,7), un=D?D.unread:0;
  $('#hw-bell').innerHTML=`<button class="ibtn" id="btn-bell" aria-haspopup="true" aria-expanded="${open?'true':'false'}"
      aria-label="Уведомления${un?`: новых ${un}`:''}" title="Уведомления">${ico('bell')}${un?`<i>${un>99?'99+':un}</i>`:''}</button>
    <div class="pop${open?'':' hidden'}" id="pn" role="dialog" aria-label="Центр уведомлений">
      <div class="pop-h"><b>Уведомления${un?` · ${un}`:''}</b>
        ${un?'<button class="linkbtn" id="btn-nread" style="font-size:13px">Отметить все прочитанными</button>':''}</div>
      <div class="pop-l">${list.length?list.map(n=>`<button class="pn${n.read_at?'':' unread'}" data-n="${n.id}">
        <span class="nicon">${ico(NOTIF_ICON[n.kind]||'bell')}</span>
        <span style="min-width:0"><b>${esc(n.title)}</b>${n.body?`<small>${esc(n.body)}</small>`:''}<small>${dmy(n.created_at.slice(0,10))}</small></span></button>`).join('')
        :'<p class="sempty">Уведомлений пока нет.</p>'}</div>
      <div class="pop-f"><button class="linkbtn" id="btn-nall">Все уведомления</button></div></div>`;
  $('#btn-bell').onclick=e=>{ e.stopPropagation(); togglePop('pn'); };
  $('#pn').onclick=e=>e.stopPropagation();
  const nr=$('#btn-nread');
  if(nr) nr.onclick=async()=>{ await api('/api/notifications/read',{}); await refresh(true); };
  $('#btn-nall').onclick=()=>{ closePops(); go({name:'notifs'}); };
  $$('[data-n]').forEach(b=>b.onclick=async()=>{
    const n=D.notifications.find(x=>x.id===+b.dataset.n); closePops();
    if(n&&!n.read_at){ try{ await api('/api/notifications/read',{id:n.id}); await refresh(); }catch(e){} }
    go(n&&n.ref&&courseById(n.ref)?{name:'course',course:n.ref}:{name:'notifs'}); });
}

/* глобальный поиск: подсказки в выпадающем списке, Enter — страница со всеми результатами */
let SH=[], SEL=-1;
const HIT_ICON={'Курс':'book-open','Тема':'file-text','Норма':'scale'};
function closeSearch(){
  const d=$('#sdrop'); if(d) d.classList.add('hidden');
  const i=$('#search'); if(i) i.setAttribute('aria-expanded','false');
  SEL=-1;
}
function drawSearchDrop(){
  const term=$('#search').value.trim(), dd=$('#sdrop');
  if(term.length<2){ closeSearch(); return; }
  const all=searchHits(term);
  const pick=(type,n)=>all.filter(h=>h.type===type).slice(0,n);
  SH=[...pick('Курс',3),...pick('Тема',4),...pick('Норма',4)];
  let html='', last='';
  SH.forEach((h,i)=>{
    if(h.type!==last){ html+=`<div class="sg">${{'Курс':'Курсы','Тема':'Темы','Норма':'Нормы НПА'}[h.type]}</div>`; last=h.type; }
    html+=`<button class="sit" role="option" data-hit="${i}">${ico(HIT_ICON[h.type])}<span style="min-width:0"><b>${esc(h.title)}</b><small>${esc(h.sub)}</small></span></button>`;
  });
  html=SH.length?html+`<button class="sall" id="sall"><span>Показать все результаты (${all.length})</span><span>Enter</span></button>`
    :`<p class="sempty">Ничего не найдено. Попробуйте «прикрепление», «дефект», «вакцинация».</p>`;
  dd.innerHTML=html; dd.classList.remove('hidden'); $('#search').setAttribute('aria-expanded','true'); SEL=-1;
  $$('[data-hit]').forEach(b=>b.onclick=()=>{ const h=SH[+b.dataset.hit]; closeSearch(); go(h.go); });
  const sa=$('#sall'); if(sa) sa.onclick=fullSearch;
}
function fullSearch(){
  const term=$('#search').value.trim(); if(term.length<2) return;
  closeSearch(); stopExam(); SEARCH=term; render(); scrollTop();
}
function moveSel(d){
  const items=$$('#sdrop .sit,#sdrop .sall'); if(!items.length) return;
  SEL=(SEL+d+items.length)%items.length;
  items.forEach((x,i)=>x.classList.toggle('on',i===SEL)); items[SEL].scrollIntoView({block:'nearest'});
}

/* меню: компактный режим (широкий экран) и ящик (узкий) */
const drawerOpen=o=>{ $('#side').classList.toggle('open',o); $('#scrim').classList.toggle('show',o);
  $('#btn-menu').setAttribute('aria-expanded',String(o)); };

function buildShell(){ drawNav(); drawUser(); drawBell(); drawLang(); }
function initShell(){
  const si=$('#search');
  si.addEventListener('input',()=>{ const v=si.value;
    if(v.trim().length<2&&SEARCH){ SEARCH=''; render(); }
    drawSearchDrop(); });
  si.addEventListener('focus',()=>{ if(si.value.trim().length>1) drawSearchDrop(); });
  si.addEventListener('keydown',e=>{
    if(e.key==='ArrowDown'){ e.preventDefault(); moveSel(1); }
    else if(e.key==='ArrowUp'){ e.preventDefault(); moveSel(-1); }
    else if(e.key==='Enter'){ e.preventDefault();
      const on=$('#sdrop .on'); if(on) on.click(); else fullSearch(); }
    else if(e.key==='Escape'){ closeSearch(); si.blur(); }
  });
  document.addEventListener('click',e=>{ if(!e.target.closest('.hw')&&!e.target.closest('#gsearch')) closePops(); });
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'){ closePops(); drawerOpen(false); }
    if(!ME.auth) return;
    const t=e.target, typing=t&&/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName);
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){ e.preventDefault(); si.focus(); si.select(); }
    else if(e.key==='/'&&!typing&&!e.ctrlKey&&!e.metaKey){ e.preventDefault(); si.focus(); }
  });
  $('#btn-menu').onclick=()=>drawerOpen(!$('#side').classList.contains('open'));
  $('#scrim').onclick=()=>drawerOpen(false);
  $('#btn-compact').onclick=()=>{ const c=document.documentElement.classList.toggle('sb-compact');
    try{ localStorage.setItem('sbc',c?'1':'0'); }catch(e){} };
}

/* ===== вход ===== */
function renderAuth(mode='login'){
  document.body.classList.add('authmode');
  const roles=(ME.roles||[]).map(r=>`<option value="${esc(r.code)}">${esc(r.title)}</option>`).join('');
  $('#app').innerHTML=`<div class="authwrap"><div class="panel authcard">${langSeg()}
      <div class="eyebrow" style="padding-right:110px">Обучение медперсонала по НПА РК</div>
      <h2 style="margin-top:8px">${mode==='login'?'Вход в систему':'Регистрация'}</h2>
      <p class="note" style="margin-top:6px">${mode==='login'
        ? 'Программа обучения подбирается по вашей должности автоматически.'
        : 'Укажите должность — система сама назначит обязательные и рекомендуемые курсы. Первый сотрудник организации получает права руководителя.'}</p>
      <div class="formgrid" style="margin-top:16px">
        ${mode==='reg'?`
          <label>Фамилия, имя, отчество<input id="f-name" autocomplete="name" placeholder="Серикбаев Ержан Оралбекович"></label>
          <label>Медицинская организация<input id="f-org" placeholder="ТОО «Моя Семейная амбулатория»"></label>
          <label>Должность / специальность<select id="f-role"><option value="">— не указана —</option>${roles}</select></label>
          <label>Подразделение<input id="f-dep" placeholder="Терапевтическое отделение"></label>
          <label>Телефон<input id="f-phone" autocomplete="tel" placeholder="+7 701 000 00 00"></label>`:''}
        <label>E-mail<input id="f-email" type="email" autocomplete="email" placeholder="doctor@clinic.kz"></label>
        <label>Пароль<input id="f-pass" type="password" autocomplete="${mode==='login'?'current-password':'new-password'}" placeholder="не короче 6 символов"></label>
      </div>
      <div id="auth-err" class="autherr"></div>
      <div class="row" style="margin-top:16px;gap:12px">
        <button class="btn primary" id="btn-auth">${mode==='login'?'Войти':'Зарегистрироваться'}</button>
        <button class="linkbtn" id="btn-switch">${mode==='login'?'Нет учётной записи — зарегистрироваться':'Уже есть учётная запись — войти'}</button>
      </div></div></div>`;
  bindLang();
  $('#btn-switch').onclick=()=>renderAuth(mode==='login'?'reg':'login');
  $('#btn-auth').onclick=async()=>{
    const err=$('#auth-err'); err.textContent='';
    try{
      if(mode==='login') await api('/api/login',{email:$('#f-email').value,password:$('#f-pass').value});
      else await api('/api/register',{full_name:$('#f-name').value,org_name:$('#f-org').value,
        role_code:$('#f-role').value,department:$('#f-dep').value,phone:$('#f-phone').value,
        email:$('#f-email').value,password:$('#f-pass').value});
      await boot();
    }catch(e){ err.textContent=e.message; }
  };
  $$('input').forEach(i=>i.addEventListener('keydown',e=>{if(e.key==='Enter')$('#btn-auth').click();}));
}

/* ===== загрузка ===== */
async function boot(){
  ME=await api('/api/me');
  if(!ME.auth){ renderAuth(); return; }
  document.body.classList.remove('authmode');
  [C,P,D,L]=await Promise.all([api("/api/content"),api("/api/progress"),api("/api/dashboard"),api("/api/my-learning")]);
  buildShell();
  VIEW={name:'dash'}; history.replaceState({v:VIEW},''); render();
  if(window.I18N&&I18N.enableContent) I18N.enableContent();   // казахские пояснения и вводные тексты уроков
}
async function refresh(keep){ [P,D,L]=await Promise.all([api("/api/progress"),api("/api/dashboard"),api("/api/my-learning")]);
  if(ME.auth&&ME.user){ const pn=$('#pn'); drawBell(!!keep&&!!pn&&!pn.classList.contains('hidden')); drawNav(); } }

function render(){
  const v=VIEW;
  drawNav(); closePops(); if($('#side')) drawerOpen(false);
  const el=$('#app');
  if(SEARCH.trim().length>1){ el.innerHTML=viewSearch(SEARCH.trim()); bind(); return; }
  const R={dash:viewDash,catalog:viewCatalog,learning:viewLearning,drill:viewDrill,results:viewResults,favorites:viewFavorites,
           chief:viewChief,about:viewAbout,notifs:viewNotifs,admin:viewAdmin,billing:viewBilling,
           region:()=>{AN_TAB='region';return viewAnalytics();},certs:viewCerts,employees:viewEmployees,
           analytics:viewAnalytics,assign:viewAssign,settings:viewSettings,help:viewHelp};
  if(v.name==='direction') el.innerHTML=viewDirection(v.dir);
  else if(v.name==='course') el.innerHTML=viewCourse(v.course);
  else if(v.name==='lesson') el.innerHTML=viewLesson(v.lesson);
  else if(v.name==='cert') el.innerHTML=viewCert(v.course);
  else el.innerHTML=(R[v.name]||viewDash)();
  bind();
}
/* ===== история браузера: «Назад»/«Вперёд» ходят по экранам приложения ===== */
let SV=null;   // закрывающая функция открытого просмотрщика слайдов (он тоже занимает шаг истории)
const sameView=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const go=v=>{
  const cur=history.state;
  if(!(cur&&cur.v&&!cur.ex&&!cur.sv&&sameView(cur.v,v))){
    history.replaceState({...(cur||{}),y:window.scrollY},'');   // запомнить прокрутку уходимого экрана
    history.pushState({v},'');
  }
  VIEW=v;SEARCH='';const s=$('#search');if(s)s.value='';render();scrollTop();};
if('scrollRestoration' in history) history.scrollRestoration='manual';
window.addEventListener('popstate',e=>{
  if(SV){ SV(); return; }                       // «Назад» закрывает презентацию
  if(!ME.auth) return;
  if(EX&&EX.mode==='exam'&&!confirm('Экзамен ещё не завершён. Выйти из него?')){
    history.pushState({v:VIEW,ex:1},''); return; }   // остаться на экзамене
  stopExam();
  const s=e.state;
  VIEW=(s&&s.v)||{name:'dash'}; SEARCH='';
  const si=$('#search'); if(si) si.value='';
  render(); window.scrollTo(0,(s&&s.y)||0);
});

/* ===== кабинет (разделы 3 и 14 ТЗ) ===== */
function viewDash(){
  const card=(c,showDue)=>`<div class="panel tcard">
      <div style="flex:1;min-width:0">
        <div class="row" style="gap:7px">
          <b>${esc(c.title)}</b>
          ${c.kind?`<span class="chip ${c.kind==='mandatory'?'crit':c.kind==='periodic'?'warn':'open'}">${KIND[c.kind]}</span>`:''}
          ${stateChip(c.status)}
        </div>
        <p class="note" style="margin-top:4px">${esc(c.dir_title)}${showDue&&c.due?` · срок до <b>${dmy(c.due)}</b>`:''}${
          c.attempts.length?` · последний результат ${c.attempts[c.attempts.length-1].pct}%`:''}</p>
      </div>
      <button class="btn sm" data-course="${c.code}">Открыть</button></div>`;
  const n=D.counts, nf=(D.notifications||[]).slice(0,4);
  return `<div class="hd"><div class="grow">
      <div class="eyebrow">Главная</div>
      <h2 style="margin-top:6px">${esc(D.user.full_name)}</h2>
      <p class="lead">${esc(D.user.role||'Должность не указана')}${D.user.department?` · ${esc(D.user.department)}`:''} · ${esc(D.user.org)}</p>
    </div></div>
    <div class="grid-2">
      <div class="stat"><div class="v">${D.progress_pct}%</div><div class="l">Обязательное обучение пройдено</div>
        <div class="meter" style="margin-top:8px"><i style="width:${D.progress_pct}%"></i></div></div>
      <div class="stat"><div class="v">${n.mandatory}</div><div class="l">Обязательных курсов</div></div>
      <div class="stat"><div class="v" style="color:var(--good)">${n.completed}</div><div class="l">Пройдено</div></div>
      <div class="stat"><div class="v" style="color:var(--${n.overdue?'crit':'ink'})">${n.left}</div><div class="l">Осталось${n.overdue?` · просрочено ${n.overdue}`:''}</div></div>
    </div>
    <div class="dash-grid">
      <div class="stack">
        ${D.todo.length?`<div><h3 class="bh">Вам необходимо пройти</h3>
          <div class="stack">${D.todo.map(c=>card(c,true)).join('')}</div></div>`:
          `<div class="panel panel-pad"><p class="note">Обязательное обучение выполнено полностью.</p></div>`}
        ${D.recommended.length?`<div><h3 class="bh">Рекомендуем вам</h3>
          <div class="stack">${D.recommended.map(c=>card(c,false)).join('')}</div></div>`:''}
      </div>
      <div class="stack">
        ${nf.length?`<div><h3 class="bh">Последние уведомления</h3><div class="panel">${nf.map(x=>`
          <button class="pn${x.read_at?'':' unread'}" style="width:100%" data-go="notifs"><span class="nicon">${ico(NOTIF_ICON[x.kind]||'bell')}</span>
            <span style="min-width:0"><b>${esc(x.title)}</b><small>${dmy(x.created_at.slice(0,10))}</small></span></button>`).join('')}</div></div>`:''}
        ${D.passed.length?`<div><h3 class="bh">Вы уже прошли</h3>
          <div class="stack">${D.passed.map(c=>`<div class="panel tcard">
            <div style="flex:1;min-width:0"><div class="row" style="gap:7px"><b>${esc(c.title)}</b>${stateChip('completed')}</div>
            <p class="note" style="margin-top:4px">${c.attempts.length?dmy(c.attempts[c.attempts.length-1].at.slice(0,10)):''} · ${c.last_pct}%${
              c.certificate?` · сертификат ${esc(c.certificate.code)} до ${dmy(c.certificate.valid_until)}`:''}</p></div>
            ${c.certificate?`<button class="btn sm" data-cert="${c.code}">Сертификат</button>`:''}
            <button class="btn sm" data-course="${c.code}">Открыть</button></div>`).join('')}</div></div>`:''}
      </div>
    </div>`;
}

function viewNotifs(){
  const icon=NOTIF_ICON;
  return `<div class="hd"><div class="grow">
      <div class="eyebrow">Уведомления</div><h2 style="margin-top:6px">Что требует внимания</h2>
      <p class="lead">Система сама сообщает о назначении курса, приближении срока, просрочке, результате теста и истечении сертификата.</p>
    </div><button class="btn sm" id="btn-readall">Отметить всё прочитанным</button></div>
    ${D.notifications.length?`<div class="stack">${D.notifications.map(n=>`
      <div class="panel tcard${n.read_at?'':' unread'}">
        <span class="nicon">${ico(icon[n.kind]||'bell')}</span>
        <div style="flex:1;min-width:0"><b>${esc(n.title)}</b>
          <p class="note" style="margin-top:3px">${esc(n.body||'')}</p>
          <p class="note" style="color:var(--ink-3);margin-top:3px">${dmy(n.created_at.slice(0,10))}</p></div>
        ${n.ref?`<button class="btn sm" data-course="${n.ref}">Открыть</button>`:''}
      </div>`).join('')}</div>`:'<div class="panel panel-pad"><p class="note">Уведомлений пока нет.</p></div>'}`;
}

/* ===== моё обучение (раздел 3.1 ТЗ) ===== */
function viewLearning(){
  const rows=(L&&L.courses)||[];
  return `<div class="hd"><div class="grow">
      <div class="eyebrow">Моё обучение</div><h2 style="margin-top:6px">История и статусы</h2>
      <p class="lead">Полная картина: назначенные курсы, сроки, попытки, результаты, сертификаты и необходимость повторного прохождения.</p>
    </div></div>
    <div class="tblwrap"><table>
      <thead><tr><th>Курс</th><th>Тип</th><th>Статус</th><th>Срок</th><th>Попыток</th><th>Результат</th><th>Прирост</th><th>Сертификат</th></tr></thead>
      <tbody>${rows.map(c=>`<tr>
        <td><b>${esc(c.title)}</b><div class="note">${esc(c.dir_title)}</div></td>
        <td class="note">${c.kind_title||'—'}</td>
        <td>${stateChip(c.status)}</td>
        <td class="num">${c.due?dmy(c.due):'—'}</td>
        <td class="num">${c.attempts.length}</td>
        <td class="num">${c.last_pct!==null?c.last_pct+'%':'—'}</td>
        <td class="num">${c.delta!==null?`<span class="delta ${c.delta>=0?'up':'down'}">${c.delta>=0?'+':''}${c.delta}</span>`:'—'}</td>
        <td class="note">${c.certificate?`${esc(c.certificate.code)}<div class="note">до ${dmy(c.certificate.valid_until)}</div>`:'—'}</td>
      </tr>`).join('')}</tbody></table></div>`;
}

/* ===== избранное (раздел 4 ТЗ) ===== */
function viewFavorites(){
  const cs=P.favorites.filter(f=>f.kind==='course').map(f=>courseById(f.ref)).filter(c=>c&&isPub(c));
  const ls=P.favorites.filter(f=>f.kind==='lesson').map(f=>lessonById(f.ref)).filter(Boolean);
  return `<div class="hd"><div class="grow">
      <div class="eyebrow">Избранное</div><h2 style="margin-top:6px">Сохранённые материалы</h2>
      <p class="lead">Курсы и темы, которые вы отметили звёздочкой. Удалить можно в любой момент — здесь или на самой странице.</p>
    </div></div>
    ${!cs.length&&!ls.length?'<div class="panel panel-pad"><p class="note">Пока пусто. Нажмите ★ рядом с курсом или темой, чтобы сохранить.</p></div>':''}
    ${cs.length?`<div class="block"><h3 class="bh">Курсы</h3><div class="cgrid">${cs.map(c=>`
      <div class="panel tcard"><div style="flex:1;min-width:0"><b>${esc(c.title)}</b>
        <p class="note" style="margin-top:4px">${esc(dirById(c.direction_code).title)}</p></div>
        ${favBtn('course',c.code)}<button class="btn sm" data-course="${c.code}">Открыть</button></div>`).join('')}</div></div>`:''}
    ${ls.length?`<div class="block"><h3 class="bh">Темы</h3><div class="cgrid">${ls.map(l=>`
      <div class="panel tcard"><div style="flex:1;min-width:0"><b>${esc(l.title)}</b>
        <p class="note" style="margin-top:4px">${esc(courseById(l.course_code).title)}</p></div>
        ${favBtn('lesson',l.code)}<button class="btn sm" data-lesson="${l.code}">Открыть</button></div>`).join('')}</div></div>`:''}`;
}

/* ===== каталог ===== */
function viewCatalog(){
  return `<div class="hd"><div class="grow">
      <div class="eyebrow">Каталог обучения</div><h2 style="margin-top:6px">Направления деятельности</h2>
      <p class="lead">Серые направления и курсы с отметкой «Скоро» ещё готовятся: состав видно, обучение пока недоступно. В опубликованных курсах порядок прохождения выбираете вы. Отметка «рекомендуем начать» показывает логичный маршрут, а обязательность и срок задаются вашей должностью.</p>
    </div></div>
    <div class="dirgrid">${C.directions.map(d=>{
      const p=dirProgress(d.code), cl=dirCourses(d.code);
      const mand=cl.filter(c=>{const a=assignOf(c.code);return a&&(a.kind==='mandatory'||a.kind==='periodic');}).length;
      const soon=!d.published_count;
      return `<button class="dircard${soon?' soon':''}" data-dir="${d.code}">
        <div class="dirmark">${esc(d.icon||'')}</div>
        <div class="dirbody"><h3>${esc(d.title)}</h3>
          <p class="note">${esc(d.descr||'')}</p>
          <div class="row" style="gap:8px;margin-top:10px">
            ${soon?soonChip:`<span class="chip ${p.pct===100?'done':'open'}">${p.done} из ${p.total} курсов</span>`}
            <span class="chip locked">опубликовано ${d.published_count} из ${d.total_modules} тем</span>
            ${mand?`<span class="chip crit">${mand} обязательных</span>`:''}
          </div>
          <div class="meter" style="margin-top:9px"><i style="width:${p.pct}%"></i></div>
        </div></button>`;}).join('')}</div>`;
}
function viewDirection(dcode){
  const d=dirById(dcode), cl=dirCourses(dcode), next=cl.find(c=>isPub(c)&&!passedC(c.code));
  return `<div class="crumb"><button class="linkbtn" data-go="catalog">Каталог</button> → ${esc(d.title)}</div>
    <div class="hd"><div class="grow"><div class="eyebrow">Направление</div>
      <h2 style="margin-top:6px">${esc(d.title)}</h2><p class="lead">${esc(d.descr||'')}</p></div></div>
    <div class="cgrid">${cl.map(c=>{
      if(!isPub(c)) return `<div class="panel course soon"><div class="panel-pad"><div class="row" style="gap:10px;align-items:flex-start">
          <span class="stepn">${c.step}</span>
          <div style="flex:1;min-width:200px"><div class="row" style="gap:8px"><h3 style="font-size:16.5px">${esc(c.title)}</h3>${soonChip}</div>
            <p class="note" style="margin-top:6px">${courseModules(c).length} тем · обучение пока недоступно</p></div>
          <button class="btn sm" data-course="${c.code}">Состав</button></div></div></div>`;
      const st=courseState(c), a=assignOf(c.code), rec=!!next&&next.code===c.code&&st!=='completed';
      const lv=[...new Set(courseLessons(c).map(l=>l.level))].sort();
      return `<div class="panel course${rec?' rec':''}"><div class="panel-pad">
        <div class="row" style="gap:10px;align-items:flex-start">
          <span class="stepn">${c.step}</span>
          <div style="flex:1;min-width:200px">
            <div class="row" style="gap:8px"><h3 style="font-size:16.5px">${esc(c.title)}</h3>
              ${stateChip(st)}${a?`<span class="chip ${a.kind==='mandatory'?'crit':a.kind==='periodic'?'warn':'open'}">${KIND[a.kind]}</span>`:''}
              ${rec?'<span class="chip rec">Рекомендуем начать</span>':''}</div>
            <p class="note clamp" title="${esc(c.intro||'')}" style="margin-top:6px">${esc(c.intro||'')}</p>
            <div class="row" style="gap:6px;margin-top:9px">${lv.map(levelChip).join('')}
              <span class="note">${courseLessons(c).length} тем · ${courseQ(c)} вопросов${a&&a.due_date?` · до ${dmy(a.due_date)}`:''}</span></div>
          </div>
          ${favBtn('course',c.code)}
          <button class="btn primary sm" data-course="${c.code}">Открыть</button>
        </div></div></div>`;}).join('')}</div>`;
}

/* ===== курс с модулями ===== */
function viewCourse(ccode){
  const c=courseById(ccode), d=dirById(c.direction_code), a=assignOf(ccode);
  const att=attemptsOf(ccode), last=att[att.length-1], ca=caOf(ccode), cert=certOf(ccode);
  const mods=courseModules(c), ls=courseLessons(c), blocked=ca.length>0;
  if(!isPub(c)) return `<div class="crumb"><button class="linkbtn" data-go="catalog">Каталог</button> →
      <button class="linkbtn" data-dir="${d.code}">${esc(d.title)}</button> → ${esc(c.title)}</div>
    <div class="hd"><div class="grow"><div class="row" style="gap:8px"><div class="eyebrow">Курс · шаг ${c.step}</div>${soonChip}</div>
      <h2 style="margin-top:6px">${esc(c.title)}</h2><p class="lead">Курс ещё готовится: показан состав, обучение и экзамен пока недоступны.</p></div></div>
    <div class="cgrid">${mods.map(m=>{ const o=m.link?modOf(m.link):null;
      return `<div class="panel course soon"><div class="panel-pad"><h3 style="font-size:16px">${esc(m.title)}</h3>
        <div style="margin-top:10px">${m.status==='ссылка'?(o?`<button class="linkbtn" data-course="${o.course_code}">→ оригинал: ${esc(o.title)}</button>`:'<span class="note">ссылка на оригинал</span>'):isPub(m)?'':soonChip}</div></div></div>`;}).join('')}</div>`;
  const cfg=c.exam||{q_count:20,time_min:30,pass_pct:80,max_attempts:3};
  const lessonRow=(l,mt)=>`<div class="panel"><div class="panel-pad" style="display:flex;gap:14px;align-items:flex-start;flex-wrap:wrap">
      <div style="flex:1;min-width:220px">
        ${mt&&mt!==l.title?`<div class="eyebrow" style="margin-bottom:4px">${esc(mt)}</div>`:''}
        <div class="row" style="gap:8px"><h3 style="font-size:16px">${esc(l.title)}</h3>${levelChip(l.level)}
          ${readL(l.code)?'<span class="chip done">Изучена</span>':''}
          ${l.video?'<span class="chip vid">Видео</span>':''}</div>
        <p class="note clamp" title="${esc(l.intro||'')}" style="margin-top:6px">${esc(l.intro||'')}</p>
        <p class="note" style="margin-top:5px;color:var(--ink-3)">${(l.cards||[]).length} норм · ${l.questions||0} вопросов · ~${l.duration_min||15} мин</p>
      </div>${favBtn('lesson',l.code)}
      <button class="btn sm" data-lesson="${l.code}">${readL(l.code)?'Повторить':'Изучить'}</button></div></div>`;
  const modCard=m=>{ const o=m.link?modOf(m.link):null;
    return `<div class="panel course soon"><div class="panel-pad"><div class="eyebrow">Тема готовится</div>
      <h3 style="font-size:16px;margin-top:4px">${esc(m.title)}</h3>
      <div style="margin-top:10px">${m.status==='ссылка'?(o?`<button class="linkbtn" data-course="${o.course_code}">→ оригинал: ${esc(o.title)}</button>`:'<span class="note">ссылка на оригинал</span>'):soonChip}</div></div></div>`; };
  // все темы курса — одной сеткой, карточки одного размера, в строку на всю ширину
  const cards = mods.length
    ? mods.map(m=>!isPub(m)||!ls.some(l=>l.module_code===m.code)
        ? modCard(m)
        : ls.filter(l=>l.module_code===m.code).map(l=>lessonRow(l,m.title)).join('')).join('')
      + ls.filter(l=>!l.module_code).map(l=>lessonRow(l,'Дополнительная тема')).join('')
    : ls.map(l=>lessonRow(l)).join('');
  const body = `<div class="cgrid">${cards}</div>`;
  return `<div class="crumb"><button class="linkbtn" data-go="catalog">Каталог</button> →
      <button class="linkbtn" data-dir="${d.code}">${esc(d.title)}</button> → ${esc(c.title)}</div>
    <div class="hd"><div class="grow">
      <div class="row" style="gap:8px"><div class="eyebrow">Курс · шаг ${c.step}</div>
        ${a?`<span class="chip ${a.kind==='mandatory'?'crit':a.kind==='periodic'?'warn':'open'}">${KIND[a.kind]}${a.due_date?` · до ${dmy(a.due_date)}`:''}</span>`:''}</div>
      <h2 style="margin-top:6px">${esc(c.title)}</h2><p class="lead">${esc(c.intro||'')}</p>
    </div>${favBtn('course',c.code)}</div>
    ${cert?`<div class="panel panel-pad" style="border-color:var(--good)">
      <div class="row" style="justify-content:space-between;gap:12px">
        <div><div class="eyebrow" style="color:var(--good)">Курс пройден</div>
        <p style="margin-top:6px;font-size:15px">Сертификат <b>${esc(cert.code)}</b> · ${cert.pct}% · действителен до ${dmy(cert.valid_until)}</p></div>
        <button class="btn sm" data-cert="${c.code}">Открыть сертификат</button></div></div>`:''}
    ${blocked?renderCA(c,ca,last):''}
    ${body}
    <div class="panel panel-pad" style="display:flex;gap:14px;align-items:center;flex-wrap:wrap">
      <div style="flex:1;min-width:220px"><h3 style="font-size:16.5px">Экзамен по курсу</h3>
        <p class="note" style="margin-top:5px">${Math.min(cfg.q_count,courseQ(c))} вопросов · ${cfg.time_min} минут · порог ${cfg.pass_pct}% ·
        попытка ${att.length+1} из ${cfg.max_attempts}${blocked?' · <b>сначала выполните корректирующие действия</b>':''}</p></div>
      <button class="btn primary" id="btn-exam" data-course="${c.code}" ${blocked?'disabled':''}>Начать экзамен</button>
    </div>
    ${att.length?`<div class="panel panel-pad"><div class="eyebrow">История попыток</div>
      <div class="grid-2" style="margin-top:12px">${att.map((x,i)=>`
        <div class="stat ${x.passed?'pass':'fail'}"><div class="v">${x.pct}%</div>
        <div class="l">Попытка ${i+1} · ${dmy(x.at.slice(0,10))}${i>0?` · <span class="delta ${x.pct-att[i-1].pct>=0?'up':'down'}">${x.pct-att[i-1].pct>=0?'+':''}${x.pct-att[i-1].pct} п.п.</span>`:''}</div>
        </div>`).join('')}</div></div>`:''}`;
}
function renderCA(c,ca,last){
  return `<div class="ca"><div class="eyebrow" style="color:var(--warn)">Корректирующие действия</div>
    <h3 style="margin-top:6px">Попытка не засчитана${last?`: ${last.pct}%`:''}</h3>
    <p class="note" style="margin-top:8px;color:var(--ink-2)">Повторите темы, где были ошибки, и отметьте их выполненными — после этого откроется пересдача.</p>
    <ul class="calist">${ca.map(x=>{const l=lessonById(x.lesson_code);
      return `<li><div style="flex:1"><div class="n">${esc(l?l.title:x.lesson_code)}</div>
        <div class="s">Ошибок в теме: ${x.errors}</div></div>
        <button class="btn sm" data-lesson="${x.lesson_code}">Повторить</button>
        <button class="btn sm primary" data-cadone="${x.lesson_code}" data-course="${c.code}">Выполнено</button></li>`;}).join('')}</ul></div>`;
}

/* ===== урок с материалами ===== */
function viewLesson(code){
  const l=lessonById(code), c=courseById(l.course_code), d=dirById(c.direction_code);
  const mats=l.materials||[];
  const files=mats.filter(m=>['file','link','audio','slides'].includes(m.kind));
  const vhtml=(l.video||'').startsWith('https://www.youtube-nocookie.com/embed/')
    ? `<div class="panel videoblock"><div class="ratio"><iframe src="${esc(l.video)}" title="${esc(l.title)}" allowfullscreen loading="lazy"
         referrerpolicy="strict-origin-when-cross-origin"></iframe></div>
       <div class="panel-pad row" style="justify-content:space-between"><b>${esc(l.title)}</b>
       <a href="${esc(l.video.replace('youtube-nocookie.com/embed/','youtube.com/watch?v='))}" target="_blank" rel="noopener">Открыть на YouTube</a></div></div>`
    : `<div class="panel videoblock"><img src="${esc(C.video_placeholder)}" alt="Видео готовится" style="display:block;width:100%;max-width:480px;margin:0 auto">
       <div class="panel-pad"><b>Видео готовится</b><p class="note" style="margin-top:3px">Тема: ${esc(l.title)}</p></div></div>`;
  return `<div class="crumb"><button class="linkbtn" data-go="catalog">Каталог</button> →
      <button class="linkbtn" data-dir="${d.code}">${esc(d.title)}</button> →
      <button class="linkbtn" data-course="${c.code}">${esc(c.title)}</button> → ${esc(l.title)}</div>
    <div class="hd"><div class="grow"><div class="row" style="gap:8px"><div class="eyebrow">Тема</div>${levelChip(l.level)}</div>
      <h2 style="margin-top:6px">${esc(l.title)}</h2><p class="lead">${esc(l.intro||'')}</p></div>
      ${favBtn('lesson',l.code)}<button class="btn" data-course="${c.code}">${ico('arrow-left')}К курсу</button></div>
    <div class="lesson-cols"><div class="lesson-aside">
    ${vhtml}
    ${files.length?`<div class="panel panel-pad"><div class="eyebrow">Материалы темы</div>
      <ul class="calist" style="margin-top:12px">${files.map(m=>`<li>
        <div style="flex:1"><div class="n">${esc(m.title)}</div><div class="s">${
          {file:'Файл',link:'Ссылка',audio:'Аудио',slides:'Презентация'}[m.kind]||m.kind}${m.required?' · обязателен':''}</div></div>
        ${m.kind==='slides'&&(m.url||'').startsWith('deck:')
          ?`<button class="btn sm" data-slides="${esc(m.url.slice(5))}" data-mid="${m.id}" data-stitle="${esc(m.title)}">Смотреть</button>`
          :m.url?`<a class="btn sm" href="${esc(m.url)}" target="_blank" rel="noopener">Открыть</a>`:'<span class="note">готовится</span>'}
      </li>`).join('')}</ul></div>`:''}
    </div><div class="norms">
    ${(l.cards||[]).map(card=>{const a=C.acts[card.act_code]||{};
      return `<div class="norm"><div class="norm-h"><span class="pt">п. ${card.point}</span><span class="src">${esc(a.title||'')}</span></div>
        <div class="norm-b"><div class="quote" data-nq>${esc(card.norm)}</div>
          <div class="plain"><b>На практике</b><span>${esc(card.plain||'')}</span></div>
          <div class="srcline"><span>№ ${esc(a.num||'')} от ${esc(a.act_date||'')}${a.reg?` · рег. № ${esc(a.reg)}`:''}</span>
            ${a.url?`<a href="${esc(a.url)}" data-href-kk="${esc(a.url.replace('/rus/','/kaz/'))}" target="_blank" rel="noopener">Открыть акт в «Әділет» ${ico('external-link')}</a>`:''}</div>
        </div></div>`;}).join('')}
    </div></div>
    <div class="panel panel-pad row" style="justify-content:space-between">
      <span class="note">Отметьте тему изученной, когда разберётесь с нормами</span>
      <button class="btn primary" id="btn-read" data-lesson="${l.code}" ${readL(l.code)?'disabled':''}>
        ${readL(l.code)?'Отмечена как изученная':'Отметить изученной'}</button></div>`;
}

/* ===== сертификат с QR (раздел 9 ТЗ) ===== */
function viewCert(ccode){
  const c=courseById(ccode), cert=certOf(ccode);
  if(!cert) return '<div class="panel panel-pad"><p class="note">Сертификат по этому курсу не выдан.</p></div>';
  const url=location.origin+'/verify/'+cert.code;
  return `<div class="hd"><div class="grow"><div class="eyebrow">Сертификат</div>
      <h2 style="margin-top:6px">${esc(c.title)}</h2>
      <p class="lead">Подлинность проверяется по QR-коду или по прямой ссылке — страница проверки открыта без входа в систему.</p>
    </div><button class="btn" data-course="${ccode}">${ico('arrow-left')}К курсу</button></div>
    <div class="panel cert">
      <div class="certhead"><div class="ttl">Сертификат о прохождении обучения</div><div class="ln"></div></div>
      <div class="meta">настоящим подтверждается, что</div>
      <div class="nm">${esc(ME.user.full_name)}</div>
      <div class="meta">${esc(ME.user.role||'')}${ME.user.role?' · ':''}${esc(ME.user.org)}</div>
      <div class="meta" style="margin-top:14px">прошёл(ла) курс</div>
      <div class="crs">«${esc(c.title)}»</div>
      <div class="ln"></div>
      <div class="certfoot">
        <div><div class="meta">Результат</div><div class="big">${cert.pct}%</div>
          <div class="meta" style="margin-top:10px">Выдан ${dmy(cert.issued_at.slice(0,10))} · действителен до ${dmy(cert.valid_until)}</div>
          <div class="code">${esc(cert.code)}</div></div>
        <div class="qr"><img src="/qr/${esc(cert.code)}.svg" alt="QR-код проверки" width="120" height="120">
          <a class="note" href="${esc(url)}" target="_blank" rel="noopener">Проверить</a></div>
      </div>
    </div>
    <div class="row"><button class="btn" onclick="window.print()">Распечатать</button></div>`;
}

/* ===== экзамен и тренажёр ===== */
async function startExam(ccode){
  let r; try{ r=await api('/api/exam/start',{course:ccode}); }catch(e){ alert(e.message); return; }
  EX={attempt:r.attempt,qs:r.questions,i:0,answers:{},results:{},course:ccode,
      left:(r.cfg.time_min||30)*60,cfg:r.cfg,timer:null,mode:'exam'};
  history.pushState({v:VIEW,ex:1},'');   // шаг истории для экзамена: «Назад» спросит подтверждение
  EX.timer=setInterval(()=>{ EX.left--; const t=$('#timer');
    if(t){t.textContent=fmt(EX.left);t.classList.toggle('low',EX.left<=120);}
    if(EX.left<=0){clearInterval(EX.timer);finishExam(true);} },1000);
  drawQ();
}
function stopExam(){ if(EX&&EX.timer)clearInterval(EX.timer); EX=null; }
function drawQ(){
  const it=EX.qs[EX.i], res=EX.results[it.code], answered=!!res, chosenPos=EX.answers[it.code];
  const opts=it.options.map((text,pos)=>{
    let cls='opt';
    if(answered){ const cp=it.map.indexOf(res.correct);
      if(pos===cp)cls+=' right'; else if(pos===chosenPos)cls+=' wrong'; }
    return `<button class="${cls}" data-pos="${pos}" ${answered?'disabled':''} aria-pressed="${chosenPos===pos}">
      <span class="k">${'АБВГДЕ'[pos]}</span><span>${esc(text)}</span></button>`;}).join('');
  const a=answered?(res.act||{}):{};
  const explain=answered?`<div class="explain">
      <div class="row" style="gap:8px;margin-bottom:8px">
        <span class="chip ${res.right?'done':'crit'}">${res.right?'Верно':'Неверно'}</span><span class="pt">п. ${res.point}</span></div>
      <p class="t">${esc(res.explain)}</p>
      <div class="srcline"><span>${esc(a.title||'')} — № ${esc(a.num||'')} от ${esc(a.act_date||'')}</span>
        ${a.url?`<a href="${esc(a.url)}" target="_blank" rel="noopener">Первоисточник ${ico('external-link')}</a>`:''}
        <button class="linkbtn" id="btn-complain" data-q="${it.code}" style="margin-left:auto">Оспорить вопрос</button></div>
      <div id="complain-msg" class="note" style="margin-top:8px"></div></div>`:'';
  const last=EX.i===EX.qs.length-1;
  $('#app').innerHTML=`
    <div class="exam-top qwrap"><span class="eyebrow">${EX.mode==='exam'?'Экзамен · '+esc(courseById(EX.course).title):'Тренировка'}</span>
      <span class="qnum">Вопрос ${EX.i+1} из ${EX.qs.length}</span>
      <div class="meter" style="flex:1;min-width:110px"><i style="width:${EX.i/EX.qs.length*100}%"></i></div>
      ${EX.mode==='exam'?`<span class="timer" id="timer">${fmt(EX.left)}</span>`:''}</div>
    <div class="panel panel-pad qbody qwrap">
      <div class="row" style="gap:8px;margin-bottom:10px">${levelChip(it.level)}</div>
      <p class="qtext">${esc(it.body)}</p><div class="opts">${opts}</div>${explain}
      <div class="exam-foot"><button class="btn primary" id="btn-next" ${answered?'':'disabled'}>
          ${last?(EX.mode==='exam'?'Завершить экзамен':'Показать результат'):'Следующий вопрос'}</button>
        ${EX.mode!=='exam'?'<button class="btn" id="btn-quit">Прервать</button>':''}
        <span class="note">${answered?'':'Выберите один вариант'}</span></div></div>`;
  $$('.opt').forEach(b=>b.onclick=async()=>{
    if(EX.results[it.code])return;
    const pos=+b.dataset.pos, orig=it.map[pos]; EX.answers[it.code]=pos;
    const url=EX.mode==='exam'?'/api/exam/answer':'/api/drill/check';
    const payload=EX.mode==='exam'?{attempt:EX.attempt,question:it.code,chosen:orig}:{run:EX.run,question:it.code,chosen:orig};
    try{ EX.results[it.code]=await api(url,payload); }catch(e){ alert(e.message); return; }
    drawQ();});
  $('#btn-next').onclick=()=>{ if(last){ EX.mode==='exam'?finishExam(false):finishDrill(); }
    else { EX.i++; drawQ(); scrollTop(); } };
  const bq=$('#btn-quit'); if(bq)bq.onclick=()=>{stopExam();go({name:'drill'});};
  const bc=$('#btn-complain');
  if(bc)bc.onclick=async()=>{ const r=await api('/api/complaint',{question:bc.dataset.q});
    $('#complain-msg').textContent=r.frozen?`Жалоба принята (${r.count}). Вопрос заморожен до разбора.`
      :`Жалоба принята (${r.count} из ${r.threshold}).`; bc.disabled=true; };
}
async function finishExam(byTime){
  clearInterval(EX.timer);
  const r=await api('/api/exam/finish',{attempt:EX.attempt,by_time:byTime});
  const c=courseById(EX.course); await refresh();
  const wrong=r.wrong||[];
  $('#app').innerHTML=`<div class="hd"><div class="grow"><div class="eyebrow">Результат · ${esc(c.title)}</div>
      <h2 style="margin-top:6px">${esc(r.grade)}${r.passed?' — курс пройден':''}</h2>
      <p class="lead">${byTime?'Время экзамена истекло, засчитаны данные ответы. ':''}${r.passed
        ?(r.certificate?`Сертификат ${esc(r.certificate)} выдан.`:'Курс засчитан.')
        :`Порог — ${r.pass_pct}%. Использовано попыток ${r.attempts_used} из ${r.attempts_max}. Назначены корректирующие действия.`}</p>
    </div></div>
    <div class="grid-2">
      <div class="stat ${r.passed?'pass':'fail'}"><div class="v">${r.pct}%</div><div class="l">${esc(r.grade)}</div></div>
      <div class="stat"><div class="v">${r.right}<span style="font-size:18px;color:var(--ink-3)"> / ${r.total}</span></div><div class="l">Верных ответов</div></div>
      <div class="stat"><div class="v">${r.pass_pct}%</div><div class="l">Проходной порог</div></div>
      <div class="stat"><div class="v" style="${r.delta===null?'':'color:var(--'+(r.delta>=0?'good':'crit')+')'}">${r.delta===null?'—':(r.delta>=0?'+':'')+r.delta}</div>
        <div class="l">${r.delta===null?'Первая попытка':'Прирост к прошлой попытке, п.п.'}</div></div>
    </div>
    <div class="row"><button class="btn primary" data-course="${c.code}">Вернуться к курсу</button>
      ${r.certificate?`<button class="btn" data-cert="${c.code}">Открыть сертификат</button>`:''}</div>
    ${wrong.length?`<div class="panel panel-pad"><div class="eyebrow">Разбор ошибок</div>
      <div style="margin-top:14px">${wrong.map(w=>{const a=(r.acts||{})[w.act_code]||{};
        return `<div class="norm"><div class="norm-h"><span class="pt">п. ${w.point}</span><span class="src">${esc(a.title||'')}</span></div>
          <div class="norm-b"><p style="font-weight:600;font-size:15px">${esc(w.body)}</p>
          <div class="plain" style="margin-top:10px"><b>Верно</b><span>${esc(w.options[w.correct])}</span></div>
          <p class="note" style="margin-top:10px;color:var(--ink-2)">${esc(w.explain)}</p>
          ${a.url?`<div class="srcline"><a href="${esc(a.url)}" target="_blank" rel="noopener">Первоисточник ${ico('external-link')}</a></div>`:''}</div></div>`;}).join('')}</div></div>`:''}`;
  EX=null; bind(); scrollTop();
}
function viewDrill(){
  return `<div class="hd"><div class="grow"><div class="eyebrow">Тестирование</div>
      <h2 style="margin-top:6px">Проверка знаний по любым темам</h2>
      <p class="lead">Раздел не связан с прохождением курсов: соберите тест по нужному направлению и уровню в любой момент. Результат не влияет на статусы и сертификаты, но сохраняется: историю тестов и прогресс по темам смотрите в разделе «Мои результаты».</p></div>
      <button class="btn" data-go="results">${ico('chart-no-axes-column')}Мои результаты</button></div>
    <div class="panel panel-pad"><div class="filters">
        <label>Направление<select id="d-dir"><option value="">Все направления</option>
          ${C.directions.map(d=>`<option value="${d.code}">${esc(d.title)}</option>`).join('')}</select></label>
        <label>Курс<select id="d-course"><option value="">Все курсы направления</option></select></label>
        <label>Уровень<select id="d-level"><option value="">Любой</option>
          ${Object.entries(LEVELS).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></label>
        <label>Вопросов<select id="d-count"><option>10</option><option>15</option><option>20</option><option>30</option></select></label>
      </div><div class="row" style="margin-top:16px"><button class="btn primary" id="btn-drill">Собрать тест</button>
        <span class="note" id="drill-note"></span></div></div>`;
}
async function startDrill(){
  const r=await api('/api/drill/start',{direction:$('#d-dir').value,course:$('#d-course').value,
    level:$('#d-level').value,count:+$('#d-count').value});
  if(!r.questions.length){ $('#drill-note').textContent='По этим условиям вопросов не нашлось'; return; }
  EX={qs:r.questions,i:0,answers:{},results:{},mode:'drill',run:r.run};
  history.pushState({v:VIEW,ex:1},''); drawQ();
}
async function finishDrill(){
  const total=EX.qs.length, right=Object.values(EX.results).filter(r=>r.right).length;
  const wrong=EX.qs.filter(q=>EX.results[q.code]&&!EX.results[q.code].right);
  let pct=Math.round(right/total*100), delta=null, saved=false;
  if(EX.run){ try{ const s=await api('/api/drill/finish',{run:EX.run}); pct=s.pct; delta=s.delta; saved=true; }
    catch(e){ if(e.message==='unauth') return; } }
  $('#app').innerHTML=`<div class="hd"><div class="grow"><div class="eyebrow">Тренировка завершена</div>
      <h2 style="margin-top:6px">${pct}% верных ответов</h2>
      <p class="lead">${saved?'Результат сохранён в разделе «Мои результаты». ':'<b>Не удалось сохранить результат на сервере</b> — проверьте соединение и пройдите тест ещё раз. '}На статусы курсов и сертификаты тренировка не влияет.</p></div></div>
    <div class="grid-2"><div class="stat ${pct>=80?'pass':''}"><div class="v">${pct}%</div><div class="l">Результат</div></div>
      <div class="stat"><div class="v">${right}<span style="font-size:18px;color:var(--ink-3)"> / ${total}</span></div><div class="l">Верных ответов</div></div>
      ${delta===null?'':`<div class="stat"><div class="v" style="color:var(--${delta>=0?'good':'crit'})">${delta>=0?'+':''}${delta}</div><div class="l">Прирост к прошлому такому же тесту, п.п.</div></div>`}</div>
    ${wrong.length?`<div class="panel panel-pad"><div class="eyebrow">Темы, где были ошибки</div>
      <ul class="calist" style="margin-top:12px">${[...new Set(wrong.map(w=>w.lesson))].map(code=>{const l=lessonById(code);
        return `<li><div style="flex:1"><div class="n">${esc(l?l.title:code)}</div></div>
          <button class="btn sm" data-lesson="${code}">Открыть тему</button></li>`;}).join('')}</ul></div>`:''}
    <div class="row"><button class="btn primary" data-go="drill">Собрать ещё тест</button>
      <button class="btn" data-go="results">Мои результаты</button></div>`;
  EX=null; bind(); scrollTop();
}

/* ===== «Мои результаты»: история тестов и прогресс по темам ===== */
function viewResults(){
  return hdr('Тестирование','Мои результаты',
    'История ваших тестов и точность ответов по темам: тренировки из раздела «Тестирование» и экзамены по курсам. Темы с самой низкой точностью — вверху, их стоит повторить.')
    +'<div id="res-box"><p class="note">Загрузка…</p></div>';
}
async function loadResults(){
  let r; try{ r=await api('/api/results'); }
  catch(e){ if(e.message!=='unauth'&&$('#res-box')) $('#res-box').innerHTML='<div class="panel panel-pad"><p class="note">Не удалось загрузить результаты. Обновите страницу.</p></div>'; return; }
  const box=$('#res-box'); if(!box||VIEW.name!=='results') return;
  box.dataset.loaded='1';
  const when=s=>new Date(s).toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
  const dlt=d=>d===null||d===undefined?'—':`<span class="delta ${d>=0?'up':'down'}">${d>=0?'+':''}${d}</span>`;
  const bar=p=>`<div class="meter" style="min-width:90px"><i style="width:${p}%"></i></div>`;
  if(!r.history.length&&!r.topics.length){
    box.innerHTML=`<div class="panel panel-pad"><p class="note">Пока нет результатов. Пройдите тест в разделе «Тестирование» или сдайте экзамен по курсу — результаты появятся здесь.</p>
      <div class="row" style="margin-top:12px"><button class="btn sm primary" data-go="drill">Пройти тест</button></div></div>`; bind(); return; }
  const s=r.summary;
  box.innerHTML=`<div class="grid-2">
      <div class="stat"><div class="v">${s.tests}</div><div class="l">Завершённых тестов</div></div>
      <div class="stat"><div class="v">${s.avg_pct===null?'—':s.avg_pct+'%'}</div><div class="l">Средний результат</div></div>
      <div class="stat"><div class="v">${s.questions}</div><div class="l">Вопросов отвечено</div></div></div>
    ${r.topics.length?`<h3 style="margin:22px 0 10px">Прогресс по темам</h3>
    <div class="tblwrap"><table><thead><tr><th>Тема</th><th>Ответов</th><th>Верно</th><th>Точность</th><th>Динамика</th><th></th></tr></thead>
      <tbody>${r.topics.map(t=>`<tr>
        <td><b>${esc(t.title)}</b><div class="note">${esc(t.course)}</div></td>
        <td class="num">${t.n}</td><td class="num">${t.right}</td>
        <td><div class="row" style="gap:8px"><span class="num">${t.pct}%</span>${bar(t.pct)}</div></td>
        <td class="note">${t.recent_pct===null?'мало данных':`${t.before_pct}% → ${t.recent_pct}%`}</td>
        <td><button class="btn sm" data-lesson="${esc(t.lesson)}">Открыть тему</button></td></tr>`).join('')}</tbody></table></div>
    <p class="note" style="margin-top:8px">Динамика: точность по всем прежним ответам → по последним 10 ответам (показывается, когда ответов больше десяти).</p>`:''}
    <h3 style="margin:22px 0 10px">История тестов</h3>
    <div class="tblwrap"><table><thead><tr><th>Дата</th><th>Тип</th><th>Область</th><th>Вопросов</th><th>Результат</th><th>Прирост</th></tr></thead>
      <tbody>${r.history.map(h=>`<tr>
        <td class="num">${when(h.at)}</td>
        <td><span class="chip ${h.kind==='exam'?(h.passed?'done':'warn'):'open'}">${h.kind==='exam'?'Экзамен':'Тренировка'}</span></td>
        <td>${esc(h.scope)}${h.level?`<div class="note">${LEVELS[h.level]||''}</div>`:''}</td>
        <td class="num">${h.finished?h.total:`${h.answered} из ${h.total}`}</td>
        <td class="num">${h.finished?`${h.pct}% <span class="note">(${h.right} из ${h.total})</span>`:'<span class="note">не завершён</span>'}</td>
        <td class="num">${dlt(h.delta)}</td></tr>`).join('')}</tbody></table></div>`;
  bind();
}

/* ===== поиск: общий источник для подсказок в шапке и страницы результатов ===== */
function searchHits(term){
  const t=term.toLowerCase(), hits=[];
  const kk=s=>I18N.lang()==='kk'&&I18N.kk(s).toLowerCase().includes(t);   // в казахском режиме ищем и по казахским названиям
  C.courses.filter(isPub).forEach(c=>{ if(c.title.toLowerCase().includes(t)||kk(c.title)||(c.intro||'').toLowerCase().includes(t))
    hits.push({type:'Курс',title:c.title,sub:dirById(c.direction_code).title,act:`data-course="${c.code}"`,go:{name:'course',course:c.code}});});
  C.lessons.forEach(l=>{ if(l.title.toLowerCase().includes(t)||kk(l.title)||(l.intro||'').toLowerCase().includes(t))
    hits.push({type:'Тема',title:l.title,sub:courseById(l.course_code).title,act:`data-lesson="${l.code}"`,go:{name:'lesson',lesson:l.code}});});
  C.lessons.forEach(l=>(l.cards||[]).forEach(card=>{
    if((card.norm||'').toLowerCase().includes(t)||(card.plain||'').toLowerCase().includes(t)){
      const a=C.acts[card.act_code]||{};
      hits.push({type:'Норма',title:`п. ${card.point} — ${a.title||''}`,sub:card.norm.slice(0,150)+'…',act:`data-lesson="${l.code}"`,go:{name:'lesson',lesson:l.code}});}}));
  return hits;
}
function viewSearch(term){
  const hits=searchHits(term);
  return `<div class="hd"><div class="grow"><div class="eyebrow">Поиск</div>
      <h2 style="margin-top:6px">«${esc(term)}» — найдено ${hits.length}</h2>
      <p class="lead">Ищем по названиям курсов и тем, а также по текстам норм внутри уроков.</p></div></div>
    ${hits.length?`<div class="cgrid">${hits.slice(0,60).map(h=>`<button class="panel hit" ${h.act}>
        <span class="chip locked">${h.type}</span>
        <span style="flex:1;min-width:0"><b>${esc(h.title)}</b><span class="note">${esc(h.sub)}</span></span></button>`).join('')}</div>`
      :`<div class="panel panel-pad"><p class="note">Ничего не найдено. Попробуйте «прикрепление», «дефект», «вакцинация».</p></div>`}`;
}
/* ===== управление: кабинет руководителя, сотрудники, аналитика, назначение ===== */
let ORG=null, AN_TAB='org', EMP_FOCUS=null, ASG_SEL=new Set();
async function getOrg(force){ if(force||!ORG) ORG=await api('/api/org/dashboard'); return ORG; }
const avgDelta=r=>{ const d=r.people.map(p=>p.avg_delta).filter(x=>x!==null); return d.length?Math.round(d.reduce((a,b)=>a+b,0)/d.length):null; };
const deltaHtml=v=>v===null||v===undefined?'—':`<span class="delta ${v>=0?'up':'down'}">${v>=0?'+':''}${v}</span>`;
const barRow=(name,pct,right)=>`<div class="bar"><div class="n" title="${esc(name)}">${esc(name)}</div>
  <div class="meter${pct>=80?' good':''}"><i style="width:${pct}%"></i></div><div class="v">${right}</div></div>`;
const orgErr=(el,e)=>{ el.innerHTML=`<div class="panel panel-pad"><p class="note">${esc(e.message)}</p></div>`; };
const bindGo=()=>$$('[data-go]').forEach(b=>b.onclick=()=>go({name:b.dataset.go}));
const wireCsv=url=>{ const b=$('#btn-csv'); if(b) b.onclick=()=>location.href=url; };
const hdr=(eyebrow,title,lead,right='')=>`<div class="hd"><div class="grow"><div class="eyebrow">${eyebrow}</div>
  <h2 style="margin-top:6px">${title}</h2><p class="lead">${lead}</p></div>${right}</div>`;

function viewChief(){
  return hdr('Кабинет руководителя','Обучение сотрудников',
    'Состояние обязательного обучения, просрочки и подписка организации. Главный показатель качества — прирост между первой и повторной попытками после корректирующих действий.',
    `<div class="row"><button class="btn sm" id="btn-csv">${ico('file-text')}Выгрузить CSV</button>
      <button class="btn sm primary" data-go="assign">${ico('user-plus')}Назначить обучение</button></div>`)
    +'<div id="chief-body"><p class="note">Загружаю…</p></div>';
}
async function loadChief(){
  const el=$('#chief-body'); if(!el) return;
  let r; try{ r=await getOrg(true); }catch(e){ orgErr(el,e); return; }
  const t=r.totals, s=r.subscription, avgD=avgDelta(r);
  const attn=r.people.filter(p=>p.overdue>0).sort((a,b)=>b.overdue-a.overdue).slice(0,8);
  el.innerHTML=`
    <div class="grid-2">
      <div class="stat"><div class="v">${t.pct}%</div><div class="l">Обучение сотрудников</div>
        <div class="meter" style="margin-top:8px"><i style="width:${t.pct}%"></i></div></div>
      <div class="stat"><div class="v">${t.employees}</div><div class="l">Всего сотрудников</div></div>
      <div class="stat"><div class="v" style="color:var(--good)">${t.completed}</div><div class="l">Обязательных курсов пройдено</div></div>
      <div class="stat"><div class="v" style="color:var(--${t.overdue?'crit':'ink'})">${t.overdue}</div><div class="l">Просрочено</div></div>
      <div class="stat"><div class="v">${t.not_started}</div><div class="l">Не начали обучение</div></div>
      <div class="stat"><div class="v" style="color:var(--${avgD===null||avgD>=0?'good':'crit'})">${avgD===null?'—':(avgD>=0?'+':'')+avgD}</div>
        <div class="l">Средний прирост после корректировки, п.п.</div></div>
    </div>
    <div class="dash-grid" style="margin-top:24px">
      <div class="stack">
        <div class="panel panel-pad"><div class="eyebrow">Требуют внимания</div>
          ${attn.length?`<div class="tblwrap" style="margin-top:12px"><table><thead><tr><th>Сотрудник</th><th>Должность</th><th>Просрочено</th><th>Ближайший срок</th><th></th></tr></thead>
            <tbody>${attn.map(p=>`<tr><td><b>${esc(p.name)}</b></td><td class="note">${esc(p.role||'—')}</td>
              <td class="num"><span class="chip crit">${p.overdue}</span></td><td class="num">${p.nearest_due?dmy(p.nearest_due):'—'}</td>
              <td><button class="btn sm" data-emp-go="${p.id}">Курсы</button></td></tr>`).join('')}</tbody></table></div>`
            :'<p class="note" style="margin-top:8px">Просроченных обязательных курсов нет.</p>'}</div>
        ${r.by_department.length>1?`<div class="panel panel-pad"><div class="eyebrow">По подразделениям</div>
          <div class="bars" style="margin-top:14px">${r.by_department.map(d=>barRow(d.name,d.pct,`${d.pct}% · ${d.done} из ${d.total}`)).join('')}</div></div>`:''}
      </div>
      <div class="stack">
        <div class="panel panel-pad sub" style="margin-top:0"><div class="eyebrow">Подписка</div>
          <p style="margin-top:8px;font-size:15px"><b>${esc(s.title)}</b>${s.trial?' · пробный период':''}</p>
          <p class="note" style="margin-top:4px">${s.limit===null?'Без ограничения по числу сотрудников':`Занято ${s.used} из ${s.limit} мест`}${
            s.valid_until?` · действует до ${dmy(s.valid_until)}`:''}${s.active?'':' · <span class="chip crit">не активна</span>'}</p>
          <div class="row" style="margin-top:12px"><button class="btn sm" data-go="billing">Управление подпиской</button></div></div>
        <div class="panel panel-pad"><div class="eyebrow">Быстрые действия</div>
          <div class="stack" style="margin-top:12px;gap:8px">
            <button class="quick" data-go="employees"><b>Сотрудники</b><span class="note">Список, статусы и курсы каждого</span></button>
            <button class="quick" data-go="assign"><b>Назначение обучения</b><span class="note">Назначить курс одному или нескольким сотрудникам</span></button>
            <button class="quick" data-go="analytics"><b>Аналитика</b><span class="note">Подразделения, курсы и прирост результатов</span></button>
            <button class="quick" data-go="admin"><b>Управление контентом</b><span class="note">Матрица «должность → курсы», параметры тестов</span></button>
          </div></div>
      </div>
    </div>`;
  wireCsv('/api/org/report.csv');
  $$('[data-emp-go]').forEach(b=>b.onclick=()=>{ EMP_FOCUS=+b.dataset.empGo; go({name:'employees'}); });
  bindGo();
}

const empDep=p=>p.department||'Без подразделения';
function viewEmployees(){
  return hdr('Сотрудники','Обучение по сотрудникам',
    'Список сотрудников организации: прогресс по обязательным курсам, просрочки, ближайшие сроки и прирост. По кнопке «Курсы» открывается отчёт по сотруднику.',
    `<div class="row"><button class="btn sm" id="btn-csv">${ico('file-text')}Выгрузить CSV</button>
      <button class="btn sm primary" data-go="assign">${ico('user-plus')}Назначить обучение</button></div>`)
    +'<div id="emp-body"><p class="note">Загружаю…</p></div>';
}
async function loadEmployees(){
  const el=$('#emp-body'); if(!el) return;
  let r; try{ r=await getOrg(true); }catch(e){ orgErr(el,e); return; }
  const deps=[...new Set(r.people.map(empDep))].sort();
  el.innerHTML=`<div class="toolbar">
      <input class="mini grow" id="emp-q" type="search" placeholder="Поиск по ФИО, e-mail, должности" aria-label="Поиск сотрудника">
      <select class="mini" id="emp-dep" aria-label="Подразделение"><option value="">Все подразделения</option>${deps.map(d=>`<option value="${esc(d)}">${esc(d)}</option>`).join('')}</select>
      <select class="mini" id="emp-st" aria-label="Статус"><option value="">Все статусы</option><option value="over">С просрочкой</option>
        <option value="none">Не начали обучение</option><option value="done">Обязательное пройдено</option></select>
      <span class="note" id="emp-cnt"></span></div>
    <div id="emp-table"></div><div id="emp-detail"></div>`;
  const draw=()=>{
    const q=$('#emp-q').value.trim().toLowerCase(), dep=$('#emp-dep').value, st=$('#emp-st').value;
    const rows=r.people.filter(p=>(!q||`${p.name} ${p.email} ${p.role||''}`.toLowerCase().includes(q))
      &&(!dep||empDep(p)===dep)
      &&(!st||(st==='over'?p.overdue>0:st==='none'?(p.completed===0&&p.pct===0):(p.mandatory>0&&p.completed===p.mandatory))));
    $('#emp-cnt').textContent=`Показано ${rows.length} из ${r.people.length}`;
    $('#emp-table').innerHTML=rows.length?`<div class="tblwrap"><table>
      <thead><tr><th>Сотрудник</th><th>Должность</th><th>Подразделение</th><th>Прогресс</th>
        <th>Просрочено</th><th>Ближайший срок</th><th>Прирост</th><th>Серт.</th><th></th></tr></thead>
      <tbody>${rows.map(p=>`<tr>
        <td><b>${esc(p.name)}</b><div class="note">${esc(p.email)}</div></td>
        <td class="note">${esc(p.role||'—')}</td><td class="note">${esc(p.department||'—')}</td>
        <td class="num">${p.completed} / ${p.mandatory} <span class="note">(${p.pct}%)</span></td>
        <td class="num">${p.overdue?`<span class="chip crit">${p.overdue}</span>`:'—'}</td>
        <td class="num">${p.nearest_due?dmy(p.nearest_due):'—'}</td>
        <td class="num">${deltaHtml(p.avg_delta)}</td>
        <td class="num">${p.certificates}</td>
        <td><button class="btn sm" data-emp="${p.id}">Курсы</button></td></tr>`).join('')}</tbody></table></div>`
      :'<div class="panel panel-pad"><p class="note">По этим условиям сотрудников нет.</p></div>';
    $$('[data-emp]').forEach(b=>b.onclick=()=>showEmp(+b.dataset.emp));
  };
  ['input','change'].forEach(ev=>['#emp-q','#emp-dep','#emp-st'].forEach(s=>$(s).addEventListener(ev,draw)));
  draw(); wireCsv('/api/org/report.csv');
  if(EMP_FOCUS){ const id=EMP_FOCUS; EMP_FOCUS=null; showEmp(id); }
}
function showEmp(id,msg){
  const p=ORG.people.find(x=>x.id===id); if(!p) return;
  $('#emp-detail').innerHTML=`<div class="panel panel-pad" style="margin-top:18px">
    <div class="row" style="justify-content:space-between"><div><div class="eyebrow">Отчёт по сотруднику</div>
      <h3 style="margin-top:6px;font-size:17px">${esc(p.name)}</h3>
      <p class="note">${esc(p.role||'—')}${p.department?` · ${esc(p.department)}`:''}</p></div>
      <div class="row"><select id="asg-course" class="mini">${C.courses.filter(isPub).map(c=>`<option value="${c.code}">${esc(c.title)}</option>`).join('')}</select>
      <button class="btn sm primary" id="btn-assign" data-user="${p.id}">Назначить курс</button></div></div>
    <p class="${msg?'okmsg':'note'}" style="margin-top:8px">${msg?esc(msg):'Обязательный курс, срок 30 дней. Другой тип и срок, а также несколько сотрудников сразу — в разделе «Назначение обучения».'}</p>
    <div class="tblwrap" style="margin-top:14px"><table>
      <thead><tr><th>Курс</th><th>Тип</th><th>Статус</th><th>Срок</th><th>Результат</th><th>Прирост</th><th>Сертификат</th></tr></thead>
      <tbody>${p.courses.map(c=>`<tr><td>${esc(c.title)}</td><td class="note">${c.kind||'—'}</td>
        <td>${stateChip(c.status)}</td><td class="num">${c.due?dmy(c.due):'—'}</td>
        <td class="num">${c.last_pct!==null?c.last_pct+'%':'—'}</td>
        <td class="num">${deltaHtml(c.delta)}</td>
        <td class="note">${c.certificate?esc(c.certificate.code):'—'}</td></tr>`).join('')}</tbody></table></div></div>`;
  $('#btn-assign').onclick=async()=>{
    try{ const a=await api('/api/org/assign',{user_id:id,course:$('#asg-course').value,kind:'mandatory',due_days:30});
      await getOrg(true); showEmp(id,`Курс назначен, срок до ${dmy(a.due)}`); }
    catch(e){ alert(e.message); }
  };
  document.getElementById('emp-detail').scrollIntoView({behavior:'smooth'});
}

function viewAnalytics(){
  if(!isOrg()) AN_TAB='region'; else if(!isReg()) AN_TAB='org';
  const region=AN_TAB==='region';
  return hdr('Аналитика',region?'Обучение по области':'Аналитика обучения организации',
    region?'Свод по всем организациям области: где обучение идёт, где стоит и по каким курсам провал общий.'
          :'Где обучение идёт хорошо, а где отстаёт: подразделения, курсы и прирост результатов после корректирующих действий.',
    `<div class="row">${isOrg()&&isReg()?`<div class="seg" role="group" aria-label="Уровень аналитики">
        <button data-an="org" aria-pressed="${!region}">Организация</button><button data-an="region" aria-pressed="${region}">Область</button></div>`:''}
      ${region?`<button class="btn sm" id="btn-region-csv">${ico('file-text')}Выгрузить CSV</button>`:''}</div>`)
    +`<div id="${region?'region-body':'an-body'}"><p class="note">Загружаю…</p></div>`;
}
async function loadAnalytics(){
  $$('[data-an]').forEach(b=>b.onclick=()=>{ AN_TAB=b.dataset.an; render(); });
  if(AN_TAB==='region'){ loadRegion(); return; }
  const el=$('#an-body'); if(!el) return;
  let r; try{ r=await getOrg(true); }catch(e){ orgErr(el,e); return; }
  const t=r.totals, avgD=avgDelta(r), cm={};
  r.people.forEach(p=>p.courses.forEach(c=>{
    const x=cm[c.code]||(cm[c.code]={title:c.title,assigned:0,done:0,over:0});
    x.assigned++; if(c.status==='completed') x.done++; if(c.status==='overdue'||c.status==='repeat_required') x.over++; }));
  const byC=Object.values(cm).map(x=>({...x,pct:Math.round(x.done/x.assigned*100)})).sort((a,b)=>a.pct-b.pct||b.assigned-a.assigned);
  const gain=r.people.filter(p=>p.avg_delta!==null).sort((a,b)=>b.avg_delta-a.avg_delta);
  el.innerHTML=`
    <div class="grid-2">
      <div class="stat"><div class="v">${t.pct}%</div><div class="l">Обязательное обучение пройдено</div>
        <div class="meter" style="margin-top:8px"><i style="width:${t.pct}%"></i></div></div>
      <div class="stat"><div class="v">${t.employees}</div><div class="l">Сотрудников · приступили ${t.started}</div></div>
      <div class="stat"><div class="v" style="color:var(--${t.overdue?'crit':'ink'})">${t.overdue}</div><div class="l">Просрочено</div></div>
      <div class="stat"><div class="v">${t.not_started}</div><div class="l">Не начали обучение</div></div>
      <div class="stat"><div class="v" style="color:var(--${avgD===null||avgD>=0?'good':'crit'})">${avgD===null?'—':(avgD>=0?'+':'')+avgD}</div>
        <div class="l">Средний прирост после корректировки, п.п.</div></div>
    </div>
    <div class="dash-grid" style="margin-top:24px">
      <div class="stack">
        <div class="panel panel-pad"><div class="eyebrow">Курсы с наибольшим отставанием</div>
          ${byC.length?`<div class="tblwrap" style="margin-top:12px"><table><thead><tr><th>Курс</th><th>Назначено</th><th>Пройдено</th><th>Просрочено</th><th>Процент</th></tr></thead>
            <tbody>${byC.slice(0,12).map(c=>`<tr><td>${esc(c.title)}</td><td class="num">${c.assigned}</td><td class="num">${c.done}</td>
              <td class="num">${c.over?`<span class="chip crit">${c.over}</span>`:'—'}</td>
              <td class="num"><span class="chip ${c.pct>=80?'done':(c.pct>=50?'open':'crit')}">${c.pct}%</span></td></tr>`).join('')}</tbody></table></div>`
            :'<p class="note" style="margin-top:8px">Назначенных курсов пока нет.</p>'}</div>
        <div class="panel panel-pad"><div class="eyebrow">Прирост между попытками по сотрудникам</div>
          ${gain.length?`<div class="tblwrap" style="margin-top:12px"><table><thead><tr><th>Сотрудник</th><th>Должность</th><th>Прирост, п.п.</th></tr></thead>
            <tbody>${gain.slice(0,10).map(p=>`<tr><td><b>${esc(p.name)}</b></td><td class="note">${esc(p.role||'—')}</td><td class="num">${deltaHtml(p.avg_delta)}</td></tr>`).join('')}</tbody></table></div>`
            :'<p class="note" style="margin-top:8px">Прирост появится после повторных попыток: нужна минимум одна пересдача.</p>'}</div>
      </div>
      <div class="stack">
        <div class="panel panel-pad"><div class="eyebrow">По подразделениям</div>
          <div class="bars" style="margin-top:14px">${r.by_department.length?r.by_department.map(d=>barRow(d.name,d.pct,`${d.pct}% · ${d.done} из ${d.total}`)).join(''):'<p class="note">Нет данных.</p>'}</div></div>
        <div class="panel panel-pad"><div class="eyebrow">Состав по должностям</div>
          <div class="stack" style="margin-top:12px;gap:8px">${r.by_role.map(x=>`<div class="row" style="justify-content:space-between"><span>${esc(x.role)}</span><b>${x.count}</b></div>`).join('')}</div></div>
      </div>
    </div>`;
}

function viewAssign(){
  return hdr('Назначение обучения','Назначить курс сотрудникам',
    'Выберите сотрудников, курс, тип назначения и срок. Автоматические назначения по должности настраиваются в разделе «Управление контентом».')
    +'<div id="asg-body"><p class="note">Загружаю…</p></div>';
}
async function loadAssign(){
  const el=$('#asg-body'); if(!el) return;
  let r; try{ r=await getOrg(true); }catch(e){ orgErr(el,e); return; }
  const deps=[...new Set(r.people.map(empDep))].sort();
  const dirs=C.directions.filter(d=>pubCourses(d.code).length);
  el.innerHTML=`<div class="dash-grid">
    <div class="panel panel-pad"><div class="eyebrow">Сотрудники</div>
      <div class="toolbar" style="margin-top:12px">
        <input class="mini grow" id="pk-q" type="search" placeholder="Поиск по ФИО или должности" aria-label="Поиск сотрудника">
        <select class="mini" id="pk-dep" aria-label="Подразделение"><option value="">Все подразделения</option>${deps.map(d=>`<option value="${esc(d)}">${esc(d)}</option>`).join('')}</select>
        <label class="row" style="gap:6px"><input type="checkbox" id="pk-all"> выбрать показанных</label></div>
      <div class="picklist" id="pick"></div>
      <p class="note" id="pk-cnt" style="margin-top:8px"></p></div>
    <div class="panel panel-pad"><div class="eyebrow">Параметры назначения</div>
      <div class="fgrid" style="margin-top:12px;grid-template-columns:1fr">
        <label>Курс<select id="asg-c">${dirs.map(d=>`<optgroup label="${esc(d.title)}">${pubCourses(d.code).map(c=>`<option value="${c.code}">${esc(c.title)}</option>`).join('')}</optgroup>`).join('')}</select></label>
        <label>Тип назначения<select id="asg-k"><option value="mandatory">Обязательный</option><option value="recommended">Рекомендуемый</option><option value="optional">Дополнительный</option></select></label>
        <label>Срок, дней<input id="asg-d" type="number" min="1" max="365" value="30"></label></div>
      <div class="row" style="margin-top:16px"><button class="btn primary" id="btn-do-assign">${ico('user-plus')}Назначить</button><span class="note" id="asg-sum"></span></div>
      <div id="asg-res" class="stack" style="margin-top:12px;gap:6px"></div></div></div>`;
  const draw=()=>{
    const q=$('#pk-q').value.trim().toLowerCase(), dep=$('#pk-dep').value;
    const rows=r.people.filter(p=>(!q||`${p.name} ${p.role||''}`.toLowerCase().includes(q))&&(!dep||empDep(p)===dep));
    $('#pick').innerHTML=rows.length?rows.map(p=>`<label class="pick"><input type="checkbox" data-u="${p.id}" ${ASG_SEL.has(p.id)?'checked':''}>
      <span><b>${esc(p.name)}</b><small>${esc(p.role||'должность не указана')} · ${esc(empDep(p))}</small></span></label>`).join('')
      :'<p class="sempty">Никого не найдено.</p>';
    $$('[data-u]').forEach(c=>c.onchange=()=>{ c.checked?ASG_SEL.add(+c.dataset.u):ASG_SEL.delete(+c.dataset.u); count(rows); });
    count(rows);
  };
  const count=rows=>{ $('#pk-cnt').textContent=`Выбрано сотрудников: ${ASG_SEL.size}`;
    $('#pk-all').checked=rows.length>0&&rows.every(p=>ASG_SEL.has(p.id)); };
  ['input','change'].forEach(ev=>['#pk-q','#pk-dep'].forEach(s=>$(s).addEventListener(ev,draw)));
  $('#pk-all').onchange=e=>{
    const q=$('#pk-q').value.trim().toLowerCase(), dep=$('#pk-dep').value;
    r.people.filter(p=>(!q||`${p.name} ${p.role||''}`.toLowerCase().includes(q))&&(!dep||empDep(p)===dep))
      .forEach(p=>e.target.checked?ASG_SEL.add(p.id):ASG_SEL.delete(p.id)); draw(); };
  draw();
  $('#btn-do-assign').onclick=async()=>{
    const ids=[...ASG_SEL], res=$('#asg-res'), btn=$('#btn-do-assign');
    if(!ids.length){ $('#asg-sum').textContent='Выберите хотя бы одного сотрудника'; return; }
    btn.disabled=true; res.innerHTML=''; $('#asg-sum').textContent='';
    let ok=0; const bad=[], failedIds=[];
    for(const id of ids){
      const p=r.people.find(x=>x.id===id);
      try{ await api('/api/org/assign',{user_id:id,course:$('#asg-c').value,kind:$('#asg-k').value,due_days:+$('#asg-d').value||30}); ok++; }
      catch(e){ bad.push(`${p?p.name:id}: ${e.message}`); failedIds.push(id); }
    }
    btn.disabled=false; ASG_SEL=new Set(failedIds);
    $('#asg-sum').textContent=`Назначено: ${ok} из ${ids.length}`;
    res.innerHTML=bad.map(b=>`<p class="note" style="color:var(--crit-ink)">${esc(b)}</p>`).join('');
    await getOrg(true); draw();
  };
}

/* ===== сводка управления здравоохранения по области ===== */
async function loadRegion(){
  const el=$('#region-body'); if(!el) return;
  let r; try{ r=await api('/api/region/dashboard'); }catch(e){ el.innerHTML=`<p class="note">${esc(e.message)}</p>`; return; }
  const t=r.totals;
  el.innerHTML=`
    <div class="grid-2">
      <div class="stat"><div class="v">${t.pct}%</div><div class="l">Обязательное обучение по области</div>
        <div class="meter" style="margin-top:8px"><i style="width:${t.pct}%"></i></div></div>
      <div class="stat"><div class="v">${t.orgs}</div><div class="l">Организаций в сводке</div></div>
      <div class="stat"><div class="v">${t.employees}</div><div class="l">Сотрудников обучается</div></div>
      <div class="stat"><div class="v" style="color:var(--${t.overdue?'crit':'ink'})">${t.overdue}</div><div class="l">Просроченных назначений</div></div>
      <div class="stat"><div class="v">${t.not_started}</div><div class="l">Не приступали к обучению</div></div>
      <div class="stat"><div class="v" style="color:var(--${t.avg_delta===null||t.avg_delta>=0?'good':'crit'})">${t.avg_delta===null?'—':(t.avg_delta>=0?'+':'')+t.avg_delta}</div>
        <div class="l">Средний прирост после корректировки, п.п.</div></div>
    </div>
    ${r.by_course.length?`<div class="panel panel-pad"><div class="eyebrow">Курсы с наибольшим отставанием по области</div>
      <p class="note" style="margin-top:6px">Низкий процент сразу во многих организациях — признак системного пробела: тема либо трудная, либо норма изменилась.</p>
      <div class="tblwrap" style="margin-top:12px"><table>
        <thead><tr><th>Курс</th><th>Назначено</th><th>Пройдено</th><th>Процент</th></tr></thead>
        <tbody>${r.by_course.slice(0,8).map(c=>`<tr><td>${esc(c.title)}</td>
          <td class="num">${c.assigned}</td><td class="num">${c.completed}</td>
          <td class="num"><span class="chip ${c.pct>=80?'done':(c.pct>=50?'open':'crit')}">${c.pct}%</span></td></tr>`).join('')}</tbody></table></div></div>`:''}
    <div class="tblwrap" style="margin-top:18px"><table>
      <thead><tr><th>Организация</th><th>Сотрудников</th><th>Не начали</th><th>Прогресс</th>
        <th>Просрочено</th><th>Прирост</th><th>Серт.</th><th>Подписка</th></tr></thead>
      <tbody>${r.organizations.map(o=>`<tr>
        <td><b>${esc(o.name)}</b>${o.bin?`<div class="note">БИН ${esc(o.bin)}</div>`:''}</td>
        <td class="num">${o.employees}</td>
        <td class="num">${o.not_started||'—'}</td>
        <td class="num">${o.completed} / ${o.mandatory} <span class="note">(${o.pct}%)</span></td>
        <td class="num">${o.overdue?`<span class="chip crit">${o.overdue}</span>`:'—'}</td>
        <td class="num">${o.avg_delta===null?'—':`<span class="delta ${o.avg_delta>=0?'up':'down'}">${o.avg_delta>=0?'+':''}${o.avg_delta}</span>`}</td>
        <td class="num">${o.certificates}</td>
        <td class="note">${esc(o.subscription)}${o.sub_active?'':' · <span class="chip crit">не активна</span>'}</td></tr>`).join('')}
      </tbody></table></div>
    ${r.organizations.length?'':'<p class="note" style="margin-top:14px">К области пока не привязана ни одна организация.</p>'}`;
  const csv=$('#btn-region-csv'); if(csv) csv.onclick=()=>location.href='/api/region/report.csv';
}

/* ===== подписка (разделы 10 и 11 ТЗ) ===== */
function viewBilling(){
  return `<div class="hd"><div class="grow"><div class="eyebrow">Подписка и тарифы</div>
      <h2 style="margin-top:6px">Управление подпиской</h2>
      <p class="lead">Выбор тарифа, счета, продление и лицензии. Онлайн-оплата подключается после договора эквайринга — сейчас работает выставление счёта и активация после подтверждения оплаты.</p>
    </div><button class="btn" data-go="chief">${ico('arrow-left')}В кабинет</button></div>
    <div id="bill-body"><p class="note">Загружаю…</p></div>`;
}
async function loadBilling(){
  const el=$('#bill-body'); if(!el) return;
  let r; try{ r=await api('/api/org/subscription'); }catch(e){ el.innerHTML=`<p class="note">${esc(e.message)}</p>`; return; }
  const s=r.subscription;
  el.innerHTML=`
    <div class="grid-2">
      <div class="stat"><div class="v" style="font-size:22px">${esc(s.title)}</div><div class="l">Текущий тариф</div></div>
      <div class="stat"><div class="v">${s.used}${s.limit===null?'':' / '+s.limit}</div><div class="l">Занято мест</div></div>
      <div class="stat"><div class="v" style="font-size:22px">${s.valid_until?dmy(s.valid_until):'—'}</div><div class="l">Действует до</div></div>
      <div class="stat"><div class="v" style="color:var(--${s.active?'good':'crit'});font-size:22px">${s.active?'активна':'не активна'}</div><div class="l">Состояние</div></div>
    </div>
    <div class="block"><h3 class="bh">Тарифы</h3><div class="dirgrid">${r.tariffs.map(t=>`
      <div class="panel panel-pad tariff${s.tariff===t.code?' cur':''}">
        <div class="row" style="justify-content:space-between"><b>${esc(t.title)}</b>
          ${s.tariff===t.code?'<span class="chip done">текущий</span>':''}</div>
        <div class="price">${t.price_month.toLocaleString('ru-RU')} ₸<span>/мес</span></div>
        <p class="note" style="margin-top:6px">${esc(t.descr||'')}</p>
        <p class="note" style="margin-top:6px;color:var(--ink-3)">${t.max_users===null?'Без ограничения пользователей':`До ${t.max_users} пользователей`}</p>
        <div class="row" style="margin-top:12px"><select class="mini" id="mon-${t.code}">
            <option value="12">12 мес</option><option value="6">6 мес</option><option value="1">1 мес</option></select>
          <button class="btn sm primary" data-inv="${t.code}">Выставить счёт</button></div>
      </div>`).join('')}</div></div>
    ${!s.trial?`<div class="panel panel-pad"><div class="eyebrow">Настройки подписки</div>
      <div class="row" style="margin-top:12px;gap:12px">
        <label class="row" style="gap:7px"><input type="checkbox" id="auto" ${s.auto_renew?'checked':''}> Автопродление</label>
        <label class="row" style="gap:7px">Доп. лицензии <input type="number" id="extra" min="0" value="0" class="mini" style="width:80px"></label>
        <button class="btn sm" id="btn-subsave">Сохранить</button>
        <button class="btn sm" id="btn-suspend">${s.status==='suspended'?'Возобновить':'Приостановить'}</button>
      </div></div>`:''}
    <div class="block"><h3 class="bh">Счета</h3>
      ${r.invoices.length?`<div class="tblwrap"><table>
        <thead><tr><th>Номер</th><th>Тариф</th><th>Период</th><th>Сумма</th><th>Статус</th><th></th></tr></thead>
        <tbody>${r.invoices.map(i=>`<tr><td class="num">${esc(i.number)}</td><td class="note">${esc(i.tariff_code)}</td>
          <td class="num">${i.period_months} мес</td><td class="num">${i.amount.toLocaleString('ru-RU')} ₸</td>
          <td>${i.status==='paid'?'<span class="chip done">оплачен</span>':'<span class="chip warn">выставлен</span>'}</td>
          <td>${i.status==='paid'?'':`<button class="btn sm" data-pay="${esc(i.number)}">Подтвердить оплату</button>`}</td></tr>`).join('')}</tbody></table></div>`
        :'<div class="panel panel-pad"><p class="note">Счетов пока нет.</p></div>'}</div>`;
  $$('[data-inv]').forEach(b=>b.onclick=async()=>{
    const t=b.dataset.inv, months=+$(`#mon-${t}`).value;
    const r2=await api('/api/org/subscription/invoice',{tariff:t,months});
    alert(`Счёт ${r2.number} на ${r2.amount.toLocaleString('ru-RU')} ₸ (${r2.months} мес).\n${r2.note}`);
    loadBilling();});
  $$('[data-pay]').forEach(b=>b.onclick=async()=>{
    const r2=await api('/api/org/subscription/activate',{number:b.dataset.pay});
    alert(`Подписка активирована до ${dmy(r2.valid_until)}`); loadBilling();});
  const bs=$('#btn-subsave');
  if(bs) bs.onclick=async()=>{ await api('/api/org/subscription/settings',
    {auto_renew:$('#auto').checked,extra_licenses:+$('#extra').value}); loadBilling(); };
  const bsu=$('#btn-suspend');
  if(bsu) bsu.onclick=async()=>{ await api('/api/org/subscription/settings',
    {suspend:!(s.status==='suspended'),resume:s.status==='suspended'}); loadBilling(); };
}

/* ===== настройки обучения (разделы 8 и 15 ТЗ) ===== */
function viewAdmin(){
  return `<div class="hd"><div class="grow"><div class="eyebrow">Управление контентом</div>
      <h2 style="margin-top:6px">Курсы, траектории, тесты и шкала оценок</h2>
      <p class="lead">Матрица «должность → курсы» задаёт, что назначается автоматически. Параметры тестирования и шкала оценок меняются без изменения кода.</p>
    </div><button class="btn" data-go="chief">${ico('arrow-left')}В кабинет</button></div>
    ${(()=>{ const q=C.lessons.reduce((n,l)=>n+(l.questions||0),0);
      return `<div class="grid-2"><div class="stat"><div class="v">${C.directions.filter(d=>d.published_count).length}</div><div class="l">Направлений с опубликованными темами</div></div>
        <div class="stat"><div class="v">${C.courses.filter(isPub).length}</div><div class="l">Опубликованных курсов</div></div>
        <div class="stat"><div class="v">${C.modules.filter(isPub).length}</div><div class="l">Опубликованных тем-модулей</div></div>
        <div class="stat"><div class="v">${q}</div><div class="l">Вопросов в базе · актов ${Object.keys(C.acts).length}</div></div></div>`; })()}
    <div id="adm-body"><p class="note">Загружаю…</p></div>`;
}
async function loadAdmin(){
  const el=$('#adm-body'); if(!el) return;
  let r; try{ r=await api('/api/admin/matrix'); }catch(e){ el.innerHTML=`<p class="note">${esc(e.message)}</p>`; return; }
  const mk=(role,course)=>r.matrix.find(m=>m.role_code===role&&m.course_code===course);
  const KINDS=[['','—'],['mandatory','Обязательный'],['recommended','Рекомендуемый'],
               ['optional','Дополнительный'],['periodic','Периодический']];
  el.innerHTML=`
    <div class="block"><h3 class="bh">Матрица «должность → курсы»</h3>
      <div class="tblwrap"><table class="matrix"><thead><tr><th>Должность</th>
        ${r.courses.map(c=>`<th title="${esc(c.title)}"><span style="display:block;max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.title)}</span></th>`).join('')}</tr></thead>
        <tbody>${r.roles.map(role=>`<tr><td><b>${esc(role.title)}</b></td>
          ${r.courses.map(c=>{const m=mk(role.code,c.code);
            return `<td><select class="mini mx" data-role="${role.code}" data-course="${c.code}">
              ${KINDS.map(([v,t])=>`<option value="${v}" ${m&&m.kind===v?'selected':(!m&&!v?'selected':'')}>${t}</option>`).join('')}
            </select></td>`;}).join('')}</tr>`).join('')}</tbody></table></div>
      <p class="note" style="margin-top:8px">Изменение применяется сразу и влияет на назначения новых сотрудников.</p></div>
    <div class="block"><h3 class="bh">Параметры тестирования</h3>
      <div class="tblwrap"><table><thead><tr><th>Курс</th><th>Вопросов</th><th>Минут</th><th>Порог, %</th>
        <th>Попыток</th><th>Сертификат, мес</th><th></th></tr></thead>
        <tbody>${r.courses.map(c=>{const e=r.exam.find(x=>x.course_code===c.code)||{q_count:20,time_min:30,pass_pct:80,max_attempts:3,cert_months:12};
          return `<tr><td>${esc(c.title)}</td>
            <td><input class="mini num" type="number" value="${e.q_count}" data-ex="${c.code}" data-f="q_count"></td>
            <td><input class="mini num" type="number" value="${e.time_min}" data-ex="${c.code}" data-f="time_min"></td>
            <td><input class="mini num" type="number" value="${e.pass_pct}" data-ex="${c.code}" data-f="pass_pct"></td>
            <td><input class="mini num" type="number" value="${e.max_attempts}" data-ex="${c.code}" data-f="max_attempts"></td>
            <td><input class="mini num" type="number" value="${e.cert_months||12}" data-ex="${c.code}" data-f="cert_months"></td>
            <td><button class="btn sm" data-savex="${c.code}">Сохранить</button></td></tr>`;}).join('')}</tbody></table></div></div>
    <div class="block"><h3 class="bh">Шкала оценок</h3>
      <div class="panel panel-pad"><div class="stack" id="scale-rows">${r.scale.map((s,i)=>`
        <div class="row" style="gap:10px"><input class="mini num" type="number" value="${s.min_pct}" data-sc="${i}" data-f="min_pct">
          <span class="note">% и выше —</span>
          <input class="mini" value="${esc(s.title)}" data-sc="${i}" data-f="title" style="flex:1">
          <label class="row" style="gap:6px"><input type="checkbox" ${s.passed?'checked':''} data-sc="${i}" data-f="passed"> зачёт</label>
        </div>`).join('')}</div>
        <button class="btn sm primary" id="btn-scale" style="margin-top:12px">Сохранить шкалу</button></div></div>`;
  $$('.mx').forEach(sel=>sel.onchange=async()=>{
    await api('/api/admin/role-course',{role:sel.dataset.role,course:sel.dataset.course,
      kind:sel.value||'optional',due_days:sel.value==='mandatory'?30:null});
  });
  $$('[data-savex]').forEach(b=>b.onclick=async()=>{
    const code=b.dataset.savex, get=f=>+document.querySelector(`[data-ex="${code}"][data-f="${f}"]`).value;
    await api('/api/admin/exam-settings',{course:code,q_count:get('q_count'),time_min:get('time_min'),
      pass_pct:get('pass_pct'),max_attempts:get('max_attempts'),cert_months:get('cert_months')});
    b.textContent='Сохранено'; setTimeout(()=>b.textContent='Сохранить',1500);
    C=await api('/api/content');});
  $('#btn-scale').onclick=async()=>{
    const n=$$('#scale-rows > .row').length, scale=[];
    for(let i=0;i<n;i++){ const g=f=>document.querySelector(`[data-sc="${i}"][data-f="${f}"]`);
      scale.push({min_pct:+g('min_pct').value,title:g('title').value,passed:g('passed').checked}); }
    await api('/api/admin/scale',{scale}); alert('Шкала сохранена');};
}

/* ===== сертификаты ===== */
function viewCerts(){
  const today=new Date().toISOString().slice(0,10), soon=new Date(Date.now()+60*864e5).toISOString().slice(0,10);
  const rows=P.certificates.map(x=>({...x,c:courseById(x.course_code)})).filter(x=>x.c)
    .sort((a,b)=>b.issued_at.localeCompare(a.issued_at));
  const st=x=>x.valid_until<today?['crit','Срок истёк']:x.valid_until<=soon?['warn','Скоро истекает']:['done','Действителен'];
  return hdr('Сертификаты','Мои сертификаты',
    'Сертификаты по курсам, которые вы сдали. Подлинность проверяется по QR-коду или по прямой ссылке без входа в систему.')
    +(rows.length?`<div class="certgrid">${rows.map(x=>{ const [cls,t]=st(x);
      return `<div class="panel panel-pad" style="display:flex;flex-direction:column;gap:12px">
        <div class="row" style="justify-content:space-between;gap:8px"><span class="nicon">${ico('award')}</span><span class="chip ${cls}">${t}</span></div>
        <div><h3 style="font-size:16px">${esc(x.c.title)}</h3>
          <p class="note" style="margin-top:6px">Результат ${x.pct}% · выдан ${dmy(x.issued_at.slice(0,10))} · действителен до ${dmy(x.valid_until)}</p>
          <p class="note" style="margin-top:4px;font-family:var(--mono)">${esc(x.code)}</p></div>
        <div class="row" style="margin-top:auto"><button class="btn sm primary" data-cert="${x.course_code}">Открыть</button>
          <a class="btn sm" href="/verify/${esc(x.code)}" target="_blank" rel="noopener">Проверить ${ico('external-link')}</a></div></div>`;}).join('')}</div>`
    :`<div class="panel panel-pad"><p class="note">Сертификатов пока нет. Они выдаются автоматически после успешной сдачи экзамена по курсу.</p>
      <div class="row" style="margin-top:12px"><button class="btn sm primary" data-go="catalog">Перейти в каталог</button></div></div>`);
}

/* ===== настройки профиля и оформления ===== */
function viewSettings(){
  const u=ME.user;
  return hdr('Настройки','Профиль и оформление','Личные данные, должность и внешний вид платформы.')
    +`<div class="dash-grid"><div class="panel panel-pad"><div class="eyebrow">Профиль</div>
      <div class="fgrid" style="margin-top:14px">
        <label>Фамилия, имя, отчество<input id="s-name" value="${esc(u.full_name)}" autocomplete="name"></label>
        <label>Телефон<input id="s-phone" value="${esc(u.phone||'')}" autocomplete="tel" placeholder="+7 701 000 00 00"></label>
        <label>Подразделение<input id="s-dep" value="${esc(u.department||'')}"></label>
        <label>Должность / специальность<select id="s-role"><option value="${esc(u.role_code||'')}">${esc(u.role||'— не указана —')}</option></select></label>
        <label>E-mail<input value="${esc(u.email||'')}" readonly></label>
        <label>Организация<input value="${esc(u.org||'')}" readonly></label></div>
      <p class="note" style="margin-top:12px">При смене должности программа обучения подбирается по новой должности автоматически.</p>
      <div class="row" style="margin-top:16px"><button class="btn primary" id="btn-profile">Сохранить</button><span class="note" id="s-msg" aria-live="polite"></span></div></div>
      <div class="stack"><div class="panel panel-pad"><div class="eyebrow">Оформление</div>
        <p class="note" style="margin:10px 0 12px">«Авто» повторяет тему вашей системы.</p>${themeSeg()}
        <div class="eyebrow" style="margin-top:20px">Язык интерфейса</div>
        <div style="margin-top:10px">${langSeg()}</div>
        <p class="note" style="margin-top:8px">Перевод на казахский язык проходит проверку. Нормы НПА и тексты уроков пока приводятся на русском языке.</p>
        <label class="row" style="gap:8px;margin-top:16px"><input type="checkbox" id="s-compact" ${document.documentElement.classList.contains('sb-compact')?'checked':''}>
          Компактное боковое меню (только значки)</label></div></div></div>`;
}
async function loadSettings(){
  bindTheme();
  bindLang();
  const cb=$('#s-compact'); if(cb) cb.onchange=()=>$('#btn-compact').click();
  try{ const roles=await api('/api/roles'), sel=$('#s-role'), cur=ME.user.role_code||'';
    if(sel) sel.innerHTML=`<option value="">— не указана —</option>`+roles.map(r=>`<option value="${esc(r.code)}" ${r.code===cur?'selected':''}>${esc(r.title)}</option>`).join('');
  }catch(e){}
  const b=$('#btn-profile');
  if(b) b.onclick=async()=>{
    const msg=$('#s-msg'); msg.textContent='';
    if(!$('#s-name').value.trim()){ msg.textContent='Укажите ФИО'; return; }
    b.disabled=true;
    try{ await api('/api/profile',{full_name:$('#s-name').value.trim(),phone:$('#s-phone').value.trim(),
        department:$('#s-dep').value.trim(),role_code:$('#s-role').value});
      ME=await api('/api/me'); await refresh(); buildShell(); msg.textContent='Сохранено'; msg.className='okmsg';
    }catch(e){ msg.textContent=e.message; msg.className='autherr'; }
    b.disabled=false; };
}

/* ===== помощь ===== */
function viewHelp(){
  const qa=[
    ['Как понять, что мне нужно пройти?','На «Главной» вверху список «Вам необходимо пройти» со сроками. Полная картина по всем курсам, попыткам и сертификатам — в разделе «Моё обучение».'],
    ['Чем отличаются типы курсов?','«Обязательный» и «Периодический» назначаются по должности и имеют срок. «Рекомендуемый» и «Дополнительный» помогают углубиться, но срока не имеют. Курсы и направления с отметкой «Скоро» ещё готовятся.'],
    ['Как проходит экзамен?','Откройте курс и нажмите «Начать экзамен». Число вопросов, время, проходной порог и число попыток указаны на странице курса. После каждого ответа показывается разбор со ссылкой на пункт акта.'],
    ['Что делать, если экзамен не сдан?','Появятся корректирующие действия: повторите темы, где были ошибки, и отметьте их выполненными — после этого откроется пересдача. Прирост между попытками показывает, насколько вы улучшили результат.'],
    ['Раздел «Тестирование» влияет на статусы?','Нет. Это тренировка по любым темам: результат не меняет статусы курсов и не выдаёт сертификатов.'],
    ['Вопрос теста кажется неверным.','После ответа нажмите «Оспорить вопрос». Когда жалоб набирается достаточно, вопрос замораживается до разбора.'],
    ['Как проверить сертификат?','В разделе «Сертификаты» у каждого сертификата есть QR-код и ссылка «Проверить»: страница проверки открывается без входа в систему.'],
    ['Как искать по платформе?','Поле поиска в шапке ищет по курсам, темам и текстам норм. Быстро перейти к нему можно клавишей «/» или сочетанием Ctrl+K.']];
  return hdr('Помощь и поддержка','Как пользоваться платформой','Короткие ответы на частые вопросы. Всё обучение построено на пунктах действующих приказов Минздрава РК.')
    +`<ol class="steps"><li><b>Откройте «Главную»</b><p>Там ваши обязательные курсы, сроки и процент выполнения.</p></li>
      <li><b>Изучите темы курса</b><p>В каждой теме норма приведена дословно, рядом — пояснение «на практике» и ссылка на акт.</p></li>
      <li><b>Сдайте экзамен</b><p>Результат сразу виден, ошибки разобраны по пунктам акта.</p></li>
      <li><b>Получите сертификат</b><p>Он появится в разделе «Сертификаты» и проверяется по QR-коду.</p></li></ol>
    <div class="dash-grid"><div class="stack">${qa.map(([q,a])=>`<details class="panel"><summary class="panel-pad" style="cursor:pointer;font-weight:600">${esc(q)}</summary>
      <p class="note" style="padding:0 24px 20px;font-size:14px;color:var(--ink-2)">${esc(a)}</p></details>`).join('')}</div>
      <div class="stack"><div class="panel panel-pad"><div class="eyebrow">К кому обратиться</div>
        <p style="margin-top:10px;font-size:14.5px">Вопросы по должности, назначенным курсам и доступу решает руководитель вашей организации: он видит сотрудников и назначает обучение.</p>
        <div class="row" style="margin-top:14px"><button class="btn sm" data-go="settings">Проверить мою должность</button></div></div>
        <div class="panel panel-pad"><div class="eyebrow">Нормативная база</div>
          <p style="margin-top:10px;font-size:14.5px">Полный список актов, на которые опираются курсы, и ссылки на тексты в «Әділет».</p>
          <div class="row" style="margin-top:14px"><button class="btn sm" data-go="about">Открыть базу знаний НПА</button></div></div></div></div>`;
}

/* ===== источники ===== */
function viewAbout(){
  return `<div class="hd"><div class="grow"><div class="eyebrow">База знаний НПА</div>
      <h2 style="margin-top:6px">Откуда взят материал</h2>
      <p class="lead">Каждая тема и каждый вопрос привязаны к пункту действующего акта. Тексты получены из ИПС «Әділет».</p></div></div>
    <div class="cgrid">${Object.values(C.acts).map(a=>{
      const n=C.lessons.reduce((s,l)=>s+(l.cards||[]).filter(c=>c.act_code===a.code).length,0);
      return `<div class="panel panel-pad"><div class="row" style="justify-content:space-between;align-items:flex-start">
          <div style="flex:1;min-width:240px"><h3 style="font-size:16px">${esc(a.title)}</h3>
            <p class="note" style="margin-top:6px">№ ${esc(a.num)} от ${esc(a.act_date)}${a.reg?` · рег. № ${esc(a.reg)}`:''}</p></div>
          <div style="text-align:right"><div class="delta">${n}</div><div class="note">норм в курсах</div></div></div>
        ${a.url?`<div class="srcline"><a href="${esc(a.url)}" target="_blank" rel="noopener">Открыть полный текст ${ico('external-link')}</a></div>`:''}</div>`;}).join('')}</div>`;
}

/* ===== просмотрщик презентаций: слайды-картинки, отдаются только после входа ===== */
async function openSlides(deck,title,mid){
  let n;
  try{ n=(await api(`/api/slides/${encodeURIComponent(deck)}`)).count; }
  catch(e){ if(e.message!=='unauth') alert('Презентация недоступна'); return; }
  if(!n){ alert('Презентация недоступна'); return; }
  const prevFocus=document.activeElement;
  let i=1, marked=false, tx=null;
  const url=k=>`/api/slides/${encodeURIComponent(deck)}/${k}`;
  const ov=document.createElement('div');
  ov.className='sv'; ov.setAttribute('role','dialog'); ov.setAttribute('aria-modal','true');
  ov.setAttribute('aria-label',title||'Презентация');
  ov.innerHTML=`<div class="sv-bar"><div class="sv-t">${esc(title||'Презентация')}</div>
      <div class="sv-ctl"><span class="sv-n" aria-live="polite"></span>
        <button class="btn sm" data-sv="fs" type="button">На весь экран</button>
        <button class="btn sm" data-sv="x" type="button">Закрыть</button></div></div>
    <div class="sv-stage">
      <button class="sv-nav" data-sv="prev" type="button" aria-label="Предыдущий слайд">‹</button>
      <img class="sv-img" draggable="false" alt="">
      <button class="sv-nav" data-sv="next" type="button" aria-label="Следующий слайд">›</button></div>
    <div class="sv-prog"><span></span></div>`;
  document.body.appendChild(ov);
  document.body.classList.add('sv-lock');
  const img=ov.querySelector('.sv-img'), cnt=ov.querySelector('.sv-n'), bar=ov.querySelector('.sv-prog span');
  const prev=ov.querySelector('[data-sv=prev]'), next=ov.querySelector('[data-sv=next]');
  const cache={};
  const preload=k=>{ if(k>=1&&k<=n&&!cache[k]){ const im=new Image(); im.src=url(k); cache[k]=im; } };
  function show(k){
    i=Math.min(n,Math.max(1,k));
    img.src=url(i); img.alt=`Слайд ${i} из ${n}`;
    cnt.textContent=`${i} / ${n}`; bar.style.width=(i/n*100)+'%';
    prev.disabled=i===1; next.disabled=i===n;
    preload(i+1); preload(i-1);
    if(i===n&&!marked&&mid){ marked=true; api(`/api/material/${mid}/viewed`,{}).catch(()=>{}); }
  }
  let closing=false;
  // закрытие пользователем идёт через историю, чтобы шаг просмотрщика не оставался в ней лишним
  function uiClose(){ if(closing) return; closing=true;
    if(history.state&&history.state.sv) history.back(); else close(); }
  function close(){
    SV=null; closing=true;
    document.removeEventListener('keydown',onKey,true);
    if(document.fullscreenElement) document.exitFullscreen().catch(()=>{});
    ov.remove(); document.body.classList.remove('sv-lock');
    if(prevFocus&&prevFocus.focus) prevFocus.focus();
  }
  function onKey(e){
    if(e.key==='Escape'){ e.preventDefault(); uiClose(); }
    else if(e.key==='ArrowRight'||e.key==='PageDown'){ e.preventDefault(); show(i+1); }
    else if(e.key==='ArrowLeft'||e.key==='PageUp'){ e.preventDefault(); show(i-1); }
    else if(e.key==='Home'){ e.preventDefault(); show(1); }
    else if(e.key==='End'){ e.preventDefault(); show(n); }
    else if(e.key==='Tab'){   // фокус не уходит за пределы окна просмотра
      const f=[...ov.querySelectorAll('button:not(:disabled)')];
      if(!f.length) return;
      const a=document.activeElement, first=f[0], last=f[f.length-1];
      if(e.shiftKey&&a===first){ e.preventDefault(); last.focus(); }
      else if(!e.shiftKey&&a===last){ e.preventDefault(); first.focus(); }
      else if(!ov.contains(a)){ e.preventDefault(); first.focus(); }
    }
  }
  document.addEventListener('keydown',onKey,true);
  prev.onclick=()=>show(i-1); next.onclick=()=>show(i+1);
  ov.querySelector('[data-sv=x]').onclick=uiClose;
  history.pushState({...(history.state||{}),sv:1},'');   // «Назад» закроет презентацию, а не уйдёт со страницы
  SV=close;
  ov.querySelector('[data-sv=fs]').onclick=()=>{
    if(document.fullscreenElement) document.exitFullscreen().catch(()=>{});
    else if(ov.requestFullscreen) ov.requestFullscreen().catch(()=>{}); };
  // без меню «сохранить картинку» и перетаскивания; свайп на телефоне
  ov.addEventListener('contextmenu',e=>{ if(e.target===img) e.preventDefault(); });
  img.addEventListener('dragstart',e=>e.preventDefault());
  ov.addEventListener('touchstart',e=>{ tx=e.touches[0].clientX; },{passive:true});
  ov.addEventListener('touchend',e=>{ if(tx===null) return;
    const dx=e.changedTouches[0].clientX-tx; tx=null;
    if(Math.abs(dx)>50) show(dx<0?i+1:i-1); },{passive:true});
  show(1);
  next.focus();
}

/* ===== связывание ===== */
function bind(){
  $$('[data-dir]').forEach(b=>b.onclick=()=>go({name:'direction',dir:b.dataset.dir}));
  $$('[data-course]').forEach(b=>{ if(b.id==='btn-exam')return;
    b.onclick=()=>go({name:'course',course:b.dataset.course}); });
  $$('[data-lesson]').forEach(b=>{ if(b.id==='btn-read')return;
    b.onclick=()=>go({name:'lesson',lesson:b.dataset.lesson}); });
  $$('[data-cert]').forEach(b=>b.onclick=()=>go({name:'cert',course:b.dataset.cert}));
  $$('[data-go]').forEach(b=>b.onclick=()=>go({name:b.dataset.go}));
  $$('[data-fav]').forEach(b=>b.onclick=async e=>{
    e.stopPropagation();
    const [kind,ref]=b.dataset.fav.split(':');
    await api('/api/favorites/toggle',{kind,ref}); await refresh(); render();});
  $$('[data-slides]').forEach(b=>b.onclick=()=>openSlides(b.dataset.slides,b.dataset.stitle,b.dataset.mid));
  const be=$('#btn-exam'); if(be) be.onclick=()=>startExam(be.dataset.course);
  const br=$('#btn-read');
  if(br) br.onclick=async()=>{ await api(`/api/lesson/${br.dataset.lesson}/read`,{}); await refresh(); render(); };
  $$('[data-cadone]').forEach(b=>b.onclick=async()=>{
    await api('/api/corrective/done',{course:b.dataset.course,lesson:b.dataset.cadone});
    await refresh(); render();});
  const bd=$('#btn-drill'); if(bd) bd.onclick=startDrill;
  const dd=$('#d-dir');
  if(dd) dd.onchange=()=>{ const cs=dd.value?pubCourses(dd.value):[];
    $('#d-course').innerHTML='<option value="">Все курсы направления</option>'+
      cs.map(c=>`<option value="${c.code}">${esc(c.title)}</option>`).join('');};
  const ra=$('#btn-readall');
  if(ra) ra.onclick=async()=>{ await api('/api/notifications/read',{}); await refresh(); render(); };
  if(VIEW.name==='results'&&$('#res-box')&&$('#res-box').dataset.loaded!=='1') loadResults();   // loadResults ставит loaded=1 до bind(), иначе вызовы зациклятся
  if(VIEW.name==='chief') loadChief();
  if(VIEW.name==='employees') loadEmployees();
  if(VIEW.name==='analytics'||VIEW.name==='region') loadAnalytics();
  if(VIEW.name==='assign') loadAssign();
  if(VIEW.name==='settings') loadSettings();
  if(VIEW.name==='billing') loadBilling();
  if(VIEW.name==='admin') loadAdmin();
}

/* ===== старт ===== */
initShell();
boot();
