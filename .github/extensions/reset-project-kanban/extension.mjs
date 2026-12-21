import { createCanvas, CanvasError, joinSession } from '@github/copilot-sdk/extension';
import declaration from './extension.json' with { type: 'json' };
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';

const instances = new Map();

const COLUMNS = [
  ['backlog', 'Backlog'],
  ['ready', 'Ready'],
  ['in-progress', 'In Progress'],
  ['done', 'Done'],
];

function workspacePathFor(input = {}) {
  if (input.workspacePath) {
    if (!path.isAbsolute(input.workspacePath)) {
      throw new CanvasError('invalid_workspace', 'workspacePath must be absolute.');
    }
    return path.resolve(input.workspacePath);
  }
  return process.cwd();
}

function statePath(workspacePath) {
  return path.join(workspacePath, '.github', 'reset-kanban', 'tasks.json');
}

function seedTasks(workspacePath) {
  return {
    format: 'reset-project-kanban',
    version: 1,
    workspace: workspacePath,
    tasks: [
      { id: 'task-rules-polish', title: 'Polish rule explanations', description: 'Review rules.md and align the in-app copy.', status: 'backlog', createdAt: new Date().toISOString() },
      { id: 'task-engine-tests', title: 'Expand engine edge cases', description: 'Add coverage for trick resolution and Virus movement.', status: 'in-progress', createdAt: new Date().toISOString() },
      { id: 'task-mobile-review', title: 'Review mobile layout', description: 'Verify the Victorian specimen layout at small widths.', status: 'ready', createdAt: new Date().toISOString() },
    ],
  };
}

function validState(value) {
  return value?.format === 'reset-project-kanban'
    && value.version === 1
    && typeof value.workspace === 'string'
    && Array.isArray(value.tasks)
    && value.tasks.every(task =>
      typeof task.id === 'string'
      && typeof task.title === 'string'
      && typeof task.description === 'string'
      && (COLUMNS.some(([id]) => id === task.status) || task.status === 'review')
    );
}

async function readState(workspacePath) {
  const file = statePath(workspacePath);
  try {
    const data = JSON.parse(await fs.readFile(file, 'utf8'));
    if (!validState(data) || path.resolve(data.workspace) !== path.resolve(workspacePath)) {
      throw new CanvasError('invalid_state', `The kanban state in ${file} is invalid or belongs to another workspace.`);
    }
    const migrated = data.tasks.some(task => task.status === 'review');
    if (migrated) {
      data.tasks.forEach(task => {
        if (task.status === 'review') task.status = 'ready';
      });
      await writeState(workspacePath, data);
    }
    return data;
  } catch (error) {
    if (error?.code === 'ENOENT') {
      const state = seedTasks(workspacePath);
      await writeState(workspacePath, state);
      return state;
    }
    if (error instanceof CanvasError) throw error;
    throw new CanvasError('storage_error', `Could not read kanban state: ${error?.message || 'unknown error'}`);
  }
}

