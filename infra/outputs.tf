output "bucket_names" {
  description = "The S3 bucket each environment is deployed to"
  value       = { for name, bucket in aws_s3_bucket.site : name => bucket.bucket }
}

output "distribution_ids" {
  description = "ID of the CloudFront distribution of each environment, for cache invalidations"
  value       = { for name, distribution in aws_cloudfront_distribution.site : name => distribution.id }
}

output "distribution_domain_names" {
  description = "Target of the CNAME records of each environment in cloudflare-iac"
  value       = { for name, distribution in aws_cloudfront_distribution.site : name => distribution.domain_name }
}

output "certificate_validation_records" {
  description = "DNS records for cloudflare-iac that prove to ACM that we own the host names (DNS only, not proxied)"

  value = merge([
    for certificate in aws_acm_certificate.site : {
      for option in certificate.domain_validation_options : option.domain_name => {
        name  = option.resource_record_name
        type  = option.resource_record_type
        value = option.resource_record_value
      }
    }
  ]...)
}
