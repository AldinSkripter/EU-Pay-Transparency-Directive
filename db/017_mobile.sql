CREATE TABLE IF NOT EXISTS mobile_devices (
  device char(64) PRIMARY KEY REFERENCES sessions(token_hash) ON DELETE CASCADE,
  access_hash char(64) NOT NULL UNIQUE,
  access_until timestamptz NOT NULL,
  refresh_hash char(64) NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS mobile_refresh_history (
  used_hash char(64) PRIMARY KEY,
  device char(64) NOT NULL REFERENCES mobile_devices(device) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS mobile_history_device ON mobile_refresh_history(device);
