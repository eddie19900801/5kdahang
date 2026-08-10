from __future__ import annotations

import argparse
import csv
import json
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
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--credentials", required=True, type=Path)
    parser.add_argument("--domain", default="ikumep.cn")
    parser.add_argument("--certificate", type=Path)
    parser.add_argument("--private-key", type=Path)
    parser.add_argument("--dynamic-cache-protection", action="store_true")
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
        body = ModifyDomainConfigRequestBody(
            configs=Configs(
                https=HttpPutBody(
                    https_status="on",
                    certificate_type="server",
                    certificate_source=0,
                    certificate_name=args.domain.replace(".", "-") + "-letsencrypt-20260807",
                    certificate_value=args.certificate.read_text(encoding="ascii"),
                    private_key=args.private_key.read_text(encoding="ascii"),
                    http2_status="on",
                    tls_version="TLSv1.2,TLSv1.3",
                ),
                origin_protocol="https",
                force_redirect=ForceRedirectConfig(status="on", type="https", redirect_code=301),
                cache_rules=cache_rules,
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
