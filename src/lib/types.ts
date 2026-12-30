export type DurationUnit = 'minutes' | 'hours' | 'days' | 'lifetime';

export interface AppRecord {
  id: number;
  name: string;
  platform: string;
  app_id: string;
  app_secret: string;
  version: string;
  download_url: string;
  is_active: boolean;
  paused_message: string;
  hwid_lock: boolean;
  min_hwid_length: number;
  hash_check: boolean;
  app_hash: string;
  discord_webhook: string;
  session_expiry_minutes: number;
  created_at: string;
}

export interface AppHashRecord {
  id: number;
  app_id: string;
  hash_value: string;
  label: string;
  created_at: string;
}

export interface SubscriptionRecord {
  id: number;
  app_id: string;
  name: string;
  level: number;
  created_at: string;
}

export interface LicenseRecord {
  id: number;
  app_id: string;
  license_key: string;
  subscription: string;
  duration_days: number;
  duration_unit: DurationUnit;
  max_uses: number;
  used_count: number;
  is_used: boolean;
  used_by: string | null;
  is_banned: boolean;
  ban_reason: string;
  note: string;
  created_at: string;
}

export interface UserRecord {
  id: number;
  app_id: string;
  username: string;
  subscription: string;
  license_key: string | null;
  device_id: string | null;
  ip: string;
  expires_at: string | null;
  is_banned: boolean;
  ban_reason: string;
  last_login: string | null;
  created_at: string;
}

export interface AppVariableRecord {
  id: number;
  app_id: string;
  var_id: string;
  var_value: string;
  authed_only: boolean;
  created_at: string;
}

export interface UserVariableRecord {
  id: number;
  app_id: string;
  username: string;
  var_name: string;
  var_value: string;
  updated_at: string;
}

export interface FileRecord {
  id: number;
  app_id: string;
  file_id: string;
  file_name: string;
  file_url: string;
  authed_only: boolean;
  created_at: string;
}

export interface WebhookRecord {
  id: number;
  app_id: string;
  web_id: string;
  base_url: string;
  user_agent: string;
  authed_only: boolean;
  created_at: string;
}

export interface BlacklistRecord {
  id: number;
  app_id: string;
  type: 'IP' | 'HWID';
  value: string;
  reason: string;
  created_at: string;
}

export interface SessionRecord {
  id: number;
  app_id: string;
  session_id: string;
  username: string | null;
  device_id: string;
  ip: string;
  validated: boolean;
  expires_at: string;
  created_at: string;
}

export interface LogRecord {
  id: number;
  app_id: string;
  action: string;
  username: string;
  device_id: string;
  ip: string;
  status: 'SUCCESS' | 'FAILED';
  message: string;
  created_at: string;
}

export interface AuditLogRecord {
  id: number;
  app_id: string;
  target_type: 'USER' | 'LICENSE' | 'APP' | 'BLACKLIST';
  target_value: string;
  action: 'BAN' | 'UNBAN' | 'DELETE' | 'CREATE_USER' | 'CREATE_LICENSE';
  reason: string;
  performed_by: string;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export interface AppStats {
  total_users: number;
  active_users: number;
  total_keys: number;
  unused_keys: number;
  active_sessions: number;
  blocked_attempts: number;
  recent_logins: number;
}

export interface SecurityWarning {
  usingDefaultUsername: boolean;
  usingDefaultPassword: boolean;
  usingDefaultJwtSecret: boolean;
  hasWarning: boolean;
}

export interface SessionInfo {
  username: string;
  warnings: SecurityWarning;
  dbConfigured: boolean;
}
