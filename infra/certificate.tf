resource "aws_acm_certificate" "site" {
  for_each = var.sites
  provider = aws.us_east_1

  domain_name               = each.value.domain_names[0]
  subject_alternative_names = slice(each.value.domain_names, 1, length(each.value.domain_names))
  validation_method         = "DNS"

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_acm_certificate_validation" "site" {
  for_each = { for name, site in var.sites : name => site if site.serve_custom_domains }
  provider = aws.us_east_1

  certificate_arn         = aws_acm_certificate.site[each.key].arn
  validation_record_fqdns = [for option in aws_acm_certificate.site[each.key].domain_validation_options : option.resource_record_name]

  timeouts {
    create = "15m"
  }
}
