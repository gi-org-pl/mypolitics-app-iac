const SHELL = "/__spa-fallback.html";

const LANGUAGE = /^\/(?:pl|en|fr|pt|ru|sr)(?:\/+|$)/i;

const LEGACY_SESSION =
  /^\/surveys\/([\w-]+)\/(?:[0-9a-f]{24}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i;

const LEGACY_RESULT = /^\/results\/[0-9a-f]{24}$/i;

const COMMUNITY_QUIZ = /^\/quizzes\/(?=[^/]*[A-Z])[\w-]{10}$/;

const APP_ONLY_PAGE =
  /^\/(?:results\/[^/]+|surveys\/[^/]+(?:\/[^/]+)?|account|login|editor(?:\/[^/]+(?:\/try)?)?|admin(?:\/.+)?)$/i;

function find(table, address) {
  const wanted = address.toLowerCase();
  const keys = Object.keys(table);
  const key =
    keys.find((key) => key.toLowerCase() === wanted) ||
    keys.find((key) => key.endsWith("/*") && `${wanted}/`.startsWith(key.slice(0, -1)));

  return table[key];
}

function findPermanent(path) {
  const quiz = /^\/(?:quizzes|surveys)\/([^/]+)/i.exec(path);
  const slug = quiz && find(REDIRECTS.quizzes, quiz[1]);

  if (slug) return `/quizzes/${slug}`;

  const session = LEGACY_SESSION.exec(path);

  if (session) return `/surveys/${session[1].toLowerCase() === "mypolitics" ? "qt-2025" : session[1]}`;

  return find(REDIRECTS.pages, path);
}

function findTemporary(path) {
  if (COMMUNITY_QUIZ.test(path) || LEGACY_RESULT.test(path)) return "/quizzes";

  return find(REDIRECTS.temporary, path);
}

function handler(event) {
  const request = event.request;
  const query = request.rawQueryString();
  const requestHost = request.headers.host.value;
  const host = requestHost.replace(/^www\./, "");
  const path = request.uri.replace(/\/+$/, "") || "/";

  const redirect = (statusCode, target) => {
    const url = target.startsWith("/") ? `https://${host}${target}` : target;

    return {
      statusCode,
      headers: {
        "cache-control": { value: "public, max-age=3600" },
        location: { value: query ? `${url}?${query}` : url },
      },
    };
  };

  const withoutLanguage = path.replace(LANGUAGE, "/");
  const permanent = findPermanent(withoutLanguage);

  if (permanent) return redirect(301, permanent);
  if (withoutLanguage !== path) return redirect(301, withoutLanguage);

  const temporary = findTemporary(path);

  if (temporary) return redirect(302, temporary);

  const isFile = /\.[^/]*$/.test(request.uri);
  const isAppOnly = !isFile && APP_ONLY_PAGE.test(path);
  const address = isFile || isAppOnly ? path : path.toLowerCase();

  if (request.uri !== address || requestHost !== host) return redirect(301, address);

  if (isAppOnly) request.uri = SHELL;
  else if (!isFile) request.uri = path === "/" ? "/index.html" : `${path}/index.html`;
  else if (path.endsWith(".html") && path !== SHELL) request.uri = "/not-found";

  return request;
}
