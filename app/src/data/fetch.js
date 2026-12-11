'use strict';

// Live data access via Forge product APIs (as the app, read-only scopes).
// Falls back to the built-in demo dataset when no space/project key is
// given, so judges always see findings.
//
// Each fetcher tries a short chain of equivalent API shapes and records
// per-attempt diagnostics (status + response body snippet). The first
// success wins; if all fail, the diagnostics ride along on the thrown
// error so the UI can show exactly what the product API objected to.

const { demoPages, demoIssues, DEMO_NOW } = require('./seed');

function stripStorageFormat(html) {
  if (!html) return '';
  return String(html)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function bodySnippet(res) {
  try {
    const text = await res.text();
    return text ? text.slice(0, 300) : '(empty body)';
  } catch (err) {
    return `(unreadable body: ${err.message})`;
  }
}

function failWithDiagnostics(message, diagnostics) {
  const err = new Error(message);
  err.diagnostics = diagnostics;
  console.error(`${message} :: ${JSON.stringify(diagnostics)}`);
  return err;
}

async function resolveSpaceId(api, route, spaceKey, diagnostics) {
  // Confluence v2 /spaces/{id}/pages expects the numeric space ID,
  // while users and the Rovo agent supply the space KEY. Look it up.
  if (/^\d+$/.test(String(spaceKey))) return String(spaceKey);
  const res = await api
    .asApp()
    .requestConfluence(route`/wiki/api/v2/spaces?keys=${spaceKey}&limit=1`);
  if (!res.ok) {
    diagnostics.push({ attempt: 'space lookup', status: res.status, body: await bodySnippet(res) });
    throw failWithDiagnostics(`Confluence space lookup failed: ${res.status}`, diagnostics);
  }
  const data = await res.json();
  const space = (data.results || [])[0];
  if (!space) throw failWithDiagnostics(`Confluence space not found: ${spaceKey}`, diagnostics);
  diagnostics.push({ attempt: 'space lookup', status: res.status, body: `space id ${space.id} key ${space.key}` });
  return String(space.id);
}

function mapV2Page(p, spaceKey) {
  return {
    id: `page-${p.id}`,
    kind: 'page',
    title: p.title,
    body: stripStorageFormat(p.body?.storage?.value),
    url: p._links?.webui || '',
    owner: p.ownerId || null,
    author: p.authorId || null,
    createdAt: p.createdAt,
    updatedAt: p.version?.createdAt || p.createdAt,
    parentId: p.parentId ? `page-${p.parentId}` : null,
    labels: (p.labels?.results || []).map((l) => l.name),
    spaceKey,
  };
}

function mapV1Page(p, spaceKey) {
  const ancestors = p.ancestors || [];
  return {
    id: `page-${p.id}`,
    kind: 'page',
    title: p.title,
    body: stripStorageFormat(p.body?.storage?.value),
    url: p._links?.webui || '',
    owner: null,
    author: p.version?.by?.displayName || p.history?.createdBy?.displayName || null,
    createdAt: p.history?.createdDate || p.version?.when,
    updatedAt: p.version?.when,
    parentId: ancestors.length ? `page-${ancestors[ancestors.length - 1].id}` : null,
    labels: (p.metadata?.labels?.results || []).map((l) => l.name),
    spaceKey,
  };
}

async function fetchConfluencePages(spaceKey) {
  // Required lazily so unit tests can run without the Forge runtime.
  const api = require('@forge/api').default;
  const route = require('@forge/api').route;
  const diagnostics = [];
  const spaceId = await resolveSpaceId(api, route, spaceKey, diagnostics);

  const attempts = [
    {
      name: 'v2 spaces/{id}/pages',
      run: () => api.asApp().requestConfluence(
        route`/wiki/api/v2/spaces/${spaceId}/pages?limit=100&body-format=storage&depth=all`,
      ),
      map: (data) => (data.results || []).map((p) => mapV2Page(p, spaceKey)),
    },
    {
      name: 'v2 pages?space-id',
      run: () => api.asApp().requestConfluence(
        route`/wiki/api/v2/pages?space-id=${spaceId}&limit=100&body-format=storage`,
      ),
      map: (data) => (data.results || []).map((p) => mapV2Page(p, spaceKey)),
    },
    {
      name: 'v1 content?spaceKey',
      run: () => api.asApp().requestConfluence(
        route`/wiki/rest/api/content?spaceKey=${spaceKey}&type=page&limit=100&expand=body.storage,version,ancestors,metadata.labels,history`,
      ),
      map: (data) => (data.results || []).map((p) => mapV1Page(p, spaceKey)),
    },
  ];

  for (const attempt of attempts) {
    const res = await attempt.run();
    if (res.ok) {
      const data = await res.json();
      diagnostics.push({ attempt: attempt.name, status: res.status, body: `${(data.results || []).length} pages` });
      return { items: attempt.map(data), diagnostics };
    }
    diagnostics.push({ attempt: attempt.name, status: res.status, body: await bodySnippet(res) });
  }
  throw failWithDiagnostics('Confluence pages request failed on all API shapes', diagnostics);
}

function mapIssue(issue, projectKey) {
  return {
    id: issue.key,
    kind: 'issue',
    title: issue.fields.summary,
    body: adfToText(issue.fields.description),
    url: `/browse/${issue.key}`,
    owner: issue.fields.assignee?.displayName || null,
    author: issue.fields.reporter?.displayName || null,
    createdAt: issue.fields.created,
    updatedAt: issue.fields.updated,
    parentId: null,
    labels: issue.fields.labels || [],
    status: issue.fields.status?.name || '',
    projectKey,
  };
}

async function fetchJiraIssues(projectKey) {
  const api = require('@forge/api').default;
  const route = require('@forge/api').route;
  const diagnostics = [];
  // Pass the raw JQL: Forge's route tag percent-encodes interpolated
  // values itself, so pre-encoding here double-encodes and Jira 400s.
  const jql = `project = "${projectKey}" ORDER BY updated DESC`;
  const fields = 'summary,description,assignee,reporter,created,updated,labels,status';

  const attempts = [
    {
      name: 'GET search/jql',
      run: () => api.asApp().requestJira(
        route`/rest/api/3/search/jql?jql=${jql}&maxResults=100&fields=${fields}`,
      ),
    },
    {
      name: 'POST search/jql',
      run: () => api.asApp().requestJira(route`/rest/api/3/search/jql`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ jql, maxResults: 100, fields: fields.split(',') }),
      }),
    },
    {
      name: 'GET search (legacy)',
      run: () => api.asApp().requestJira(
        route`/rest/api/3/search?jql=${jql}&maxResults=100&fields=${fields}`,
      ),
    },
  ];

  for (const attempt of attempts) {
    const res = await attempt.run();
    if (res.ok) {
      const data = await res.json();
      diagnostics.push({ attempt: attempt.name, status: res.status, body: `${(data.issues || []).length} issues` });
      return { items: (data.issues || []).map((i) => mapIssue(i, projectKey)), diagnostics };
    }
    diagnostics.push({ attempt: attempt.name, status: res.status, body: await bodySnippet(res) });
  }
  throw failWithDiagnostics('Jira search request failed on all API shapes', diagnostics);
}

function adfToText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  let out = '';
  if (node.type === 'text') out += node.text || '';
  if (Array.isArray(node.content)) {
    for (const child of node.content) {
      out += adfToText(child);
      if (child.type === 'paragraph' || child.type === 'listItem') out += '\n';
    }
  }
  return out.trim();
}

async function loadSpaceItems(spaceKey) {
  if (!spaceKey) {
    return { items: demoPages, source: 'demo', now: DEMO_NOW, diagnostics: [] };
  }
  const { items, diagnostics } = await fetchConfluencePages(spaceKey);
  return { items, source: 'confluence', now: null, diagnostics };
}

async function loadProjectItems(projectKey) {
  if (!projectKey) {
    return { items: demoIssues, source: 'demo', now: DEMO_NOW, diagnostics: [] };
  }
  const { items, diagnostics } = await fetchJiraIssues(projectKey);
  return { items, source: 'jira', now: null, diagnostics };
}

module.exports = { loadSpaceItems, loadProjectItems, stripStorageFormat, adfToText };
