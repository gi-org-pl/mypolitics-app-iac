import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const cdn = readFileSync(new URL("../infra/cdn.tf", import.meta.url), "utf8");
const expression = /^ +code += (.+)$/m.exec(cdn)[1].replaceAll("${path.module}", "../infra");
const rendered = execFileSync("tofu", ["console"], {
  cwd: import.meta.dirname,
  input: `base64encode(${expression})`,
  encoding: "utf8",
});
const code = Buffer.from(JSON.parse(rendered), "base64").toString();
const SESSION = "c61894e4-16c7-46fa-88aa-32b84b1cbfe4";
const SHELL = "/__spa-fallback.html";

function visit(uri, { host = "mypolitics.pl", query } = {}) {
  const handler = new Function(`${code}\nreturn handler;`)();
  const answer = handler({
    request: { method: "GET", uri, headers: { host: { value: host } }, rawQueryString: () => query },
  });

  return answer.statusCode ? `${answer.statusCode} ${answer.headers.location.value}` : answer.uri;
}

function check(title, cases) {
  describe(title, () => {
    for (const [uri, expected] of cases) {
      it(`${uri} -> ${expected}`, () => assert.equal(visit(uri), expected));
    }
  });
}

check("pages and files", [
  ["/", "/index.html"],
  ["/quizzes/qt-2025", "/quizzes/qt-2025/index.html"],
  ["/robots.txt", "/robots.txt"],
  ["/quizzes/qt-2025/share.png", "/quizzes/qt-2025/share.png"],
  ["/terms/index.html", "/not-found"],
  [SHELL, SHELL],
]);

check("other spellings of an address", [
  ["/quizzes/", "301 https://mypolitics.pl/quizzes"],
  ["/TERMS//", "301 https://mypolitics.pl/terms"],
  ["//evil.example/", "301 https://mypolitics.pl//evil.example"],
]);

check("pages drawn by the app", [
  [`/results/${SESSION}`, SHELL],
  ["/surveys/qt-2025", SHELL],
  [`/surveys/mypolitics/${SESSION}`, SHELL],
  ["/surveys/qt-2025/652131947ccfd00008ea8dc7", SHELL],
  ["/account", SHELL],
  ["/account/verify", "/account/verify/index.html"],
  ["/editor/new", SHELL],
  [`/editor/${SESSION}/try`, SHELL],
  ["/admin", SHELL],
  [`/admin/quizzes/${SESSION}`, SHELL],
  [`/admin/quizzes/${SESSION}/editor`, SHELL],
  ["/admin/statistics", SHELL],
  ["/administration", "/administration/index.html"],
  [`/results/${SESSION}/`, `301 https://mypolitics.pl/results/${SESSION}`],
  ["/Account", "301 https://mypolitics.pl/account"],
  ["/ADMIN/statistics/", "301 https://mypolitics.pl/admin/statistics"],
  ["/Editor/AbC/try", "301 https://mypolitics.pl/editor/AbC/try"],
  ["/surveys/AbC", SHELL],
]);

check("legacy addresses", [
  ["/pl", "301 https://mypolitics.pl/"],
  ["/pl/quizzes/", "301 https://mypolitics.pl/quizzes"],
  ["/pl//evil.example", "301 https://mypolitics.pl/evil.example"],
  ["/en/rules", "301 https://mypolitics.pl/terms"],
  ["/pl/quizzes/yH_h8rnNix", "301 https://mypolitics.pl/quizzes/test-filozoficzny"],
  ["/surveys/64ff89410de1e01720325717/gql", "301 https://mypolitics.pl/quizzes/wyborczy-2023"],
  ["/quizzes/initialize/advanced", "301 https://mypolitics.pl/create"],
  ["/surveys/[id]/new", "301 https://mypolitics.pl/quizzes"],
  ["/quizzes/constructor", "/quizzes/constructor/index.html"],
  ["/analysis/polls", "301 https://polls.mypolitics.pl"],
  [`/surveys/wyborczy2023/${SESSION}`, "301 https://mypolitics.pl/quizzes/wyborczy-2023"],
  [`/pl/surveys/mypolitics/${SESSION}`, `301 https://mypolitics.pl/surveys/mypolitics/${SESSION}`],
  ["/talks/sitemap.xml", "301 https://mypolitics.pl/sitemap.xml"],
  ["/quizzes/RX23vxTQBj", "302 https://mypolitics.pl/quizzes"],
  ["/results/652131947ccfd00008ea8dc7", "302 https://mypolitics.pl/quizzes"],
  ["/quiz/identity-quiz", "302 https://mypolitics.pl/quizzes/qt-2025"],
  ["/articles", "302 https://gi.org.pl/articles"],
  ["/blitz/abc", "302 https://gi.org.pl/articles"],
  ["/talks/e7do7wcgOEQ", "302 https://gi.org.pl/filmy"],
  ["/articlesabc", "/articlesabc/index.html"],
]);

describe("host and query", () => {
  it("leads www to the address of the site in one hop", () => {
    assert.equal(
      visit("/Terms/", { host: "www.mypolitics.pl", query: "a=b&x=1&x=2" }),
      "301 https://mypolitics.pl/terms?a=b&x=1&x=2",
    );
  });

  it("stays on the name of the distribution", () => {
    const options = { host: "d111111abcdef8.cloudfront.net" };

    assert.equal(visit("/terms", options), "/terms/index.html");
    assert.equal(visit("/pl/quizzes", options), "301 https://d111111abcdef8.cloudfront.net/quizzes");
  });

  it("keeps the query in every redirect", () => {
    const options = { query: "utm_source=x" };

    assert.equal(visit("/pl/quizzes", options), "301 https://mypolitics.pl/quizzes?utm_source=x");
    assert.equal(visit("/rules", options), "301 https://mypolitics.pl/terms?utm_source=x");
    assert.equal(visit("/surveys/wyborczy2023", options), "301 https://mypolitics.pl/quizzes/wyborczy-2023?utm_source=x");
    assert.equal(visit("/blitz/abc", options), "302 https://gi.org.pl/articles?utm_source=x");
  });
});

it("fits the 10 KB limit of a CloudFront function", () => {
  assert.ok(Buffer.byteLength(code) < 10_000);
});
