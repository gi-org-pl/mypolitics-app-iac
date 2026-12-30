import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const code = readFileSync(new URL("../infra/functions/router.js", import.meta.url), "utf8");
const SESSION = "c61894e4-16c7-46fa-88aa-32b84b1cbfe4";
const SHELL = "/__spa-fallback.html";

function visit(uri, { host = "mypolitics.pl", query = {} } = {}) {
  const handler = new Function(`${code}\nreturn handler;`)();
  const answer = handler({
    request: { method: "GET", uri, querystring: query, headers: { host: { value: host } } },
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
  [SHELL, "/not-found"],
]);

check("other spellings of an address", [
  ["/quizzes/", "301 https://mypolitics.pl/quizzes"],
  ["/TERMS//", "301 https://mypolitics.pl/terms"],
  ["//evil.example/", "301 https://mypolitics.pl//evil.example"],
]);

check("pages drawn by the app", [
  [`/results/${SESSION}`, SHELL],
  ["/surveys/qt-2025", SHELL],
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
]);

check("legacy addresses", [
  ["/pl", "301 https://mypolitics.pl/"],
  ["/pl/quizzes/", "301 https://mypolitics.pl/quizzes"],
  ["/pl//evil.example", "301 https://mypolitics.pl/evil.example"],
  ["/en/rules", "301 https://mypolitics.pl/terms"],
  ["/pl/quizzes/yH_h8rnNix", "301 https://mypolitics.pl/quizzes/test-filozoficzny"],
  ["/surveys/64ff89410de1e01720325717/gql", "301 https://mypolitics.pl/quizzes/wyborczy-2023"],
  [`/surveys/mypolitics/${SESSION}`, "301 https://mypolitics.pl/surveys/qt-2025"],
  [`/surveys/qt-2025/${SESSION}`, "301 https://mypolitics.pl/surveys/qt-2025"],
  ["/analysis/polls", "301 https://polls.mypolitics.pl"],
  ["/quizzes/RX23vxTQBj", "302 https://mypolitics.pl/quizzes"],
  ["/results/652131947ccfd00008ea8dc7", "302 https://mypolitics.pl/quizzes"],
  ["/talks/e7do7wcgOEQ", "302 https://gi.org.pl/filmy"],
]);

describe("host and query", () => {
  it("leads www to the address of the site in one hop", () => {
    assert.equal(
      visit("/Terms/", { host: "www.mypolitics.pl", query: { a: { value: "b" } } }),
      "301 https://mypolitics.pl/terms?a=b",
    );
  });

  it("stays on the name of the distribution", () => {
    const options = { host: "d111111abcdef8.cloudfront.net" };

    assert.equal(visit("/terms", options), "/terms/index.html");
    assert.equal(visit("/pl/quizzes", options), "301 https://d111111abcdef8.cloudfront.net/quizzes");
  });

  it("renames the old query keys and keeps the others", () => {
    const query = {
      temat: { value: "history" },
      wynik: { value: "old" },
      result: { value: "new" },
      x: { value: "1", multiValue: [{ value: "1" }, { value: "2" }] },
    };

    assert.equal(visit("/tworz", { query }), "301 https://mypolitics.pl/create?topic=history&result=new&x=1&x=2");
  });
});

it("fits the 10 KB limit of a CloudFront function", () => {
  assert.ok(Buffer.byteLength(code) < 10_000);
});
