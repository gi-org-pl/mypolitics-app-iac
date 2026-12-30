const LEGACY_QUIZZES = {
  wyborczy2023: "wyborczy-2023",
  "64ff89410de1e01720325717": "wyborczy-2023",
  eurowyborczy2024: "eurowyborczy-2024",
  "664b9e8421aaa90007ed7bdd": "eurowyborczy-2024",
  warszawski2024: "warszawski-radar-wyborczy",
  "6604a6317ccfd000081658cf": "warszawski-radar-wyborczy",
  "1mrfrz26fl": "test-polityczny-lat-90",
  "604d27cc4e81ee00064fc505": "test-polityczny-lat-90",
  "7-vts639ty": "600-pytan",
  "604cdf356ab38a000755286e": "600-pytan",
  ff_cuw4vqh: "preferencje-muzyczne",
  "606b01d09e9c38000617c2d2": "preferencje-muzyczne",
  yh_h8rnnix: "test-filozoficzny",
  "606cc9a79e9c38000636dd8e": "test-filozoficzny",
  "-tjxxhts47": "kraje-starozytne",
  "606d83eb9e9c380006447f27": "kraje-starozytne",
  aecqpz9b0h: "2137values",
  "6050b1e94cb55b0006bdebdf": "2137values",
  "-mijtqsnok": "test-meskosci",
  "60683ab99e9c380006f2db00": "test-meskosci",
  "604d5c724cb55b0006901e9b": "polityka-usa-2022",
  eyal5mgnw8: "test-na-orientacje-seksualna",
  "604f4ee04cb55b0006aa9a8b": "test-na-orientacje-seksualna",
};

const LEGACY_PAGES = {
  "/rules": "/terms",
  "/rules.pdf": "/terms",
  "/privacy.pdf": "/privacy",
  "/gdpr.pdf": "/gdpr",
  "/auth": "/sign-in",
  "/auth/signup": "/sign-up",
  "/auth/reset": "/password-reset",
  "/user": "/account",
  "/analysis/polls": "https://polls.mypolitics.pl",
  "/blitz/sitemap.xml": "/sitemap.xml",
  "/articles/sitemap.xml": "/sitemap.xml",
  "/talks/sitemap.xml": "/sitemap.xml",
  "/quiz/identity-quiz": "/quizzes/qt-2025",
};

const RENAMED_PAGES = {
  "/tworz": "/create",
  "/tworz/organizacje": "/create/organisations",
  "/tworz/tworcy": "/create/creators",
  "/tworz/rady-mlodziezowe": "/create/youth-councils",
  "/tworz/nauczyciele": "/create/teachers",
  "/edu/poradnik": "/edu/guide",
  "/edu/demokracja-mlodych-2027": "/edu/youth-democracy-2027",
};

const RENAMED_PARAMS = {
  kategoria: "category",
  wynik: "result",
  temat: "topic",
  dlugosc: "length",
  porownaj: "compare",
};

const APP_ONLY_PAGE =
  /^\/(?:results\/[^/]+|surveys\/[^/]+(?:\/[^/]+)?|account|login|editor(?:\/[^/]+(?:\/try)?)?|admin(?:\/.+)?)$/i;

const SURVEY_SESSION =
  /^\/surveys\/([a-z0-9_-]+)\/(?:[0-9a-f]{24}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i;

function find(table, key) {
  return Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined;
}

function toQuery(querystring, renamed) {
  const pairs = [];

  Object.keys(querystring).forEach((key) => {
    const current = find(renamed, key);

    if (current !== undefined && querystring[current] !== undefined) return;

    const param = querystring[key];

    (param.multiValue || [param]).forEach((item) => {
      pairs.push((current || key) + (item.value === "" ? "" : "=" + item.value));
    });
  });

  return pairs.length > 0 ? "?" + pairs.join("&") : "";
}

function findMoved(path) {
  const lowerCase = path.toLowerCase();
  const segments = lowerCase.split("/");

  if (segments[1] === "quizzes" || segments[1] === "surveys") {
    const quiz = find(LEGACY_QUIZZES, segments[2]);

    if (quiz) return { to: "/quizzes/" + quiz };
    if (/^\/quizzes\/initialize(?:\/|$)/.test(lowerCase)) return { to: "/create" };
    if (/^\/surveys\/\[[a-z]+\](?:\/|$)/.test(lowerCase)) return { to: "/quizzes" };

    const session = SURVEY_SESSION.exec(path);

    if (session) {
      return { to: "/surveys/" + (segments[2] === "mypolitics" ? "qt-2025" : session[1]) };
    }
  }

  const page = find(LEGACY_PAGES, lowerCase);

  if (page) return { to: page };

  const renamed = find(RENAMED_PAGES, lowerCase);

  if (renamed) return { to: renamed, keepQuery: true };
  if (segments[1] === "tworz") return { to: "/create" + path.slice(6), keepQuery: true };

  return undefined;
}

function findTemporary(path) {
  if (/^\/quizzes\/(?=[^/]*[A-Z])[A-Za-z0-9_-]{10}$/.test(path)) return "/quizzes";
  if (/^\/results\/[0-9a-f]{24}$/i.test(path)) return "/quizzes";
  if (/^\/(?:blitz|articles)(?:\/|$)/i.test(path)) return "https://gi.org.pl/articles";
  if (/^\/talks(?:\/|$)/i.test(path)) return "https://gi.org.pl/filmy";

  return undefined;
}

function handler(event) {
  const request = event.request;
  const requestHost = request.headers.host.value;
  const host = requestHost.replace(/^www\./, "");
  const path = request.uri.replace(/\/+$/, "") || "/";

  const redirect = (status, target) => ({
    statusCode: status,
    statusDescription: status === 301 ? "Moved Permanently" : "Found",
    headers: {
      "cache-control": { value: "public, max-age=3600" },
      location: { value: target.startsWith("/") ? "https://" + host + target : target },
    },
  });

  const hasLanguage = /^\/(?:pl|en|fr|pt|ru|sr)(?:\/|$)/i.test(path);
  const rest = hasLanguage ? path.slice(3).replace(/^\/*/, "/") : path;
  const moved = findMoved(rest);

  if (moved) {
    return redirect(301, moved.to + (moved.keepQuery ? toQuery(request.querystring, RENAMED_PARAMS) : ""));
  }
  if (hasLanguage) return redirect(301, rest);

  const temporary = findTemporary(path);

  if (temporary) return redirect(302, temporary);

  const isFile = /\.[^/]*$/.test(request.uri);
  const isAppOnly = !isFile && APP_ONLY_PAGE.test(path);
  const address = isFile || isAppOnly ? path : path.toLowerCase();

  if (request.uri !== address || requestHost !== host) {
    return redirect(301, address + toQuery(request.querystring, {}));
  }

  if (isAppOnly) request.uri = "/__spa-fallback.html";
  else if (!isFile) request.uri = path === "/" ? "/index.html" : path + "/index.html";
  else if (path.endsWith(".html")) request.uri = "/not-found";

  return request;
}
