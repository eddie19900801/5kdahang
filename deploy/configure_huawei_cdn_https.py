from __future__ import annotations

import argparse
import csv
import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path

from huaweicloudsdkcore.auth.credentials import GlobalCredentials
from huaweicloudsdkcore.exceptions import exceptions
from huaweicloudsdkcdn.v2 import (
    CdnClient,
    CacheRules,
    Configs,
    ForceRedirectConfig,
    HttpPutBody,
    ModifyDomainConfigRequestBody,
    OriginRequestHeader,
    ShowDomainFullConfigRequest,
    UpdateDomainFullConfigRequest,
)


def credentials_from_csv(path: Path) -> GlobalCredentials:
    with path.open("r", encoding="utf-8-sig", newline="") as stream:
        row = next(csv.DictReader(stream))
    return GlobalCredentials(row["Access Key Id"].strip(), row["Secret Access Key"].strip())


def client(credentials_path: Path) -> CdnClient:
    return (
        CdnClient.new_builder()
        .with_credentials(credentials_from_csv(credentials_path))
        .with_endpoint("https://cdn.myhuaweicloud.com")
        .build()
    )


def summary(api: CdnClient, domain: str) -> dict[str, object]:
    response = api.show_domain_full_config(
        ShowDomainFullConfigRequest(domain_name=domain, enterprise_project_id="all")
    )
    data = response.to_json_object()
    configs = data.get("configs", data)
    https = configs.get("https") or {}
    redirect = configs.get("force_redirect") or {}
    origin_headers = configs.get("origin_request_header") or []
    return {
        "domain": domain,
        "https_status": https.get("https_status"),
        "certificate_name": https.get("certificate_name"),
        "certificate_source": https.get("certificate_source"),
        "http2_status": https.get("http2_status"),
        "tls_version": https.get("tls_version"),
        "force_redirect_status": redirect.get("status"),
        "force_redirect_type": redirect.get("type"),
        "force_redirect_code": redirect.get("redirect_code"),
        "origin_protocol": configs.get("origin_protocol"),
        "origin_request_headers": [item.get("name") for item in origin_headers],
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--credentials", required=True, type=Path)
    parser.add_argument("--domain", default="ikumep.cn")
    parser.add_argument("--certificate", type=Path)
    parser.add_argument("--private-key", type=Path)
    parser.add_argument("--dynamic-cache-protection", action="store_true")
    parser.add_argument("--encrypted-resource-cache", action="store_true")
    parser.add_argument("--origin-protocol", choices=("http", "https", "follow"), default="https")
    args = parser.parse_args()
    api = client(args.credentials)

    if args.certificate and args.private_key:
        cache_rules = None
        if args.dynamic_cache_protection:
            cache_rules = [
                CacheRules(match_type="catalog", match_value="/dahang/api/,/dahang/admin/", ttl=0, ttl_unit="s", priority=100, follow_origin="off", force_cache="off"),
                CacheRules(match_type="file_extension", match_value=".php", ttl=0, ttl_unit="s", priority=99, follow_origin="off", force_cache="off"),
                CacheRules(match_type="all", match_value="", ttl=0, ttl_unit="s", priority=1, follow_origin="on", force_cache="off"),
            ]
        elif args.encrypted_resource_cache:
            cache_rules = [
                CacheRules(match_type="file_extension", match_value=".enc", ttl=365, ttl_unit="d", priority=100, follow_origin="off", force_cache="on"),
                CacheRules(match_type="all", match_value="", ttl=0, ttl_unit="s", priority=1, follow_origin="on", force_cache="off"),
            ]
        origin_headers = None
        if args.encrypted_resource_cache:
            secret = os.environ.get("CDN_ORIGIN_SECRET", "")
            if len(secret) < 24:
                raise SystemExit("CDN_ORIGIN_SECRET is required for encrypted resource CDN configuration")
            origin_headers = [
                OriginRequestHeader(name="X-Resource-Client-IP", value="${remote_addr}", action="set"),
                OriginRequestHeader(name="X-Resource-CDN-Auth", value=secret, action="set"),
            ]
        body = ModifyDomainConfigRequestBody(
            configs=Configs(
                https=HttpPutBody(
                    https_status="on",
                    certificate_type="server",
                    certificate_source=0,
                    certificate_name=(
                        re.sub(r"[^a-zA-Z0-9-]+", "-", args.domain).strip("-")
                        + "-letsencrypt-"
                        + datetime.now(timezone.utc).strftime("%Y%m%d")
                    ),
                    certificate_value=args.certificate.read_text(encoding="ascii"),
                    private_key=args.private_key.read_text(encoding="ascii"),
                    http2_status="on",
                    tls_version="TLSv1.2,TLSv1.3",
                ),
                origin_protocol=args.origin_protocol,
                force_redirect=ForceRedirectConfig(status="on", type="https", redirect_code=301),
                cache_rules=cache_rules,
                origin_request_header=origin_headers,
            )
        )
        response = api.update_domain_full_config(
            UpdateDomainFullConfigRequest(
                domain_name=args.domain,
                enterprise_project_id="all",
                body=body,
            )
        )
        print(json.dumps({"updated": True, "request_id": response.x_request_id}, ensure_ascii=False))

    print(json.dumps(summary(api, args.domain), ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except exceptions.ClientRequestException as error:
        print(json.dumps({"status_code": error.status_code, "request_id": error.request_id, "error_code": error.error_code, "error_msg": error.error_msg}, ensure_ascii=False))
        raise SystemExit(1)
