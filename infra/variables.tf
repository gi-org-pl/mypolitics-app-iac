variable "aws_region" {
  description = "Region of the buckets and of the state"
  type        = string
  default     = "eu-central-1"
}

variable "account_id" {
  description = "AWS account that holds the hosting"
  type        = string
  default     = "905418349549"
}

variable "app_name" {
  description = "Prefix of the names of the buckets, functions, origin access control and response headers policies"
  type        = string
  default     = "mypolitics-app"
}

variable "github_repository" {
  description = "Repository whose workflows plan and apply this configuration"
  type        = string
  default     = "gi-org-pl/mypolitics-app-iac"
}

variable "sites" {
  description = <<-EOT
    The hosted copies of the app, by environment.
    `domain_names`: the host names; the first one is the address of the site; a `www.` one leads to it with 301.
    `indexed`: whether search engines may index the site.
    `serve_custom_domains`: whether CloudFront answers on domain_names. Turn it on once the certificate's validation records are in cloudflare-iac (see the README); until then the site is served only on the distribution's own *.cloudfront.net name.
  EOT
  type = map(object({
    domain_names         = list(string)
    indexed              = bool
    serve_custom_domains = bool
  }))
  default = {
    production = {
      domain_names         = ["mypolitics.pl", "www.mypolitics.pl"]
      indexed              = true
      serve_custom_domains = true
    }
    development = {
      domain_names         = ["dev.mypolitics.pl"]
      indexed              = false
      serve_custom_domains = false
    }
  }

  validation {
    condition     = alltrue([for site in values(var.sites) : length(site.domain_names) > 0])
    error_message = "Every site needs at least one host name."
  }
}

variable "app_only_paths" {
  description = "Paths drawn by the app in the browser that search engines must not index, as CloudFront path patterns"
  type        = list(string)
  default     = ["/surveys/*", "/account", "/login", "/editor", "/editor/*", "/admin", "/admin/*"]
}

variable "noncurrent_version_retention_days" {
  description = "How long an overwritten or deleted file can still be restored"
  type        = number
  default     = 30
}
