import assert from "node:assert/strict";
import test from "node:test";
import {
  memberMatchesSearch,
  prismaSearchNeedles,
  rankMemberSearch,
  searchTokens,
} from "./member-search";

test("matches any length of the typed name", () => {
  const person = { displayName: "Stevens", memberCode: "Stevens" };
  assert.equal(memberMatchesSearch(person, "S"), true);
  assert.equal(memberMatchesSearch(person, "St"), true);
  assert.equal(memberMatchesSearch(person, "Ste"), true);
  assert.equal(memberMatchesSearch(person, "Stevens"), true);
  assert.equal(memberMatchesSearch(person, "x"), false);
});

test("matches accented names from unaccented typing", () => {
  const person = { displayName: "Stévens Mba", memberCode: "StevensMba" };
  assert.equal(memberMatchesSearch(person, "Ste"), true);
  assert.equal(memberMatchesSearch(person, "Stevens"), true);
  assert.equal(memberMatchesSearch(person, "mba"), true);
});

test("ranks longer exact names first", () => {
  const a = { displayName: "Stevens" };
  const b = { displayName: "Stanley" };
  assert.ok(rankMemberSearch(a, "Stevens") < rankMemberSearch(b, "Stevens"));
});

test("splits query tokens", () => {
  assert.deepEqual(searchTokens("Jean  Pierre"), ["jean", "pierre"]);
  assert.ok(prismaSearchNeedles("Stevens").includes("Stevens"));
});
