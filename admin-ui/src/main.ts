// Simple admin UI for editing JSON/JSONC config files. Runs on both login.html and index.html.
const PATHWAY_FILES = [
  '../AcademicStandingPathway.jsonc',
  '../CPA_WSB_Pathways.json',
  '../SenseOfBelongingPathway.jsonc'
];
const ADVISING_CONFIG_URL = 'advisingSession.json'; // relative to /admin-ui/

function qs<T extends HTMLElement>(sel: string) { return document.querySelector(sel) as T | null }

function parseJsonc(text: string) {
  // remove // line comments
  const withoutLine = text.replace(/\/\/.*$/gm, '');
  // remove /* */ comments
  const withoutBlock = withoutLine.replace(/\/\*[\s\S]*?\*\//g, '');
  return JSON.parse(withoutBlock);
}

function download(filename: string, content: string) {
  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}

// Small toast helper for save confirmation
function showToast(message: string, timeout = 2500) {
  const toast = document.createElement('div');
  toast.className = 'aps-toast';
  toast.textContent = message;
  document.body.appendChild(toast);
  // force reflow for animation
  // eslint-disable-next-line @typescript-eslint/no-unused-expressions
  toast.offsetHeight;
  toast.classList.add('aps-toast--visible');
  setTimeout(()=>{
    toast.classList.remove('aps-toast--visible');
    setTimeout(()=> toast.remove(), 300);
  }, timeout);
}

function deepClone<T>(v: T): T { return JSON.parse(JSON.stringify(v)) }

// helpers to set/get by path
function setAtPath(obj: any, path: string[], value: any) {
  let cur = obj; for (let i = 0; i < path.length - 1; i++) { cur = cur[path[i]] = cur[path[i]] ?? {} }
  cur[path[path.length - 1]] = value;
}

function getAtPath(obj: any, path: string[]) {
  return path.reduce((acc, k) => acc && acc[k], obj);
}

// Renderers
function renderObject(obj: any, container: HTMLElement, path: string[], onChange: ()=>void) {
  container.innerHTML = '';
  for (const key of Object.keys(obj)) {
    const val = obj[key];
    const row = document.createElement('div'); row.className = 'keyRow';
    const label = document.createElement('label'); label.textContent = key;
    const inputWrap = document.createElement('div'); inputWrap.className = 'kvInput';
    if (val === null) {
      const inp = document.createElement('fluent-text-field') as any; inp.setAttribute('disabled',''); inp.value = 'null'; inputWrap.appendChild(inp);
    } else if (Array.isArray(val)) {
      const ta = document.createElement('fluent-text-area') as any; ta.value = JSON.stringify(val, null, 2);
      ta.addEventListener('change', ()=>{
        try { setAtPath(currentData, [...path, key], JSON.parse(ta.value)); onChange(); } catch(e){ alert('Invalid JSON array') }
      });
      inputWrap.appendChild(ta);
    } else if (typeof val === 'object') {
      // Special handling for pathway outcome influencers to make them more readable
      if (key.startsWith('outcomeInfluencer_')) {
        const card = document.createElement('div');
        card.className = 'outcome-influencer-card';
        
        // Title bar
        const titleBar = document.createElement('div');
        titleBar.className = 'outcome-influencer-header';
        const title = document.createElement('h3');
        title.textContent = val.title || 'Untitled Influencer';
        titleBar.appendChild(title);
        
        // Content area
        const content = document.createElement('div');
        content.className = 'outcome-influencer-content';
        renderObject(val, content, [...path, key], onChange);
        
        card.appendChild(titleBar);
        card.appendChild(content);
        inputWrap.appendChild(card);
      } else if (key === 'challenges') {
        // Special handling for challenges to show them as a list
        const section = document.createElement('div');
        section.className = 'challenges-section';
        const title = document.createElement('h4');
        title.textContent = 'Challenges & Mitigations';
        title.className = 'challenges-title';
        section.appendChild(title);
        
        // Render each challenge more cleanly
        const list = document.createElement('div');
        list.className = 'challenges-list';
        Object.entries(val).forEach(([cKey, cVal]: [string, any]) => {
          const challenge = document.createElement('div');
          challenge.className = 'challenge-item';
          renderObject(cVal, challenge, [...path, key, cKey], onChange);
          list.appendChild(challenge);
        });
        section.appendChild(list);
        inputWrap.appendChild(section);
      } else {
        // Default object rendering
        const details = document.createElement('details');
        const summ = document.createElement('summary'); 
        summ.textContent = `${key.replace(/_/g, ' ')} (object)`;
        details.appendChild(summ);
        const inner = document.createElement('div'); 
        inner.style.paddingLeft = '12px';
        details.appendChild(inner);
        renderObject(val, inner, [...path, key], onChange);
        inputWrap.appendChild(details);
      }
    } else if (typeof val === 'boolean') {
      const cb = document.createElement('fluent-checkbox'); (cb as any).checked = !!val;
      cb.addEventListener('change', ()=>{ setAtPath(currentData, [...path, key], (cb as any).checked); onChange(); });
      inputWrap.appendChild(cb);
    } else if (typeof val === 'number') {
      const num = document.createElement('fluent-text-field') as any; num.type = 'number'; num.value = String(val);
      num.addEventListener('input', ()=>{ const n = Number(num.value); setAtPath(currentData, [...path, key], isNaN(n) ? 0 : n); onChange(); });
      inputWrap.appendChild(num);
    } else { // string
      const strVal = String(val);
      // If the string is long or contains newlines, prefer a text area so it's readable/editable
      const useTextArea = strVal.includes('\n') || strVal.length > 120;
      if (useTextArea) {
        const ta = document.createElement('fluent-text-area') as any;
        ta.value = strVal;
        ta.style.minHeight = '220px';
        ta.addEventListener('input', ()=>{ setAtPath(currentData, [...path, key], ta.value); onChange(); });
        inputWrap.appendChild(ta);
      } else {
        const txt = document.createElement('fluent-text-field') as any; txt.value = strVal;
        txt.addEventListener('input', ()=>{ setAtPath(currentData, [...path, key], txt.value); onChange(); });
        inputWrap.appendChild(txt);
      }
    }

    row.appendChild(label); row.appendChild(inputWrap);
    container.appendChild(row);
  }
}

let originalData: any = null;
let currentData: any = null;
let currentFilename = '';
let currentMode: 'advising' | 'pathway' = 'pathway';

async function fetchAndLoad(url: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch ${url}`);
  const text = await res.text();
  const parsed = parseJsonc(text);
  originalData = deepClone(parsed);
  currentData = deepClone(parsed);
}

function renderEditor() {
  const editor = qs<HTMLDivElement>('#editor')!;
  if (!currentData) { editor.innerHTML = '<p class="small">No file loaded</p>'; return }

  if (currentMode === 'pathway') {
    renderObject(currentData, editor, [], ()=>{});
    return;
  }

  // custom rendering for advising session (tone sliders, kb upload, template)
  editor.innerHTML = '';
  const adv = currentData;
  // Tone dials
  const toneWrap = document.createElement('div');
  toneWrap.innerHTML = '<h3>AI Advisor Tone</h3>';
  const tones = ['nurturing','motivational','professional'];
  tones.forEach(t => {
    const row = document.createElement('div'); row.className = 'keyRow';
    const lbl = document.createElement('label'); lbl.textContent = t;
    const inputWrap = document.createElement('div'); inputWrap.className = 'kvInput';
    const slider = document.createElement('fluent-slider') as any;
    slider.min = 0; slider.max = 10; slider.value = Number((adv.advisorTone && adv.advisorTone[t]) ?? 5);
    slider.style.width = '90%';
    const valspan = document.createElement('span'); valspan.style.marginLeft = '8px'; valspan.textContent = String(slider.value);
    slider.addEventListener('input', ()=>{
      valspan.textContent = String(slider.value);
      setAtPath(currentData, ['advisorTone', t], Number(slider.value));
    });
    inputWrap.appendChild(slider); inputWrap.appendChild(valspan);
    row.appendChild(lbl); row.appendChild(inputWrap);
    toneWrap.appendChild(row);
  });
  editor.appendChild(toneWrap);

  // Knowledge base (mock upload list)
  const kbWrap = document.createElement('div'); kbWrap.style.marginTop = '12px';
  kbWrap.innerHTML = '<h3>Knowledge Base (mock)</h3>';
  const kbList = document.createElement('ul');
  (adv.knowledgeBase || []).forEach((item:string)=>{
    const li = document.createElement('li'); li.textContent = item; kbList.appendChild(li);
  });
  kbWrap.appendChild(kbList);
  const upload = document.createElement('input'); upload.type = 'file'; upload.multiple = true; upload.style.display = 'none';
  upload.addEventListener('change', ()=>{
    if (!upload.files) return;
    for (const f of Array.from(upload.files)) {
      (currentData.knowledgeBase = currentData.knowledgeBase || []).push(f.name);
    }
    renderEditor();
  });
  kbWrap.appendChild(upload);
  const uploadBtn = document.createElement('fluent-button') as any; uploadBtn.textContent = 'Upload documents';
  uploadBtn.addEventListener('click', ()=> upload.click());
  kbWrap.appendChild(uploadBtn);
  editor.appendChild(kbWrap);

  // Conversation template
  const convWrap = document.createElement('div'); convWrap.style.marginTop = '12px';
  convWrap.innerHTML = '<h3>Conversation Template</h3>';
  const ta = document.createElement('fluent-text-area') as any; ta.value = adv.conversationTemplate ?? '';
  ta.addEventListener('input', ()=>{ setAtPath(currentData, ['conversationTemplate'], ta.value); });
  convWrap.appendChild(ta);
  editor.appendChild(convWrap);
}

// Page-specific boot
function bootLogin() {
  const form = qs<HTMLFormElement>('#loginForm')!;
  form.addEventListener('submit', (e)=>{
    e.preventDefault();
    const user = (qs<HTMLInputElement>('#username')!).value;
    sessionStorage.setItem('aps_user', user);
    window.location.href = '/admin-ui/index.html';
  });
  // Fluent button doesn't implicitly submit forms in all browsers; wire click to submit
  const signBtn = qs<HTMLElement>('#signInBtn');
  if (signBtn) signBtn.addEventListener('click', ()=> form.requestSubmit());
}

function showMode(mode: 'advising'|'pathway'){
  currentMode = mode;
  const advC = qs<HTMLDivElement>('#advisingControls')!; const pathC = qs<HTMLDivElement>('#pathwayControls')!;
  const advBtn = qs<HTMLElement>('#modeAdvising')!; const pathBtn = qs<HTMLElement>('#modePathway')!;
  if (mode === 'advising') {
    advC.style.display = 'block'; pathC.style.display = 'none';
    // highlight advising button
    advBtn.setAttribute('appearance','accent'); pathBtn.removeAttribute('appearance');
  } else {
    advC.style.display = 'none'; pathC.style.display = 'block';
    // highlight pathway button
    pathBtn.setAttribute('appearance','accent'); advBtn.removeAttribute('appearance');
  }
}

async function bootApp() {
  // require login
  const user = sessionStorage.getItem('aps_user');
  if (!user) { window.location.href = '/admin-ui/login.html'; return }
  const userPanel = qs<HTMLDivElement>('#userPanel')!; userPanel.textContent = `Signed in as ${user}`;

  const fileSelect = qs<HTMLSelectElement>('#fileSelect')!;
  PATHWAY_FILES.forEach(f=>{
    const opt = document.createElement('option'); opt.value = f; opt.textContent = f.replace(/^\.\.\//, ''); fileSelect.appendChild(opt);
  });

  qs<HTMLButtonElement>('#loadBtn')!.addEventListener('click', async ()=>{
    const url = fileSelect.value; try { await fetchAndLoad(url); currentFilename = url.split('/').pop() || 'config.json'; showMode('pathway'); renderEditor(); } catch(e:any){ alert(e.message) }
  });

  qs<HTMLButtonElement>('#logoutBtn')!.addEventListener('click', ()=>{ sessionStorage.removeItem('aps_user'); window.location.href = '/admin-ui/login.html' });
  // Save changes button (visible at bottom of editor)
  qs<HTMLButtonElement>('#saveChangesBtn')!.addEventListener('click', ()=>{
    if (!currentData) return alert('Load a file first');
    const fname = currentMode === 'advising' ? 'advisingSession.json' : currentFilename;
    // download the edited JSON as a file
    download(fname, JSON.stringify(currentData, null, 2));
    showToast('Saved — download started');
  });

  // mode buttons
  qs<HTMLButtonElement>('#modeAdvising')!.addEventListener('click', async ()=>{
    showMode('advising');
    try { await fetchAndLoad(ADVISING_CONFIG_URL); currentFilename = 'advisingSession.json'; renderEditor(); } catch(e:any){ alert(e.message) }
  });
  qs<HTMLButtonElement>('#modePathway')!.addEventListener('click', ()=>{ showMode('pathway'); if (PATHWAY_FILES.length) { fileSelect.selectedIndex = 0; } });

  // auto-load first pathway
  if (PATHWAY_FILES.length) { fileSelect.selectedIndex = 0; qs<HTMLButtonElement>('#loadBtn')!.click(); }
}

// entry
if (document.querySelector('#loginForm')) bootLogin();
if (document.querySelector('#fileSelect') || document.querySelector('#modeAdvising')) bootApp();

export {};