async function writeState(workspacePath, state) {
  const file = statePath(workspacePath);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
  try {
    await fs.writeFile(temp, `${JSON.stringify(state, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
    await fs.rename(temp, file);
  } catch (error) {
    try { await fs.rm(temp, { force: true }); } catch {}
    throw new CanvasError('storage_error', `Could not save kanban state: ${error?.message || 'unknown error'}`);
  }
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function boardScript() {
  return `const statusLabels={backlog:"Backlog",ready:"Ready","in-progress":"In Progress",done:"Done"};
async function refresh(){const r=await fetch("/api/tasks",{cache:"no-store"});if(!r.ok)throw new Error(await r.text());const s=await r.json();render(s.tasks);}
function card(task){const desc=task.description?'<p>'+escapeHtml(task.description)+'</p>':'';return '<article class="card" draggable="true" data-id="'+escapeHtml(task.id)+'"><button class="edit" type="button" data-edit="'+escapeHtml(task.id)+'" aria-label="Edit '+escapeHtml(task.title)+'">Edit</button><button class="delete" type="button" data-delete="'+escapeHtml(task.id)+'" aria-label="Delete '+escapeHtml(task.title)+'">&times;</button><h3>'+escapeHtml(task.title)+'</h3>'+desc+'<span class="card-id">'+escapeHtml(task.id)+'</span></article>';}
function escapeHtml(v){return String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;");}
function render(tasks){for(const [id,label] of Object.entries(statusLabels)){const el=document.querySelector('[data-column="'+id+'"] .cards');el.innerHTML=tasks.filter(t=>t.status===id).map(card).join('')||'<p class="empty">No cards</p>';document.querySelector('[data-column="'+id+'"] .count').textContent=tasks.filter(t=>t.status===id).length;}bindCards();}
function bindCards(){document.querySelectorAll('[data-delete]').forEach(b=>b.onclick=async()=>{if(confirm('Remove this task?')){await fetch('/api/tasks/'+encodeURIComponent(b.dataset.delete),{method:'DELETE'});refresh();}});document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=async()=>{const r=await fetch('/api/tasks',{cache:'no-store'});const s=await r.json();const task=s.tasks.find(t=>t.id===b.dataset.edit);if(!task)return;const title=prompt('Task title',task.title);if(title===null)return;const description=prompt('Task description',task.description||'');if(description===null)return;const status=prompt('Status: backlog, ready, in-progress, or done',task.status);if(status===null)return;if(!['backlog','ready','in-progress','done'].includes(status)){document.querySelector('#status').textContent='Invalid status.';return;}const response=await fetch('/api/tasks/'+encodeURIComponent(task.id),{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({title:title.trim(),description:description,status})});if(!response.ok){document.querySelector('#status').textContent=await response.text();return;}refresh();});document.querySelectorAll('.card').forEach(c=>{c.ondragstart=e=>e.dataTransfer.setData('text/plain',c.dataset.id);});}
document.querySelectorAll('.column').forEach(col=>{col.ondragover=e=>e.preventDefault();col.ondrop=async e=>{e.preventDefault();const id=e.dataTransfer.getData('text/plain');await fetch('/api/tasks/'+encodeURIComponent(id),{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({status:col.dataset.column})});refresh();};});
document.querySelector('#task-form').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);await fetch('/api/tasks',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({title:f.get('title'),description:f.get('description'),status:f.get('status')})});e.target.reset();refresh();};
refresh().catch(e=>document.querySelector('#status').textContent=e.message);`;
}

function pageHtml() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>R.E.S.E.T. Project Kanban</title><style>
:root{color-scheme:dark;--ink:#18130f;--paper:#eadcc1;--gold:#c4a15a;--red:#8e3b32;--line:#6d5537}*{box-sizing:border-box}body{margin:0;font-family:Georgia,'Times New Roman',serif;background:radial-gradient(circle at top,#3b342a,#17140f 70%);color:var(--paper)}main{min-height:100vh;padding:24px}.mast{display:flex;align-items:end;justify-content:space-between;border-bottom:1px solid var(--gold);margin-bottom:18px;padding-bottom:10px}.mast h1{margin:0;font-size:clamp(24px,4vw,42px);letter-spacing:.08em;font-variant:small-caps}.mast span{color:var(--gold);font-size:12px;letter-spacing:.18em;text-transform:uppercase}.board{display:grid;grid-template-columns:repeat(4,minmax(220px,1fr));gap:12px;overflow-x:auto}.column{min-height:520px;border:1px solid var(--line);background:rgba(15,12,9,.72);border-radius:4px;padding:10px}.column h2{display:flex;justify-content:space-between;margin:0;padding:8px 4px 12px;border-bottom:1px solid var(--line);font-size:16px;text-transform:uppercase;letter-spacing:.12em}.count{color:var(--gold)}.cards{display:grid;gap:10px;padding-top:10px}.card{position:relative;min-height:110px;padding:14px;border:1px solid #9c8157;background:linear-gradient(135deg,#2b261f,#1d1a16);box-shadow:3px 3px 0 rgba(0,0,0,.35);cursor:grab}.card h3{margin:38px 28px 8px 0;font-size:17px}.card p{margin:0 0 20px;color:#cfc2a7;font-size:13px;line-height:1.45}.card-id{position:absolute;right:8px;bottom:7px;color:#917953;font-size:10px}.edit{position:absolute;left:7px;top:7px;border:1px solid var(--line);background:transparent;color:var(--gold);font:11px Georgia,serif;padding:4px 7px;cursor:pointer}.delete{position:absolute;right:7px;top:5px;border:0;background:transparent;color:#bca98a;font-size:22px;cursor:pointer}.empty{color:#817661;text-align:center;font-style:italic}.composer{display:grid;grid-template-columns:minmax(160px,1.5fr) 2fr 150px auto;gap:8px;margin:0 0 16px}.composer input,.composer select,.composer button{border:1px solid var(--line);background:#211d17;color:var(--paper);padding:10px;font:inherit}.composer button{border-color:var(--gold);text-transform:uppercase;letter-spacing:.1em;cursor:pointer}.composer button:hover{background:#3a3021}:focus-visible{outline:3px solid #e4c66f;outline-offset:2px}#status{min-height:18px;color:#d6b56c;font-size:12px}@media(max-width:800px){main{padding:12px}.composer{grid-template-columns:1fr}.board{grid-template-columns:repeat(4,260px)}}
</style></head><body><main><header class="mast"><h1>Project Ledger</h1><span>R.E.S.E.T. Protocol</span></header><form id="task-form" class="composer"><label><span hidden>Task title</span><input name="title" required maxlength="200" placeholder="New task title"></label><label><span hidden>Task description</span><input name="description" maxlength="2000" placeholder="Notes"></label><label><span hidden>Status</span><select name="status"><option value="backlog">Backlog</option><option value="ready">Ready</option><option value="in-progress">In Progress</option><option value="done">Done</option></select></label><button type="submit">Add task</button></form><div id="status" role="status" aria-live="polite"></div><section class="board" aria-label="Kanban board">${COLUMNS.map(([id,label])=>`<section class="column" data-column="${id}"><h2><span>${label}</span><span class="count">0</span></h2><div class="cards"></div></section>`).join('')}</section></main><script>${boardScript()}</script></body></html>`;
}

