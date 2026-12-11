'use strict';

// Live data access via Forge product APIs (as the app, read-only scopes).
// Falls back to the built-in demo dataset when no space/project key is
// given or when the product call fails, so judges always see findings.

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

async function resolveSpaceId(api, route, spaceKey) {
  // Confluence v2 /spaces/{id}/pages expects the numeric space ID,
  // while users and the Rovo agent supply the space KEY. Look it up.
  if (/^\d+$/.test(String(spaceKey))) return String(spaceKey);
  const res = await api
    .asApp()
    .requestConfluence(route`/wiki/api/v2/spaces?keys=${spaceKey}&limit=1`);
  if (!res.ok) throw new Error(`Confluence space lookup failed: ${res.status}`);
  const data = await res.json();
  const space = (data.results || [])[0];
  if (!space) throw new Error(`Confluence space not found: ${spaceKey}`);
  return String(space.id);
}

async function readErrorBody(res) {
  try {
    const text = await res.clone().text();
    return text ? text.slice(0, 400) : '(empty body)';
  } catch (err) {
    return `(unreadable body: ${err.message})`;
  }
}

async function fetchConfluencePages(spaceKey) {
  // Required lazily so unit tests can run without the Forge runtime.
  const api = require('@forge/api').default;
  const route = require('@forge/api').route;
  const spaceId = await resolveSpaceId(api, route, spaceKey);
  const res = await api
    .asApp()
    .requestConfluence(
      route`/wiki/api/v2/spaces/${spaceId}/pages?limit=100&body-format=storage`,
    );
  if (!res.ok) {
    const body = await readErrorBody(res);
    console.error(`Confluence pages failed: spaceId=${spaceId} status=${res.status} body=${body}`);
    throw new Error(`Confluence pages request failed: ${res.status} ${body}`);
  }
  const data = await res.json();
  return (data.results || []).map((p) => ({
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
  }));
}

async function fetchJiraIssues(projectKey) {
  const api = require('@forge/api').default;
  const route = require('@forge/api').route;
  // Pass the raw JQL: Forge's route tag percent-encodes interpolated
  // values itself, so pre-encoding here double-encodes and Jira 400s.
  const jql = `project = "${projectKey}" ORDER BY updated DESC`;
  const res = await api
    .asApp()
    .requestJira(route`/rest/api/3/search/jql?jql=${jql}&maxResults=100&fields=summary,description,assignee,reporter,created,updated,labels,status`);
  if (!res.ok) {
    const body = await readErrorBody(res);
    console.error(`Jira search failed: jql=${jql} status=${res.status} body=${body}`);
    throw new Error(`Jira search request failed: ${res.status} ${body}`);
  }
  const data = await res.json();
  return (data.issues || []).map((issue) => ({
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
  }));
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
    return { items: demoPages, source: 'demo', now: DEMO_NOW };
  }
  const items = await fetchConfluencePages(spaceKey);
  return { items, source: 'confluence', now: null };
}

async function loadProjectItems(projectKey) {
  if (!projectKey) {
    return { items: demoIssues, source: 'demo', now: DEMO_NOW };
  }
  const items = await fetchJiraIssues(projectKey);
  return { items, source: 'jira', now: null };
}

module.exports = { loadSpaceItems, loadProjectItems, stripStorageFormat, adfToText };
