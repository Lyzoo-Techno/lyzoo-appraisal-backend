-- ============================================================
-- Lyzoo Technologies — Performance Appraisal System
-- MySQL 8+ schema
-- ============================================================

DROP DATABASE IF EXISTS lyzoo_appraisal;
CREATE DATABASE lyzoo_appraisal CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE lyzoo_appraisal;

-- ------------------------------------------------------------
-- USERS
-- role: staff | team_leader | dept_head | hr
-- department: development | technical | customer_support
-- sub_team (optional, mostly for technical sub-teams)
-- ------------------------------------------------------------
CREATE TABLE users (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  name            VARCHAR(120) NOT NULL,
  email           VARCHAR(160) NOT NULL UNIQUE,
  password_hash   VARCHAR(255) NOT NULL,
  role            ENUM('staff','team_leader','dept_head','hr') NOT NULL,
  department      ENUM('development','technical','customer_support') NULL,
  sub_team        VARCHAR(40) NULL,
  team_leader_id  INT NULL,
  is_active       TINYINT(1) DEFAULT 1,
  created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (team_leader_id) REFERENCES users(id) ON DELETE SET NULL
);

-- ------------------------------------------------------------
-- APPRAISAL CYCLES
-- ------------------------------------------------------------
CREATE TABLE appraisal_cycles (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(80) NOT NULL,
  start_date  DATE NOT NULL,
  end_date    DATE NOT NULL,
  status      ENUM('active','closed') DEFAULT 'active',
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ------------------------------------------------------------
-- APPRAISALS  (one row per user per cycle)
-- status: draft | peer_review | team_leader_review | dept_head_review | completed | returned
-- self_scores / manager_scores stored as JSON
-- ------------------------------------------------------------
CREATE TABLE appraisals (
  id                   INT AUTO_INCREMENT PRIMARY KEY,
  user_id              INT NOT NULL,
  cycle_id             INT NOT NULL,
  status               ENUM('draft','peer_review','team_leader_review','dept_head_review','completed','returned') DEFAULT 'draft',
  self_scores          JSON NULL,
  self_comments        TEXT NULL,
  self_submitted_at    TIMESTAMP NULL,
  manager_scores       JSON NULL,
  manager_comments     TEXT NULL,
  manager_submitted_at TIMESTAMP NULL,
  dept_head_comments   TEXT NULL,
  dept_head_override   JSON NULL,
  dept_head_approved_at TIMESTAMP NULL,
  hr_comments          TEXT NULL,
  hr_action            VARCHAR(80) NULL,
  final_total          DECIMAL(5,2) NULL,
  final_rating         ENUM('Outstanding','Exceeds Expectations','Meets Expectations','Needs Improvement','Unsatisfactory') NULL,
  revise_deadline      DATE NULL,
  created_at           TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at           TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_user_cycle (user_id, cycle_id),
  FOREIGN KEY (user_id)  REFERENCES users(id)             ON DELETE CASCADE,
  FOREIGN KEY (cycle_id) REFERENCES appraisal_cycles(id)  ON DELETE CASCADE
);

-- ------------------------------------------------------------
-- TASKS  (drives on-time delivery score + complexity)
-- ------------------------------------------------------------
CREATE TABLE tasks (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  user_id         INT NOT NULL,
  cycle_id        INT NOT NULL,
  task_name       VARCHAR(200) NOT NULL,
  assigned_date   DATE NOT NULL,
  deadline        DATE NOT NULL,
  completed_date  DATE NULL,
  project_type    ENUM('in_house','client') NOT NULL,
  complexity      ENUM('simple','medium','complex','critical') DEFAULT 'medium',
  status          ENUM('pending','in_progress','completed','overdue') DEFAULT 'pending',
  FOREIGN KEY (user_id)  REFERENCES users(id)            ON DELETE CASCADE,
  FOREIGN KEY (cycle_id) REFERENCES appraisal_cycles(id) ON DELETE CASCADE
);

-- ------------------------------------------------------------
-- PEER REVIEWS (anonymous)
-- ------------------------------------------------------------
CREATE TABLE peer_reviews (
  id                   INT AUTO_INCREMENT PRIMARY KEY,
  appraisal_id         INT NOT NULL,
  reviewer_id          INT NOT NULL,
  collaboration_score  TINYINT NULL,
  reliability_score    TINYINT NULL,
  communication_score  TINYINT NULL,
  helpfulness_score    TINYINT NULL,
  comment              TEXT NULL,
  submitted            TINYINT(1) DEFAULT 0,
  created_at           TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_review (appraisal_id, reviewer_id),
  FOREIGN KEY (appraisal_id) REFERENCES appraisals(id) ON DELETE CASCADE,
  FOREIGN KEY (reviewer_id)  REFERENCES users(id)      ON DELETE CASCADE
);

-- ------------------------------------------------------------
-- EVIDENCE (uploads / links)
-- ------------------------------------------------------------
CREATE TABLE evidence (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  appraisal_id  INT NOT NULL,
  file_url      VARCHAR(500) NOT NULL,
  description   VARCHAR(300) NULL,
  uploaded_by   INT NOT NULL,
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (appraisal_id) REFERENCES appraisals(id) ON DELETE CASCADE,
  FOREIGN KEY (uploaded_by)  REFERENCES users(id)      ON DELETE CASCADE
);

-- ------------------------------------------------------------
-- APPROVAL AUDIT LOG
-- ------------------------------------------------------------
CREATE TABLE approval_logs (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  appraisal_id  INT NOT NULL,
  action        VARCHAR(40) NOT NULL,
  by_user_id    INT NOT NULL,
  comments      TEXT NULL,
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (appraisal_id) REFERENCES appraisals(id) ON DELETE CASCADE,
  FOREIGN KEY (by_user_id)   REFERENCES users(id)      ON DELETE CASCADE
);

-- ------------------------------------------------------------
-- NOTIFICATIONS
-- ------------------------------------------------------------
CREATE TABLE notifications (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  user_id      INT NOT NULL,
  title        VARCHAR(200) NOT NULL,
  message      TEXT NULL,
  link         VARCHAR(300) NULL,
  is_read      TINYINT(1) DEFAULT 0,
  created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX idx_appraisals_status  ON appraisals(status);
CREATE INDEX idx_tasks_user_cycle   ON tasks(user_id, cycle_id);
CREATE INDEX idx_notifs_user_unread ON notifications(user_id, is_read);

-- ============================================================
-- PROJECTS + ISSUES (LIGHT Jira-like)
-- ============================================================

CREATE TABLE projects (
  id                  INT AUTO_INCREMENT PRIMARY KEY,
  project_key         VARCHAR(20) NOT NULL UNIQUE,
  name                VARCHAR(200) NOT NULL,
  client_name         VARCHAR(200) NULL,
  description         TEXT NULL,
  department          ENUM('development','technical','customer_support') NULL,
  status              ENUM('planning','in_progress','on_hold','completed','cancelled') DEFAULT 'planning',
  start_date          DATE NOT NULL,
  expected_end_date   DATE NOT NULL,
  actual_end_date     DATE NULL,
  created_by          INT NOT NULL,
  created_at          TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT
);

CREATE TABLE project_issues (
  id                  INT AUTO_INCREMENT PRIMARY KEY,
  issue_key           VARCHAR(30) NOT NULL UNIQUE,
  project_id          INT NOT NULL,
  cycle_id            INT NULL,
  title               VARCHAR(300) NOT NULL,
  description         TEXT NULL,
  issue_type          ENUM('task','bug','story') DEFAULT 'task',
  role                ENUM('Frontend','Backend','UI/UX','QA','DevOps','PM') NULL,
  priority            ENUM('low','medium','high','critical') DEFAULT 'medium',
  status              ENUM('to_do','in_progress','in_review','done','blocked') DEFAULT 'to_do',
  assignee_id         INT NULL,
  reporter_id         INT NOT NULL,
  start_date          DATE NULL,
  due_date            DATE NOT NULL,
  completed_date      DATE NULL,
  created_at          TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at          TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id)  REFERENCES projects(id)        ON DELETE CASCADE,
  FOREIGN KEY (cycle_id)    REFERENCES appraisal_cycles(id) ON DELETE SET NULL,
  FOREIGN KEY (assignee_id) REFERENCES users(id)           ON DELETE SET NULL,
  FOREIGN KEY (reporter_id) REFERENCES users(id)           ON DELETE RESTRICT
);

CREATE INDEX idx_issues_assignee_cycle ON project_issues(assignee_id, cycle_id);
CREATE INDEX idx_issues_project_status ON project_issues(project_id, status);

-- Activity log: every status change, assignment, edit
CREATE TABLE issue_activity_log (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  issue_id    INT NOT NULL,
  user_id     INT NOT NULL,
  action      VARCHAR(40) NOT NULL,
  from_value  VARCHAR(40) NULL,
  to_value    VARCHAR(40) NULL,
  comment     TEXT NULL,
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (issue_id) REFERENCES project_issues(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id)  REFERENCES users(id)          ON DELETE CASCADE,
  INDEX idx_activity_issue (issue_id, created_at)
);