async function mutateState(workspacePath, mutation) {
  const state = await readState(workspacePath);
  const result = await mutation(state);
  await writeState(workspacePath, state);
  return result;
}

function addTask(state, input) {
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (!title || title.length > 200) throw new CanvasError('invalid_task', 'A task title between 1 and 200 characters is required.');
  const description = typeof input.description === 'string' ? input.description.slice(0, 2000) : '';
  const status = COLUMNS.some(([id]) => id === input.status) ? input.status : 'backlog';
  const task = { id: `task-${crypto.randomUUID()}`, title, description, status, createdAt: new Date().toISOString() };
  state.tasks.push(task);
  return task;
}

function findTask(state, taskId) {
  if (typeof taskId !== 'string') throw new CanvasError('invalid_task', 'A valid taskId is required.');
  const task = state.tasks.find(item => item.id === taskId);
  if (!task) throw new CanvasError('task_not_found', `Task ${taskId} was not found.`);
  return task;
}

function editTask(state, input) {
  const task = findTask(state, input.taskId);
  if (input.title !== undefined) {
    const title = typeof input.title === 'string' ? input.title.trim() : '';
    if (!title || title.length > 200) throw new CanvasError('invalid_task', 'A task title between 1 and 200 characters is required.');
    task.title = title;
  }
  if (input.description !== undefined) {
    if (typeof input.description !== 'string' || input.description.length > 2000) {
      throw new CanvasError('invalid_task', 'Task description must be text up to 2000 characters.');
    }
    task.description = input.description;
  }
  if (input.status !== undefined) {
    if (!COLUMNS.some(([id]) => id === input.status)) throw new CanvasError('invalid_status', 'Invalid task status.');
    task.status = input.status;
  }
  task.updatedAt = new Date().toISOString();
  return task;
}

