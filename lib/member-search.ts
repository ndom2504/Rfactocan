/** Accent-insensitive community / member directory search. */

export type MemberSearchPerson = {
  displayName: string;
  memberCode?: string | null;
  country?: string | null;
  bio?: string | null;
  agentCode?: string | null;
};

export function foldSearchText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function searchTokens(query: string) {
  return foldSearchText(query).split(/\s+/).filter(Boolean);
}

export function memberMatchesSearch(
  person: MemberSearchPerson,
  query: string
) {
  const tokens = searchTokens(query);
  if (!tokens.length) return true;
  const hay = foldSearchText(
    [
      person.displayName,
      person.memberCode,
      person.country,
      person.bio,
      person.agentCode,
    ]
      .filter(Boolean)
      .join(" ")
  );
  return tokens.every((token) => hay.includes(token));
}

export function rankMemberSearch(
  person: MemberSearchPerson,
  query: string
) {
  const q = foldSearchText(query);
  if (!q) return 9;
  const name = foldSearchText(person.displayName);
  const code = foldSearchText(person.memberCode || "");
  if (name === q || code === q) return 0;
  if (name.startsWith(q) || code.startsWith(q)) return 1;
  if (name.split(" ").some((word) => word.startsWith(q))) return 2;
  if (name.includes(q) || code.includes(q)) return 3;
  return 4;
}

/** Prisma `contains` needles: full tokens plus a short prefix so accented names stay in the candidate set. */
export function prismaSearchNeedles(query: string) {
  const raw = query.trim();
  const tokens = [
    ...searchTokens(query),
    ...raw.split(/\s+/).map((part) => part.trim()).filter(Boolean),
  ];
  const needles = new Set<string>();
  for (const token of tokens) {
    if (token.length >= 1) needles.add(token);
    const folded = foldSearchText(token);
    if (folded) needles.add(folded);
  }
  return [...needles];
}

export function prismaPrefixNeedles(query: string) {
  const prefixes = new Set<string>();
  for (const token of searchTokens(query)) {
    if (token.length >= 2) prefixes.add(token.slice(0, 2));
    else if (token.length === 1) prefixes.add(token);
  }
  return [...prefixes];
}
