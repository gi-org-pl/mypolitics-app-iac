locals {
  content_security_policy_report_only = join("; ", [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com https://www.googletagmanager.com",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://assets.mypolitics.pl https://files.mypolitics.pl https://www.googletagmanager.com https://*.google-analytics.com",
    "font-src 'self' data:",
    "connect-src 'self' https://api.mypolitics.pl https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com",
    "frame-src https://challenges.cloudflare.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
  ])

  custom_headers = {
    indexed = {
      "Content-Security-Policy-Report-Only" = local.content_security_policy_report_only
    }
    noindex = {
      "Content-Security-Policy-Report-Only" = local.content_security_policy_report_only
      "X-Robots-Tag"                        = "noindex"
    }
  }

  path_behaviors = {
    for name, site in var.sites : name => concat(
      [{ path = "/assets/*", headers = site.indexed ? "indexed" : "noindex", routed = false }],
      [for path in var.app_only_paths : { path = path, headers = "noindex", routed = true } if site.indexed],
    )
  }
}

resource "aws_cloudfront_origin_access_control" "site" {
  name                              = var.app_name
  description                       = "Lets CloudFront read the buckets of the app"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

data "aws_cloudfront_cache_policy" "caching_optimized" {
  name = "Managed-CachingOptimized"
}

resource "aws_cloudfront_response_headers_policy" "site" {
  for_each = local.custom_headers

  name    = "${var.app_name}-${each.key}"
  comment = "Security headers of the app, ${each.key}"

  custom_headers_config {
    dynamic "items" {
      for_each = each.value

      content {
        header   = items.key
        value    = items.value
        override = true
      }
    }
  }

  security_headers_config {
    content_type_options {
      override = true
    }

    content_security_policy {
      content_security_policy = "frame-ancestors 'self'"
      override                = true
    }

    referrer_policy {
      referrer_policy = "strict-origin-when-cross-origin"
      override        = true
    }

    strict_transport_security {
      access_control_max_age_sec = 31536000
      include_subdomains         = true
      override                   = true
    }
  }
}

resource "aws_cloudfront_function" "router" {
  for_each = var.sites

  name    = "${var.app_name}-${each.key}-router"
  comment = "Redirects and page files of the app"
  runtime = "cloudfront-js-2.0"
  publish = true
  code    = "const REDIRECTS = ${jsonencode(yamldecode(file("${path.module}/redirects.yaml")))};\n\n${file("${path.module}/functions/router.js")}"
}

resource "aws_cloudfront_distribution" "site" {
  for_each = var.sites

  enabled         = true
  comment         = "myPolitics app, ${each.key}"
  is_ipv6_enabled = true
  http_version    = "http2and3"
  price_class     = "PriceClass_100"
  aliases         = each.value.serve_custom_domains ? each.value.domain_names : []

  tags = {
    Environment = each.key
  }

  origin {
    origin_id                = "site-bucket"
    domain_name              = aws_s3_bucket.site[each.key].bucket_regional_domain_name
    origin_access_control_id = aws_cloudfront_origin_access_control.site.id
  }

  default_cache_behavior {
    target_origin_id           = "site-bucket"
    viewer_protocol_policy     = "redirect-to-https"
    allowed_methods            = ["GET", "HEAD"]
    cached_methods             = ["GET", "HEAD"]
    compress                   = true
    cache_policy_id            = data.aws_cloudfront_cache_policy.caching_optimized.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.site[each.value.indexed ? "indexed" : "noindex"].id

    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.router[each.key].arn
    }
  }

  dynamic "ordered_cache_behavior" {
    for_each = local.path_behaviors[each.key]

    content {
      path_pattern               = ordered_cache_behavior.value.path
      target_origin_id           = "site-bucket"
      viewer_protocol_policy     = "redirect-to-https"
      allowed_methods            = ["GET", "HEAD"]
      cached_methods             = ["GET", "HEAD"]
      compress                   = true
      cache_policy_id            = data.aws_cloudfront_cache_policy.caching_optimized.id
      response_headers_policy_id = aws_cloudfront_response_headers_policy.site[ordered_cache_behavior.value.headers].id

      dynamic "function_association" {
        for_each = ordered_cache_behavior.value.routed ? ["viewer-request"] : []

        content {
          event_type   = function_association.value
          function_arn = aws_cloudfront_function.router[each.key].arn
        }
      }
    }
  }

  custom_error_response {
    error_code            = 404
    response_code         = 404
    response_page_path    = "/__spa-fallback.html"
    error_caching_min_ttl = 60
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    cloudfront_default_certificate = !each.value.serve_custom_domains
    acm_certificate_arn            = each.value.serve_custom_domains ? aws_acm_certificate_validation.site[each.key].certificate_arn : null
    ssl_support_method             = each.value.serve_custom_domains ? "sni-only" : null
    minimum_protocol_version       = each.value.serve_custom_domains ? "TLSv1.2_2021" : "TLSv1"
  }
}
