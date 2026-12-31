# mypolitics-app-iac

OpenTofu configuration of the hosting of the [myPolitics app](https://github.com/gi-org-pl/mypolitics-app), a static
site, in the organization's AWS account (`eu-central-1`).

| Environment | Address | Bucket | Deployed from |
| --- | --- | --- | --- |
| production | `mypolitics.pl` (`www` leads to it) | `mypolitics-app-production` | `main` |
| development | `dev.mypolitics.pl`, closed to search engines | `mypolitics-app-development` | nothing yet, later `develop` |

## What it manages

| File | Contents |
| --- | --- |
| `infra/bucket.tf` | The private S3 buckets: public access blocked, versioning with old versions kept for 30 days, readable only by the site's own distribution |
| `infra/cdn.tf` | The CloudFront distributions, their response headers and the functions |
| `infra/redirects.yaml` | The redirects of old addresses |
| `infra/functions/router.js` | The CloudFront function in front of the pages: which file answers an address. OpenTofu puts the redirects into it as `REDIRECTS` |
| `infra/certificate.tf` | The ACM certificates, in `us-east-1` as CloudFront requires |
| `infra/variables.tf` | Everything that is meant to change: the sites, their host names, the paths closed to search engines |
| `infra/main.tf` | Providers, state backend and state encryption |

Not managed here:

- **The state bucket, the state key and the roles.** The state is `s3://mypolitics-infra/mypolitics-app/terraform.tfstate`, encrypted with the KMS key `alias/mypolitics-app-iac-state-key`. The roles of this repository and the deploy roles of mypolitics-app are in [aws-iac](https://github.com/gi-org-pl/aws-iac).
- **DNS.** The records of `mypolitics.pl` are in [cloudflare-iac](https://github.com/gi-org-pl/cloudflare-iac).
- **The files of the site.** The deploy workflow of mypolitics-app uploads them.

## How an address is answered

1. An old address leads to what replaced it, with 301, or 302 where the replacement is not settled.
2. A file is served at its exact address. HTML files are not addresses of the site, except `/__spa-fallback.html`, which CloudFront reads for step 5.
3. A page only the app can draw (a result, a questionnaire, the account, the editor, the moderation panel) gets `/__spa-fallback.html` with 200. Capital letters in its first segment lead to small ones with 301; the rest can be an identifier and stays.
4. Any other page is `<address>/index.html`. Capital letters, a trailing slash or `www.` lead to the one spelling with 301.
5. An address without a file gets `/__spa-fallback.html` with 404.

`/assets/*` is served without the function. An app-only page added in mypolitics-app has to be added to
`router.js` too, and to `app_only_paths` in `infra/variables.tf` when search engines must not index it.

## Adding a redirect

Add a line `old address: new address` to `infra/redirects.yaml`:

- `quizzes`: the old slug or id of a quiz, and its new slug. It covers `/quizzes/<old>` and `/surveys/<old>` with anything after them.
- `pages`: any other address that moved for good (301).
- `temporary`: an address whose replacement is not settled (302).

An old address ending with `/*` covers the page and everything under it. Capital letters, a trailing slash and a
language prefix (`/pl/...`) need no lines of their own. The query is kept. The list follows
`src/constants/redirects.ts` in mypolitics-app, so a redirect goes to both.

Test with `node --test tests/router.test.mjs`. It needs `tofu`, because it runs the function as OpenTofu renders it.

## Letting a partner embed the site

Only the site itself may show its pages in a frame. To allow a partner, add their address to `frame-ancestors 'self'` in
the `content_security_policy` block of `infra/cdn.tf`, for example `frame-ancestors 'self' https://partner.example`.

The full policy (`Content-Security-Policy-Report-Only`) blocks nothing. Its reports show up only in the console of the
visitor's browser, nothing collects them.

## What a deployment has to do

1. Upload `/assets/*` with `Cache-Control: public, max-age=31536000, immutable`.
2. Upload the other files with `Cache-Control: public, max-age=0, s-maxage=86400, must-revalidate` and delete the ones that are gone. Keep the old `/assets/*` for a while, so that open tabs still find their scripts.
3. Invalidate `/*` of the site's distribution (`tofu output distribution_ids`).

A deployed version is restored by deploying its commit again.

## How changes are applied

1. Open a pull request. The `plan` workflow plans it with the read-only role `mypolitics-app-iac-github-plan` and
   comments the plan. A pull request cannot be merged without a passing plan.
2. Merge it. The `apply` workflow applies it from the `aws` environment, which allows only `main`, with
   `mypolitics-app-iac-github-apply`.
3. Every night the `drift` workflow fails if someone changed the resources by hand.

## Putting a site on its host names

The site always answers on its `*.cloudfront.net` name too, so it can be looked at before the switch and after it.
Quizzes and sign-in work only on the host names, because the API allows no other.

1. Add the records from `tofu output certificate_validation_records` to cloudflare-iac (DNS only), within 72 hours of the apply.
   After that the certificate fails with `VALIDATION_TIMED_OUT` and `drift` turns red.
2. Set `serve_custom_domains` of the site to `true` in a pull request. Its apply waits up to 15 minutes for the
   certificate. Visitors do not notice it: they still go where the DNS records point.
3. Test the site on its host name before the switch:
   `curl --connect-to mypolitics.pl:443:<distribution_domain_name>:443 https://mypolitics.pl/`.
4. Point the host names at `tofu output distribution_domain_names` in cloudflare-iac. Reverting that change is the way
   back. `mypolitics.pl` and `www.mypolitics.pl` go behind the Cloudflare proxy (`proxied: true`). So should
   `dev.mypolitics.pl`, but the settings the proxy needs have to cover it in cloudflare-iac first.
