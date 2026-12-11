'use strict';

// Deterministic text similarity: token-set Jaccard + TF cosine over word
// frequencies. No external services, no randomness — the same inputs always
// produce the same score, so every duplicate flag can be re-derived.

const STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'on', 'for', 'with',
  'is', 'are', 'be', 'this', 'that', 'it', 'as', 'at', 'by', 'from', 'we',
  'you', 'our', 'your', 'how', 'what', 'when', 'who', 'will', 'can',
]);

function tokenize(text) {
  if (!text) return [];
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

function tokenSet(text) {
  return new Set(tokenize(text));
}

function jaccard(setA, setB) {
  if (setA.size === 0 && setB.size === 0) return 0;
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function termFrequencies(tokens) {
  const tf = new Map();
  for (const token of tokens) {
    tf.set(token, (tf.get(token) || 0) + 1);
  }
  return tf;
}

function cosine(tfA, tfB) {
  if (tfA.size === 0 || tfB.size === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const [token, count] of tfA) {
    normA += count * count;
    if (tfB.has(token)) dot += count * tfB.get(token);
  }
  for (const count of tfB.values()) normB += count * count;
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

// Combined similarity in [0, 1]. Title match weighs heavily because
// duplicate knowledge usually starts as two pages with near-identical
// titles; body cosine catches renamed copies.
function similarity(itemA, itemB) {
  const titleScore = jaccard(tokenSet(itemA.title), tokenSet(itemB.title));
  const bodyScore = cosine(
    termFrequencies(tokenize(itemA.body)),
    termFrequencies(tokenize(itemB.body)),
  );
  const combined = 0.45 * titleScore + 0.55 * bodyScore;
  return {
    titleScore: round3(titleScore),
    bodyScore: round3(bodyScore),
    combined: round3(combined),
  };
}

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

module.exports = { tokenize, tokenSet, jaccard, cosine, similarity };
