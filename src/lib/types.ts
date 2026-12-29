export interface AppRecord {
  id: number;
  name: string;
  platform: string;
  app_id: string;
  app_secret: string;
  version: string;
  download_url: string;
  is_active: boolean;
  hwid_lock: boolean;
  created_at: string;
}

export interface LicenseRecord {
  id: number;
  app_id: string;
  license_key: string;
  duration_days: number;
  is_used: boolean;
  used_by: string | null;
  is_banned: boolean;
  note: string;
  created_at: string;
}

export interface UserRecord {
  id: number;
  app_id: string;
  username: string;
  license_key: string | null;
  device_id: string | null;
  expires_at: string | null;
  is_banned: boolean;
  ban_reason: string;
  last_login: string | null;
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

export interface AppStats {
  total_users: number;
  active_users: number;
  unused_keys: number;
  total_keys: number;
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
