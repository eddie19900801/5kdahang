export interface Migration {
  version: number;
  name: string;
  sql: string;
}

export const analyticsV2Migrations: Migration[] = [
  {
    version: 1,
    name: 'initial_analytics_v2_schema',
    sql: `
      CREATE TABLE sites (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        domain TEXT NOT NULL UNIQUE,
        status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','disabled')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      ) STRICT;

      CREATE TABLE accounts (
        id TEXT PRIMARY KEY,
        account_type TEXT NOT NULL CHECK(account_type IN ('admin','agent','publisher')),
        external_id TEXT,
        name TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','disabled')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      ) STRICT;

      CREATE TABLE nav_channels (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        owner_account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
        status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','disabled')),
        attribution_days INTEGER NOT NULL DEFAULT 30 CHECK(attribution_days BETWEEN 1 AND 365),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      ) STRICT;

      CREATE TABLE site_nav_channels (
        site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
        nav_channel_id TEXT NOT NULL REFERENCES nav_channels(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','disabled')),
        created_at TEXT NOT NULL,
        PRIMARY KEY(site_id, nav_channel_id)
      ) STRICT, WITHOUT ROWID;

      CREATE TABLE publishers (
        id TEXT PRIMARY KEY,
        account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
        code TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','disabled')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      ) STRICT;

      CREATE TABLE ad_channels (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        publisher_id TEXT NOT NULL REFERENCES publishers(id) ON DELETE CASCADE,
        site_id TEXT REFERENCES sites(id) ON DELETE SET NULL,
        name TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','disabled')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      ) STRICT;

      CREATE TABLE visitor_attributions (
        visitor_hash TEXT NOT NULL,
        site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
        first_nav_channel_id TEXT NOT NULL REFERENCES nav_channels(id),
        last_nav_channel_id TEXT NOT NULL REFERENCES nav_channels(id),
        first_seen_at TEXT NOT NULL,
        last_seen_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        PRIMARY KEY(visitor_hash, site_id)
      ) STRICT, WITHOUT ROWID;

      CREATE TABLE analytics_events (
        id TEXT PRIMARY KEY,
        occurred_at TEXT NOT NULL,
        event_day TEXT NOT NULL,
        event_hour INTEGER NOT NULL CHECK(event_hour BETWEEN 0 AND 23),
        event_type TEXT NOT NULL CHECK(event_type IN (
          'page_view','category_view','content_impression','content_click','search',
          'landing_view','download_click','download_start','app_install','app_launch','load_error'
        )),
        site_id TEXT NOT NULL REFERENCES sites(id),
        nav_channel_id TEXT NOT NULL REFERENCES nav_channels(id),
        first_nav_channel_id TEXT REFERENCES nav_channels(id),
        ad_channel_id TEXT REFERENCES ad_channels(id),
        visitor_hash TEXT,
        session_id TEXT,
        content_type TEXT,
        content_id TEXT,
        category_id TEXT,
        placement_id TEXT,
        product_id TEXT,
        search_keyword TEXT,
        referrer TEXT,
        page_path TEXT,
        device_type TEXT,
        platform TEXT,
        metadata_json TEXT,
        ingested_at TEXT NOT NULL
      ) STRICT;

      CREATE INDEX events_day_site_channel ON analytics_events(event_day, site_id, nav_channel_id);
      CREATE INDEX events_content ON analytics_events(event_day, content_type, content_id);
      CREATE INDEX events_product ON analytics_events(event_day, product_id);
      CREATE INDEX events_visitor ON analytics_events(visitor_hash, occurred_at);
      CREATE INDEX events_unaggregated ON analytics_events(event_day, occurred_at);

      CREATE TABLE aggregation_runs (
        id TEXT PRIMARY KEY,
        job_name TEXT NOT NULL,
        range_start TEXT NOT NULL,
        range_end TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('running','completed','failed')),
        cursor_value TEXT,
        processed_events INTEGER NOT NULL DEFAULT 0,
        error_message TEXT,
        started_at TEXT NOT NULL,
        completed_at TEXT
      ) STRICT;

      CREATE INDEX aggregation_runs_job_started ON aggregation_runs(job_name, started_at DESC);

      CREATE TABLE analytics_daily (
        day TEXT NOT NULL,
        site_id TEXT NOT NULL REFERENCES sites(id),
        nav_channel_id TEXT NOT NULL REFERENCES nav_channels(id),
        ad_channel_id TEXT NOT NULL DEFAULT '',
        platform TEXT NOT NULL DEFAULT '',
        pv INTEGER NOT NULL DEFAULT 0,
        uv INTEGER NOT NULL DEFAULT 0,
        sessions INTEGER NOT NULL DEFAULT 0,
        new_visitors INTEGER NOT NULL DEFAULT 0,
        impressions INTEGER NOT NULL DEFAULT 0,
        unique_impressions INTEGER NOT NULL DEFAULT 0,
        clicks INTEGER NOT NULL DEFAULT 0,
        unique_clicks INTEGER NOT NULL DEFAULT 0,
        searches INTEGER NOT NULL DEFAULT 0,
        downloads INTEGER NOT NULL DEFAULT 0,
        installs INTEGER NOT NULL DEFAULT 0,
        launches INTEGER NOT NULL DEFAULT 0,
        errors INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        PRIMARY KEY(day, site_id, nav_channel_id, ad_channel_id, platform)
      ) STRICT, WITHOUT ROWID;

      CREATE TABLE analytics_hourly (
        day TEXT NOT NULL,
        hour INTEGER NOT NULL CHECK(hour BETWEEN 0 AND 23),
        site_id TEXT NOT NULL REFERENCES sites(id),
        nav_channel_id TEXT NOT NULL REFERENCES nav_channels(id),
        event_type TEXT NOT NULL,
        content_type TEXT NOT NULL DEFAULT '',
        content_id TEXT NOT NULL DEFAULT '',
        events INTEGER NOT NULL DEFAULT 0,
        unique_visitors INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        PRIMARY KEY(day, hour, site_id, nav_channel_id, event_type, content_type, content_id)
      ) STRICT, WITHOUT ROWID;

      CREATE TABLE content_daily (
        day TEXT NOT NULL,
        site_id TEXT NOT NULL REFERENCES sites(id),
        nav_channel_id TEXT NOT NULL REFERENCES nav_channels(id),
        ad_channel_id TEXT NOT NULL DEFAULT '',
        content_type TEXT NOT NULL,
        content_id TEXT NOT NULL,
        category_id TEXT NOT NULL DEFAULT '',
        placement_id TEXT NOT NULL DEFAULT '',
        product_id TEXT NOT NULL DEFAULT '',
        impressions INTEGER NOT NULL DEFAULT 0,
        unique_impressions INTEGER NOT NULL DEFAULT 0,
        clicks INTEGER NOT NULL DEFAULT 0,
        unique_clicks INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        PRIMARY KEY(day, site_id, nav_channel_id, ad_channel_id, content_type, content_id, category_id, placement_id, product_id)
      ) STRICT, WITHOUT ROWID;

      CREATE INDEX content_daily_product ON content_daily(day, product_id, site_id, nav_channel_id);
      CREATE INDEX content_daily_category ON content_daily(day, category_id, site_id, nav_channel_id);

      CREATE TABLE channel_daily (
        day TEXT NOT NULL,
        site_id TEXT NOT NULL REFERENCES sites(id),
        nav_channel_id TEXT NOT NULL REFERENCES nav_channels(id),
        first_or_last TEXT NOT NULL DEFAULT 'last' CHECK(first_or_last IN ('first','last')),
        pv INTEGER NOT NULL DEFAULT 0,
        uv INTEGER NOT NULL DEFAULT 0,
        sessions INTEGER NOT NULL DEFAULT 0,
        new_visitors INTEGER NOT NULL DEFAULT 0,
        impressions INTEGER NOT NULL DEFAULT 0,
        clicks INTEGER NOT NULL DEFAULT 0,
        downloads INTEGER NOT NULL DEFAULT 0,
        installs INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        PRIMARY KEY(day, site_id, nav_channel_id, first_or_last)
      ) STRICT, WITHOUT ROWID;

      CREATE TABLE source_daily (
        day TEXT NOT NULL,
        site_id TEXT NOT NULL REFERENCES sites(id),
        nav_channel_id TEXT NOT NULL REFERENCES nav_channels(id),
        source_key TEXT NOT NULL,
        source_url TEXT NOT NULL,
        pv INTEGER NOT NULL DEFAULT 0,
        uv INTEGER NOT NULL DEFAULT 0,
        sessions INTEGER NOT NULL DEFAULT 0,
        clicks INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        PRIMARY KEY(day, site_id, nav_channel_id, source_key)
      ) STRICT, WITHOUT ROWID;

      CREATE TABLE search_daily (
        day TEXT NOT NULL,
        site_id TEXT NOT NULL REFERENCES sites(id),
        nav_channel_id TEXT NOT NULL REFERENCES nav_channels(id),
        keyword_key TEXT NOT NULL,
        keyword TEXT NOT NULL,
        searches INTEGER NOT NULL DEFAULT 0,
        unique_searchers INTEGER NOT NULL DEFAULT 0,
        clicks INTEGER NOT NULL DEFAULT 0,
        top_content_id TEXT,
        updated_at TEXT NOT NULL,
        PRIMARY KEY(day, site_id, nav_channel_id, keyword_key)
      ) STRICT, WITHOUT ROWID;

      CREATE TABLE app_daily (
        day TEXT NOT NULL,
        package_id TEXT NOT NULL,
        site_id TEXT NOT NULL REFERENCES sites(id),
        nav_channel_id TEXT NOT NULL REFERENCES nav_channels(id),
        platform TEXT NOT NULL,
        landing_views INTEGER NOT NULL DEFAULT 0,
        landing_uv INTEGER NOT NULL DEFAULT 0,
        button_clicks INTEGER NOT NULL DEFAULT 0,
        downloads INTEGER NOT NULL DEFAULT 0,
        installs INTEGER NOT NULL DEFAULT 0,
        launches INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        PRIMARY KEY(day, package_id, site_id, nav_channel_id, platform)
      ) STRICT, WITHOUT ROWID;

      CREATE TABLE storage_settings (
        name TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      ) STRICT;
    `,
  },
  {
    version: 2,
    name: 'historical_migration_and_aggregation_control',
    sql: `
      CREATE TABLE analytics_checkpoints (
        job_name TEXT PRIMARY KEY,
        cursor_value TEXT,
        last_success_at TEXT,
        updated_at TEXT NOT NULL
      ) STRICT;

      CREATE TABLE legacy_imports (
        id TEXT PRIMARY KEY,
        source_name TEXT NOT NULL,
        source_fingerprint TEXT NOT NULL UNIQUE,
        range_start TEXT,
        range_end TEXT,
        status TEXT NOT NULL CHECK(status IN ('running','completed','failed','dry_run')),
        rows_read INTEGER NOT NULL DEFAULT 0,
        rows_written INTEGER NOT NULL DEFAULT 0,
        summary_json TEXT,
        error_message TEXT,
        started_at TEXT NOT NULL,
        completed_at TEXT
      ) STRICT;

      CREATE INDEX legacy_imports_started ON legacy_imports(started_at DESC);

      CREATE TABLE reconciliation_reports (
        id TEXT PRIMARY KEY,
        report_day TEXT NOT NULL,
        site_id TEXT NOT NULL REFERENCES sites(id),
        nav_channel_id TEXT NOT NULL REFERENCES nav_channels(id),
        metric TEXT NOT NULL,
        legacy_value INTEGER NOT NULL DEFAULT 0,
        v2_value INTEGER NOT NULL DEFAULT 0,
        difference INTEGER NOT NULL DEFAULT 0,
        difference_ratio REAL NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      ) STRICT;

      CREATE INDEX reconciliation_day ON reconciliation_reports(report_day, site_id, nav_channel_id);
    `,
  },
  {
    version: 3,
    name: 'rollout_and_performance_observability',
    sql: `
      CREATE TABLE rollout_audits (
        id TEXT PRIMARY KEY,
        previous_mode TEXT NOT NULL,
        next_mode TEXT NOT NULL,
        canary_percent INTEGER NOT NULL DEFAULT 0,
        actor TEXT NOT NULL,
        reason TEXT,
        created_at TEXT NOT NULL
      ) STRICT;

      CREATE TABLE slow_queries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        query_name TEXT NOT NULL,
        duration_ms REAL NOT NULL,
        filter_json TEXT,
        created_at TEXT NOT NULL
      ) STRICT;

      CREATE INDEX slow_queries_created ON slow_queries(created_at DESC);
      DELETE FROM reconciliation_reports WHERE rowid NOT IN (
        SELECT max(rowid) FROM reconciliation_reports GROUP BY report_day,site_id,nav_channel_id,metric
      );
      CREATE UNIQUE INDEX reconciliation_unique ON reconciliation_reports(report_day,site_id,nav_channel_id,metric);

      INSERT OR IGNORE INTO storage_settings(name,value,updated_at) VALUES
        ('rollout_mode','shadow',datetime('now')),
        ('rollout_canary_percent','0',datetime('now')),
        ('rollout_required_days','7',datetime('now'));
    `,
  },
  {
    version: 4,
    name: 'separate_historical_and_live_reconciliation',
    sql: `
      ALTER TABLE reconciliation_reports ADD COLUMN verification_kind TEXT NOT NULL DEFAULT 'historical'
        CHECK(verification_kind IN ('historical','live'));
      CREATE INDEX reconciliation_kind_day ON reconciliation_reports(verification_kind, report_day DESC);
    `,
  },
  {
    version: 5,
    name: 'v2_daily_unique_ip_hashes',
    sql: `
      ALTER TABLE analytics_events ADD COLUMN ip_hash TEXT;
      ALTER TABLE analytics_daily ADD COLUMN unique_ips INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE channel_daily ADD COLUMN unique_ips INTEGER NOT NULL DEFAULT 0;
      CREATE INDEX events_day_ip_hash ON analytics_events(event_day, site_id, ip_hash);
    `,
  },
];
