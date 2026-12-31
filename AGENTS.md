# Instructions for AI agents

This repository manages the AWS hosting of the [myPolitics app](https://github.com/gi-org-pl/mypolitics-app): S3
buckets, CloudFront distributions, their router function and certificates. `README.md` explains how it works and how to
add a redirect.

## Testing

Run `node --test tests/router.test.mjs` from the root. It needs `tofu`, because it tests the function as OpenTofu
renders it. The plan comes from the `plan` check of the pull request.

## Rules

- Merging to `main` applies the change to production at once.
- You MUST NOT run `tofu apply`, `tofu import` or a `tofu state` command that writes, and MUST NOT change the resources
  by hand in AWS.
- You MUST NOT open `*.tfvars`, state or plan files.
- `prevent_destroy` MUST stay on the buckets. When a plan wants to replace a bucket, fix the change, not the safeguard.
- A new page of mypolitics-app that only the browser draws MUST be added to `APP_ONLY_PAGE` in
  `infra/functions/router.js`, or it answers 404. When search engines must not index it, it MUST also be added to
  `app_only_paths` in `infra/variables.tf`.
- `router.js` MUST NOT name a quiz. The redirects of single addresses go to `infra/redirects.yaml`.
- DNS records MUST be changed in [cloudflare-iac](https://github.com/gi-org-pl/cloudflare-iac), roles in
  [aws-iac](https://github.com/gi-org-pl/aws-iac).

## Pull requests

- The description SHOULD say why, and how many resources the plan adds, changes and destroys. Comments in the code MUST NOT
  explain the change.
- A pull request prepared with an agent MUST be reviewed outside the session that wrote it before it is merged.
