from __future__ import annotations

import csv
import json
import sys
from pathlib import Path

from huaweicloudsdkcore.auth.credentials import GlobalCredentials
from huaweicloudsdkcore.exceptions import exceptions
from huaweicloudsdkcdn.v2 import (
    CdnClient,
    CreateDomainRequest,
    CreateDomainRequestBody,
    DomainBody,
    ListDomainsRequest,
    SourcesRequestBody,
)


def main() -> None:
    credentials_path = Path(sys.argv[1])
    domain = sys.argv[2]
    origin = sys.argv[3]
    service_area = sys.argv[4] if len(sys.argv) > 4 else "mainland_china"
    with credentials_path.open("r", encoding="utf-8-sig", newline="") as stream:
        row = next(csv.DictReader(stream))
    api = (
        CdnClient.new_builder()
        .with_credentials(GlobalCredentials(row["Access Key Id"].strip(), row["Secret Access Key"].strip()))
        .with_endpoint("https://cdn.myhuaweicloud.com")
        .build()
    )
    existing = api.list_domains(
        ListDomainsRequest(domain_name=domain, exact_match=True, enterprise_project_id="all")
    ).to_json_object().get("domains") or []
    if not existing:
        api.create_domain(
            CreateDomainRequest(
                body=CreateDomainRequestBody(
                    domain=DomainBody(
                        domain_name=domain,
                        business_type="web",
                        service_area=service_area,
                        enterprise_project_id="0",
                        sources=[SourcesRequestBody(
                            ip_or_domain=origin,
                            origin_type="ipaddr",
                            active_standby=1,
                            http_port=80,
                            https_port=443,
                        )],
                    )
                )
            )
        )
    domains = api.list_domains(
        ListDomainsRequest(domain_name=domain, exact_match=True, enterprise_project_id="all")
    ).to_json_object().get("domains") or []
    result = domains[0] if domains else {}
    print(json.dumps({k: result.get(k) for k in ("id", "domain_name", "cname", "domain_status", "business_type", "service_area", "https_status")}, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except exceptions.ClientRequestException as error:
        print(json.dumps({"status_code": error.status_code, "request_id": error.request_id, "error_code": error.error_code, "error_msg": error.error_msg}, ensure_ascii=False))
        raise SystemExit(1)
