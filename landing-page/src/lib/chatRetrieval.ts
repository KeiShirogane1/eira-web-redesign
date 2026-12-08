import { ENROLLMENT_STEPS, FAQ_ITEMS, PROGRAMS } from '../data/eiraData';

/**
 * Lightweight on-device ML: TF-IDF vectors + cosine similarity over the EIRA knowledge base.
 * Used for (1) retrieval-augmented context sent to the LLM and (2) an offline fallback answer.
 */

export interface KnowledgeDoc {
  id: string;
  title: string;
  text: string;
  answer: string;
}

export interface RetrievalHit {
  doc: KnowledgeDoc;
  score: number;
}

const STOP_WORDS = new Set(
  'a an and are as at be by can do does for from has have how i in is it its me my of on or our so than that the their them then there these they this to us was we what when where which who why will with you your'.split(
    ' ',
  ),
);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t))
    .map((t) => (t.length > 3 && t.endsWith('s') ? t.slice(0, -1) : t));
}

function buildKnowledge(): KnowledgeDoc[] {
  const docs: KnowledgeDoc[] = [];

  for (const faq of FAQ_ITEMS) {
    docs.push({
      id: faq.id,
      title: faq.question,
      text: `${faq.question} ${faq.answer}`,
      answer: faq.answer,
    });
  }

  docs.push({
    id: 'enroll-steps',
    title: 'How to enroll in 4 steps',
    text: ENROLLMENT_STEPS.map((s) => `${s.title} ${s.description}`).join(' '),
    answer: ENROLLMENT_STEPS.map((s) => `${s.step}. ${s.title}: ${s.description}`).join(' '),
  });

  for (const p of PROGRAMS) {
    const price = p.isFree ? 'Free' : p.price;
    const answer = `${p.title} (${p.category}, ${p.level}): ${p.description} ${price}, ${p.questions} questions, ${p.durationMinutes} minutes.`;
    docs.push({
      id: p.id,
      title: p.title,
      text: `${p.title} ${p.category} ${p.level} ${p.tab} ${p.description} ${p.outcomes.join(' ')} ${price}`,
      answer,
    });
  }

  return docs;
}

interface IndexedDoc {
  doc: KnowledgeDoc;
  vector: Map<string, number>;
  norm: number;
}

let cachedIndex: { docs: IndexedDoc[]; idf: Map<string, number> } | null = null;

function getIndex() {
  if (cachedIndex) return cachedIndex;

  const knowledge = buildKnowledge();
  const tokenized = knowledge.map((d) => tokenize(d.text));
  const docFreq = new Map<string, number>();
  for (const tokens of tokenized) {
    for (const t of new Set(tokens)) docFreq.set(t, (docFreq.get(t) ?? 0) + 1);
  }

  const n = knowledge.length;
  const idf = new Map<string, number>();
  for (const [term, df] of docFreq) idf.set(term, Math.log((n + 1) / (df + 1)) + 1);

  const docs = knowledge.map((doc, i) => {
    const tf = new Map<string, number>();
    for (const t of tokenized[i]) tf.set(t, (tf.get(t) ?? 0) + 1);
    const vector = new Map<string, number>();
    let sumSq = 0;
    for (const [term, count] of tf) {
      const w = (1 + Math.log(count)) * (idf.get(term) ?? 1);
      vector.set(term, w);
      sumSq += w * w;
    }
    return { doc, vector, norm: Math.sqrt(sumSq) || 1 };
  });

  cachedIndex = { docs, idf };
  return cachedIndex;
}

export function retrieve(query: string, topK = 3): RetrievalHit[] {
  const { docs, idf } = getIndex();
  const qTokens = tokenize(query);
  if (qTokens.length === 0) return [];

  const qTf = new Map<string, number>();
  for (const t of qTokens) qTf.set(t, (qTf.get(t) ?? 0) + 1);

  const qVec = new Map<string, number>();
  let qSumSq = 0;
  for (const [term, count] of qTf) {
    const w = (1 + Math.log(count)) * (idf.get(term) ?? 0.5);
    qVec.set(term, w);
    qSumSq += w * w;
  }
  const qNorm = Math.sqrt(qSumSq) || 1;

  const hits: RetrievalHit[] = [];
  for (const { doc, vector, norm } of docs) {
    let dot = 0;
    for (const [term, qw] of qVec) {
      const dw = vector.get(term);
      if (dw) dot += qw * dw;
    }
    const score = dot / (qNorm * norm);
    if (score > 0) hits.push({ doc, score });
  }

  return hits.sort((a, b) => b.score - a.score).slice(0, topK);
}

export function buildContext(hits: RetrievalHit[]): string {
  return hits.map((h, i) => `[${i + 1}] ${h.doc.title}: ${h.doc.answer}`).join('\n');
}

export const LOCAL_MATCH_THRESHOLD = 0.22;

export function localAnswer(query: string): string {
  const hits = retrieve(query, 1);
  if (hits.length > 0 && hits[0].score >= LOCAL_MATCH_THRESHOLD) {
    return hits[0].doc.answer;
  }
  return "I'm not fully sure about that one. Please use the Contact form and our team will get back to you.";
}

export const QUICK_QUESTIONS = [
  'How do I get started?',
  'What payment methods do you accept?',
  'Is there a free trial available?',
  'Are certificates verifiable?',
  'How does proctoring work?',
  'Can schools enroll cohorts?',
] as const;