async function createInstance(instanceId, input) {
  const workspacePath = workspacePathFor(input);
  await readState(workspacePath);
  const existing = instances.get(instanceId);
  if (existing) return existing.url;
  const server = http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url || '/', 'http://127.0.0.1');
      if (request.method === 'GET' && url.pathname === '/') {
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        response.end(pageHtml());
        return;
      }
      if (request.method === 'GET' && url.pathname === '/api/tasks') {
        const state = await readState(workspacePath);
        response.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
        response.end(JSON.stringify(state));
        return;
      }
      if (request.method === 'POST' && url.pathname === '/api/tasks') {
        let body = '';
        for await (const chunk of request) body += chunk;
        if (body.length > 10000) throw new CanvasError('invalid_input', 'Request body is too large.');
        const input = JSON.parse(body || '{}');
        const task = await mutateState(workspacePath, state => addTask(state, input));
        response.writeHead(201, { 'content-type': 'application/json' });
        response.end(JSON.stringify(task));
        return;
      }
      const match = /^\/api\/tasks\/([^/]+)$/.exec(url.pathname);
      if (match) {
        const taskId = decodeURIComponent(match[1]);
        if (request.method === 'PATCH') {
          let body = '';
          for await (const chunk of request) body += chunk;
          const input = JSON.parse(body || '{}');
          input.taskId = taskId;
          const task = await mutateState(workspacePath, state => editTask(state, input));
          response.writeHead(200, { 'content-type': 'application/json' });
          response.end(JSON.stringify(task));
          return;
        }
        if (request.method === 'DELETE') {
          await mutateState(workspacePath, state => {
            const task = findTask(state, taskId);
            state.tasks = state.tasks.filter(item => item.id !== task.id);
            return task;
          });
          response.writeHead(204);
          response.end();
          return;
        }
      }
      response.writeHead(404, { 'content-type': 'text/plain' });
      response.end('Not found');
    } catch (error) {
      const status = error instanceof CanvasError ? (error.code === 'task_not_found' ? 404 : 400) : 500;
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ error: error?.message || 'Request failed' }));
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  const url = `http://127.0.0.1:${address.port}/`;
  const record = { server, url, workspacePath };
  instances.set(instanceId, record);
  return url;
}

async function actionWithState(instanceId, input, mutation) {
  const record = instances.get(instanceId);
  if (!record) throw new CanvasError('canvas_closed', 'Open the kanban canvas before invoking actions.');
  return mutateState(record.workspacePath, state => mutation(state, input));
}

const actionHandlers = {
  add_task: async ({ instanceId, input }) => actionWithState(instanceId, input, (state, value) => addTask(state, value)),
  move_task: async ({ instanceId, input }) => actionWithState(instanceId, input, (state, value) => {
    if (!COLUMNS.some(([id]) => id === value.status)) throw new CanvasError('invalid_status', 'Invalid task status.');
    const task = findTask(state, value.taskId);
    task.status = value.status;
    return task;
  }),
  edit_task: async ({ instanceId, input }) => actionWithState(instanceId, input, (state, value) => editTask(state, value)),
  delete_task: async ({ instanceId, input }) => actionWithState(instanceId, input, (state, value) => {
    const task = findTask(state, value.taskId);
    state.tasks = state.tasks.filter(item => item.id !== task.id);
    return { deleted: true, task };
  }),
};

await joinSession({
  canvases: declaration.canvases.map(canvas => createCanvas({
    ...canvas,
    actions: canvas.actions.map(action => ({ ...action, handler: actionHandlers[action.name] })),
    open: async ({ instanceId, input }) => createInstance(instanceId, input || {}),
    onClose: async ({ instanceId }) => {
      const record = instances.get(instanceId);
      if (record) {
        instances.delete(instanceId);
        await new Promise(resolve => record.server.close(resolve));
      }
    },
  })),
});
