export function topicRelevance(
  grant: { title: string; description: string; category: string },
  query: string,
) {
  const filler = new Set([
    "find",
    "grants",
    "grant",
    "funding",
    "for",
    "the",
    "and",
    "in",
    "a",
    "search",
  ]);
  const terms = [
    ...new Set(query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []),
  ].filter((t) => !filler.has(t));
  const count = (text: string) =>
    terms.filter((t) => new RegExp(`\\b${t}\\b`, "i").test(text)).length;
  const title = count(grant.title),
    category = count(grant.category),
    scope = count(grant.description.slice(0, 900)),
    body = count(grant.description);
  return {
    score: title * 10 + category * 3 + scope * 2 + Math.min(body, 1),
    reason: title
      ? "Topic appears in the program title"
      : scope
        ? "Topic appears in the opening program description"
        : category
          ? "Topic appears in the source funding category"
          : body
            ? "Topic appears only deeper in the description; may be incidental"
            : "Topic connection needs review",
  };
}
