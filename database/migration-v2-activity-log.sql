-- ============================================================
-- MIGRATION v2: Add issue_activity_log
-- Run this on an existing database that already has project_issues.
-- ============================================================
USE lyzoo_appraisal;

CREATE TABLE IF NOT EXISTS issue_activity_log (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  issue_id    INT NOT NULL,
  user_id     INT NOT NULL,
  action      VARCHAR(40) NOT NULL,      -- 'status_change' | 'assigned' | 'created' | 'edited'
  from_value  VARCHAR(40) NULL,          -- e.g. 'to_do'
  to_value    VARCHAR(40) NULL,          -- e.g. 'in_progress'
  comment     TEXT NULL,
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (issue_id) REFERENCES project_issues(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id)  REFERENCES users(id)          ON DELETE CASCADE,
  INDEX idx_activity_issue (issue_id, created_at)
);
