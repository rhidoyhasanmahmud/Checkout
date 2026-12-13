// Research settings only. Validate on separate, consented data before use.
export const threshold = 0.85;
export function eligible(face) {
  return (
    !!face &&
    Number.isFinite(face.score) &&
    face.score >= 0.6 &&
    Number.isFinite(face.live) &&
    face.live >= 0.8 &&
    Number.isFinite(face.real) &&
    face.real >= 0.8 &&
    face.embedding?.length > 0 &&
    Array.from(face.embedding).every(Number.isFinite)
  );
}

export function cosine(a, b) {
  if (!a?.length || a.length !== b?.length) return -1;
  let dot = 0,
    aa = 0,
    bb = 0;
  for (let i = 0; i < a.length; ++i) {
    if (!Number.isFinite(a[i]) || !Number.isFinite(b[i])) return -1;
    dot += a[i] * b[i];
    aa += a[i] ** 2;
    bb += b[i] ** 2;
  }
  const score = dot / Math.sqrt(aa * bb);
  return Number.isFinite(score) ? score : -1;
}
