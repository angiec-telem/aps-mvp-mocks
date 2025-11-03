// Compiled JS for the admin UI. This file is included directly by the HTML so you can run without building.
const PATHWAY_FILES = [
    '../AcademicStandingPathway.jsonc',
    '../SenseOfBelongingPathway.jsonc'
];
const ADVISING_CONFIG_URL = 'advisingSession.json';
function qs(sel) { return document.querySelector(sel); }
function parseJsonc(text) {
    const withoutLine = text.replace(/\/\/.*$/gm, '');
    const withoutBlock = withoutLine.replace(/\/\*[\s\S]*?\*\//g, '');
    return JSON.parse(withoutBlock);
}
function download(filename, content) {
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
}

// Small toast helper for save confirmation
function showToast(message, timeout = 2500) {
    const toast = document.createElement('div');
    toast.className = 'aps-toast';
    toast.textContent = message;
    document.body.appendChild(toast);
    toast.offsetHeight;
    toast.classList.add('aps-toast--visible');
    setTimeout(()=>{
        toast.classList.remove('aps-toast--visible');
        setTimeout(()=> toast.remove(), 300);
    }, timeout);
}
function deepClone(v) { return JSON.parse(JSON.stringify(v)); }
function setAtPath(obj, path, value) {
    let cur = obj; for (let i = 0; i < path.length - 1; i++) { cur = cur[path[i]] = cur[path[i]] ?? {}; }
    cur[path[path.length - 1]] = value;
}
function getAtPath(obj, path) {
    return path.reduce((acc, k) => acc && acc[k], obj);
}
function renderObject(obj, container, path, onChange) {
    container.innerHTML = '';
    for (const key of Object.keys(obj)) {
        const val = obj[key];
        const row = document.createElement('div'); row.className = 'keyRow';
        const label = document.createElement('label'); label.textContent = key;
        const inputWrap = document.createElement('div'); inputWrap.className = 'kvInput';
        if (val === null) {
            const inp = document.createElement('fluent-text-field'); inp.setAttribute('disabled', ''); inp.value = 'null'; inputWrap.appendChild(inp);
        }
        else if (Array.isArray(val)) {
            const ta = document.createElement('fluent-text-area'); ta.value = JSON.stringify(val, null, 2);
            ta.addEventListener('change', ()=>{
                try { setAtPath(currentData, [...path, key], JSON.parse(ta.value)); onChange(); } catch (e) { alert('Invalid JSON array'); }
            });
            inputWrap.appendChild(ta);
        }
        else if (typeof val === 'object') {
            const details = document.createElement('details');
            const summ = document.createElement('summary'); summ.textContent = `${key} (object)`;
            details.appendChild(summ);
            const inner = document.createElement('div'); inner.style.paddingLeft = '12px';
            details.appendChild(inner);
            renderObject(val, inner, [...path, key], onChange);
            inputWrap.appendChild(details);
        }
        else if (typeof val === 'boolean') {
            const cb = document.createElement('fluent-checkbox'); cb.checked = val;
            cb.addEventListener('change', ()=>{ setAtPath(currentData, [...path, key], cb.checked); onChange(); });
            inputWrap.appendChild(cb);
        }
        else if (typeof val === 'number') {
            const num = document.createElement('fluent-text-field'); num.type = 'number'; num.value = String(val);
            num.addEventListener('input', ()=>{ const n = Number(num.value); setAtPath(currentData, [...path, key], isNaN(n) ? 0 : n); onChange(); });
            inputWrap.appendChild(num);
        }
        else {
            const txt = document.createElement('fluent-text-field'); txt.value = String(val);
            txt.addEventListener('input', ()=>{ setAtPath(currentData, [...path, key], txt.value); onChange(); });
            inputWrap.appendChild(txt);
        }
        row.appendChild(label); row.appendChild(inputWrap);
        container.appendChild(row);
    }
}
let originalData = null;
let currentData = null;
let currentFilename = '';
let currentMode = 'pathway';
async function fetchAndLoad(url) {
    const res = await fetch(url);
    if (!res.ok)
        throw new Error(`Failed to fetch ${url}`);
    const text = await res.text();
    const parsed = parseJsonc(text);
    originalData = deepClone(parsed);
    currentData = deepClone(parsed);
}
function renderEditor() {
    const editor = qs('#editor');
    if (!currentData) { editor.innerHTML = '<p class="small">No file loaded</p>'; return; }
    if (currentMode === 'pathway') {
        renderObject(currentData, editor, [], ()=>{});
        return;
    }
    editor.innerHTML = '';
    const adv = currentData;
    const toneWrap = document.createElement('div');
    toneWrap.innerHTML = '<h3>AI Advisor Tone</h3>';
    const tones = ['nurturing','motivational','professional'];
    tones.forEach(t => {
        const row = document.createElement('div'); row.className = 'keyRow';
        const lbl = document.createElement('label'); lbl.textContent = t;
        const inputWrap = document.createElement('div'); inputWrap.className = 'kvInput';
        const slider = document.createElement('fluent-slider');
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
    const kbWrap = document.createElement('div'); kbWrap.style.marginTop = '12px';
    kbWrap.innerHTML = '<h3>Knowledge Base</h3>';
    const kbList = document.createElement('ul');
    (adv.knowledgeBase || []).forEach((item)=>{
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
    const uploadBtn = document.createElement('fluent-button'); uploadBtn.textContent = 'Upload documents';
    uploadBtn.addEventListener('click', ()=> upload.click());
    kbWrap.appendChild(uploadBtn);
    editor.appendChild(kbWrap);
    const convWrap = document.createElement('div'); convWrap.style.marginTop = '12px';
    convWrap.innerHTML = '<h3>Conversation Template</h3>';
    const ta = document.createElement('fluent-text-area'); ta.value = adv.conversationTemplate ?? '';
    ta.addEventListener('input', ()=>{ setAtPath(currentData, ['conversationTemplate'], ta.value); });
    convWrap.appendChild(ta);
    editor.appendChild(convWrap);
}
function bootLogin() {
    const form = qs('#loginForm');
    form.addEventListener('submit', (e)=>{
        e.preventDefault();
        const user = qs('#username').value;
        sessionStorage.setItem('aps_user', user);
        window.location.href = '/admin-ui/index.html';
    });
    // Fluent button may not trigger native form submit; wire click to form.requestSubmit()
    const signBtn = qs('#signInBtn');
    if (signBtn) signBtn.addEventListener('click', ()=> form.requestSubmit());
}
function showMode(mode) {
    currentMode = mode;
    const advC = qs('#advisingControls'); const pathC = qs('#pathwayControls');
    const advBtn = qs('#modeAdvising'); const pathBtn = qs('#modePathway');
    if (mode === 'advising') {
        advC.style.display = 'block'; pathC.style.display = 'none';
        advBtn.setAttribute('appearance', 'accent'); pathBtn.removeAttribute('appearance');
    }
    else {
        advC.style.display = 'none'; pathC.style.display = 'block';
        pathBtn.setAttribute('appearance', 'accent'); advBtn.removeAttribute('appearance');
    }
}
function bootApp() {
    const user = sessionStorage.getItem('aps_user');
    if (!user) { window.location.href = '/admin-ui/login.html'; return; }
    const userPanel = qs('#userPanel'); userPanel.textContent = `Signed in as ${user}`;
    const fileSelect = qs('#fileSelect');
    PATHWAY_FILES.forEach(f=>{
        const opt = document.createElement('option'); opt.value = f; opt.textContent = f.replace(/^\.\.\//, ''); fileSelect.appendChild(opt);
    });
    qs('#loadBtn').addEventListener('click', async ()=>{
        const url = fileSelect.value; try { await fetchAndLoad(url); currentFilename = url.split('/').pop() || 'config.json'; showMode('pathway'); renderEditor(); } catch (e) { alert(e.message); }
    });
    qs('#logoutBtn').addEventListener('click', ()=>{ sessionStorage.removeItem('aps_user'); window.location.href = '/admin-ui/login.html'; });
    // Save changes button (at bottom of editor)
    qs('#saveChangesBtn').addEventListener('click', ()=>{
        if (!currentData)
            return alert('Load a file first');
        const fname = currentMode === 'advising' ? 'advisingSession.json' : currentFilename;
        download(fname, JSON.stringify(currentData, null, 2));
        showToast('Saved — download started');
    });
    qs('#modeAdvising').addEventListener('click', async ()=>{
        showMode('advising');
        try { await fetchAndLoad(ADVISING_CONFIG_URL); currentFilename = 'advisingSession.json'; renderEditor(); } catch (e) { alert(e.message); }
    });
    qs('#modePathway').addEventListener('click', ()=>{ showMode('pathway'); if (PATHWAY_FILES.length) { fileSelect.selectedIndex = 0; } });
    if (PATHWAY_FILES.length) { fileSelect.selectedIndex = 0; qs('#loadBtn').click(); }
}
if (document.querySelector('#loginForm'))
    bootLogin();
if (document.querySelector('#fileSelect') || document.querySelector('#modeAdvising'))
    bootApp();
