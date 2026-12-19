# AegisNet — Multi-Cloud Enterprise Blueprint (Reference Skeleton)
# Demonstrates secure regional active-active orchestration across AWS, Azure, and GCP
# with KMS/KeyVault encryption and private networking boundaries.

terraform {
  required_version = ">= 1.6.0"
}

variable "environment" {
  type    = string
  default = "prod"
}

locals {
  regions = {
    aws_primary = {
      cloud  = "AWS"
      region = "us-east-1"
      role   = "Primary Orchestrator & Compliance Ledger"
      kms    = "aws-kms://alias/aegisnet-audit-key"
    }
    azure_failover = {
      cloud  = "Azure"
      region = "eu-west-1"
      role   = "Active-Active Failover & Core Banking Bridge"
      kms    = "azure-keyvault://aegisnet-eu-kv/audit-key"
    }
    gcp_edge = {
      cloud  = "GCP"
      region = "asia-south1"
      role   = "Edge Graph Inference & Market Feed Ingestion"
      kms    = "gcp-kms://projects/aegisnet/locations/asia-south1/keyRings/fraud"
    }
  }
}

output "multi_cloud_topology" {
  value       = local.regions
  description = "Active-active multi-cloud deployment matrix for AegisNet"
}
