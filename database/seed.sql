-- ============================================================
-- Lyzoo Technologies — Seed Data (3 departments)
-- Every user's password is: password123
-- ============================================================
USE lyzoo_appraisal;

SET @PW := '$2b$10$l1l03CFhemuCnwUN7i5Z4OzDvyi53pfs81BysPA1X7jG3F0cLDc3G';

-- HR + Department Heads (IDs 1..4)
INSERT INTO users (name, email, password_hash, role, department, sub_team) VALUES
  ('Priya Sharma',    'hr@lyzoo.com',          @PW, 'hr',        NULL,               NULL),      -- 1
  ('Arjun Mehta',     'devhead@lyzoo.com',     @PW, 'dept_head', 'development',      NULL),      -- 2
  ('Karthik R',       'techhead@lyzoo.com',    @PW, 'dept_head', 'technical',        NULL),      -- 3
  ('Nisha Raj',       'cshead@lyzoo.com',      @PW, 'dept_head', 'customer_support', NULL);      -- 4

-- Team Leaders (IDs 5..7)
INSERT INTO users (name, email, password_hash, role, department, sub_team) VALUES
  ('Ravi Kumar',      'tl.dev@lyzoo.com',      @PW, 'team_leader', 'development',      NULL),   -- 5
  ('Divya N',         'tl.tech@lyzoo.com',     @PW, 'team_leader', 'technical',        NULL),   -- 6
  ('Anjali Das',      'tl.cs@lyzoo.com',       @PW, 'team_leader', 'customer_support', NULL);   -- 7

-- Staff members assigned to their Team Leaders (IDs 8..19)
INSERT INTO users (name, email, password_hash, role, department, sub_team, team_leader_id) VALUES
  -- DEVELOPMENT TEAM (TL id 5) — websites, apps, dashboards, e-commerce
  ('Rohan Verma',     'rohan@lyzoo.com',       @PW, 'staff', 'development', 'Frontend', 5),   -- 8
  ('Ishita Patel',    'ishita@lyzoo.com',      @PW, 'staff', 'development', 'Backend',  5),   -- 9
  ('Vikas Joshi',     'vikas@lyzoo.com',       @PW, 'staff', 'development', 'UI/UX',    5),   -- 10
  ('Meera Nair',      'meera@lyzoo.com',       @PW, 'staff', 'development', 'Frontend', 5),   -- 11
  ('Aakash Rao',      'aakash@lyzoo.com',      @PW, 'staff', 'development', 'Backend',  5),   -- 12
  ('Pooja Singh',     'pooja@lyzoo.com',       @PW, 'staff', 'development', 'QA',       5),   -- 13

  -- TECHNICAL TEAM (TL id 6) — Google listings, SEO, page updates
  ('Suresh Pillai',   'suresh@lyzoo.com',      @PW, 'staff', 'technical', 'PM', 6),           -- 14
  ('Lakshmi V',       'lakshmi@lyzoo.com',     @PW, 'staff', 'technical', 'PM', 6),           -- 15
  ('Harsha G',        'harsha@lyzoo.com',      @PW, 'staff', 'technical', 'PM', 6),           -- 16

  -- CUSTOMER SUPPORT TEAM (TL id 7) — calls, resolve, upsell
  ('Sita Devi',       'sita@lyzoo.com',        @PW, 'staff', 'customer_support', NULL, 7),    -- 17
  ('Rahul Kapoor',    'rahul@lyzoo.com',       @PW, 'staff', 'customer_support', NULL, 7),    -- 18
  ('Neha Bose',       'neha@lyzoo.com',        @PW, 'staff', 'customer_support', NULL, 7);    -- 19

-- Active appraisal cycle
INSERT INTO appraisal_cycles (name, start_date, end_date, status) VALUES
  ('Q1 FY 2026-27', '2026-04-01', '2026-06-30', 'active');

-- Sample appraisals
INSERT INTO appraisals (user_id, cycle_id, status, self_scores, self_comments, self_submitted_at) VALUES
  (8,  1, 'peer_review',
    JSON_OBJECT('task_completion',9,'on_time_delivery',14,'quality',9,'client_appreciation',8,'complexity',4,'skills_growth',4,'innovation',4,'collaboration',5),
    'Delivered frontend for two client projects on time.', NOW()),
  (9,  1, 'team_leader_review',
    JSON_OBJECT('task_completion',10,'on_time_delivery',15,'quality',9,'client_appreciation',9,'complexity',5,'skills_growth',4,'innovation',4,'collaboration',5),
    'Built backend APIs ahead of schedule.', NOW()),
  (11, 1, 'dept_head_review',
    JSON_OBJECT('task_completion',8,'on_time_delivery',12,'quality',8,'client_appreciation',7,'complexity',3,'skills_growth',3,'innovation',3,'collaboration',4),
    'Worked on component library.', NOW()),
  (17, 1, 'completed',
    JSON_OBJECT('ticket_resolution',9,'on_time_resolution',14,'fcr',8,'escalation_handling',9,'escalation_rate',5,'communication',5,'product_knowledge',4,'attendance',5),
    'Maintained CSAT above 92% this quarter.', NOW());

UPDATE appraisals SET
  manager_scores = JSON_OBJECT('peer_avg',8.5,'manager_testimonial',13,'client_feedback',9,
                               'task_completion',9,'on_time_delivery',14,'quality',9,
                               'client_appreciation',9,'complexity',5,'skills_growth',4,
                               'innovation',4,'collaboration',5),
  manager_comments = 'Strong delivery, solid ownership.',
  manager_submitted_at = NOW()
WHERE user_id IN (9, 11, 17) AND cycle_id = 1;

UPDATE appraisals SET
  final_total = 88.50,
  final_rating = 'Exceeds Expectations',
  dept_head_approved_at = NOW(),
  hr_action = 'Standard increment + recognition email'
WHERE user_id = 17 AND cycle_id = 1;

-- Sample tasks (legacy table, still used by appraisal)
INSERT INTO tasks (user_id, cycle_id, task_name, assigned_date, deadline, completed_date, project_type, complexity, status) VALUES
  (8,  1, 'Homepage frontend build',  '2026-04-05', '2026-04-25', '2026-04-23', 'client',   'complex',  'completed'),
  (8,  1, 'Onboarding screen revamp', '2026-04-10', '2026-04-30', '2026-05-02', 'in_house', 'medium',   'completed'),
  (9,  1, 'Auth API implementation',  '2026-04-02', '2026-05-02', '2026-04-28', 'client',   'critical', 'completed'),
  (11, 1, 'E-commerce checkout UI',   '2026-04-08', '2026-05-01', '2026-05-03', 'client',   'complex',  'completed');

-- Peer review invitations for user 8 (appraisal id 1)
INSERT INTO peer_reviews (appraisal_id, reviewer_id, collaboration_score, reliability_score, communication_score, helpfulness_score, comment, submitted) VALUES
  (1, 9,  9, 9, 8, 9, 'Always willing to help debug frontend issues.', 1),
  (1, 10, 8, 9, 9, 8, 'Reliable teammate with strong UI sense.',       1),
  (1, 11, NULL, NULL, NULL, NULL, NULL, 0);

-- Approval log
INSERT INTO approval_logs (appraisal_id, action, by_user_id, comments) VALUES
  (2, 'self_submitted',     9, 'Self-assessment submitted'),
  (2, 'manager_approved',   5, 'Forwarded to Department Head'),
  (4, 'self_submitted',    17, 'Self-assessment submitted'),
  (4, 'manager_approved',   7, 'Strong performer'),
  (4, 'dept_head_approved', 4, 'Approved as is'),
  (4, 'hr_finalized',       1, 'Standard increment issued');

-- Notifications
INSERT INTO notifications (user_id, title, message) VALUES
  (8,  'Peer review requested',   'You have been asked to review a teammate.'),
  (9,  'Manager review complete', 'Your appraisal has moved to Department Head.'),
  (17, 'Appraisal finalized',     'Your Q1 appraisal has been approved by HR.');

-- ============================================================
-- PROJECTS + ISSUES seed data
-- ============================================================
INSERT INTO projects (project_key, name, client_name, description, department, status, start_date, expected_end_date, created_by) VALUES
  ('WEB-001', 'Acme Corp Website',          'Acme Corporation', 'Marketing site with CMS + e-commerce',        'development', 'in_progress', '2026-04-05', '2026-05-30', 5),
  ('APP-001', 'Zenith Shopping App',        'Zenith Retail',    'iOS + Android shopping app MVP',              'development', 'in_progress', '2026-04-10', '2026-06-15', 5),
  ('DSH-001', 'Sales Analytics Dashboard',  'FinTrack',         'React dashboard with charts & reports',       'development', 'in_progress', '2026-04-12', '2026-05-25', 5),
  ('SEO-001', 'Bright Dental SEO',          'Bright Dental',    'Google Business listing + local SEO',         'technical',   'in_progress', '2026-04-15', '2026-06-15', 6),
  ('SEO-002', 'Thrive Clinic Listings',     'Thrive Clinic',    'Create + update Google pages for 5 branches', 'technical',   'planning',    '2026-05-01', '2026-06-30', 6);

-- Issues for WEB-001 (id 1) — dev team
INSERT INTO project_issues (issue_key, project_id, cycle_id, title, role, priority, status, assignee_id, reporter_id, start_date, due_date, completed_date) VALUES
  ('WEB-001-1', 1, 1, 'Design homepage mockup',           'UI/UX',    'high',     'done',        10, 5, '2026-04-05', '2026-04-12', '2026-04-10'),
  ('WEB-001-2', 1, 1, 'Build homepage components',        'Frontend', 'high',     'done',         8, 5, '2026-04-12', '2026-04-25', '2026-04-23'),
  ('WEB-001-3', 1, 1, 'Build CMS admin panel backend',    'Backend',  'high',     'in_progress',  9, 5, '2026-04-15', '2026-05-10', NULL),
  ('WEB-001-4', 1, 1, 'QA test homepage across browsers', 'QA',       'medium',   'to_do',       13, 5, NULL,         '2026-05-25', NULL),
  ('WEB-001-5', 1, 1, 'Fix nav bar mobile glitch',        'Frontend', 'critical', 'in_review',    8, 5, '2026-04-28', '2026-05-02', NULL);

-- Issues for APP-001 (id 2)
INSERT INTO project_issues (issue_key, project_id, cycle_id, title, role, priority, status, assignee_id, reporter_id, start_date, due_date, completed_date) VALUES
  ('APP-001-1', 2, 1, 'Flutter project setup',            'Backend',  'high', 'done',         9, 5, '2026-04-10', '2026-04-12', '2026-04-11'),
  ('APP-001-2', 2, 1, 'Login + signup screens',           'Frontend', 'high', 'in_progress', 11, 5, '2026-04-15', '2026-05-05', NULL),
  ('APP-001-3', 2, 1, 'Product listing API',              'Backend',  'high', 'to_do',       12, 5, NULL,         '2026-05-15', NULL);

-- Issues for DSH-001 (id 3)
INSERT INTO project_issues (issue_key, project_id, cycle_id, title, role, priority, status, assignee_id, reporter_id, start_date, due_date, completed_date) VALUES
  ('DSH-001-1', 3, 1, 'Dashboard wireframes',             'UI/UX',    'high', 'done',        10, 5, '2026-04-12', '2026-04-18', '2026-04-17'),
  ('DSH-001-2', 3, 1, 'Charts + widgets frontend',        'Frontend', 'high', 'in_progress', 11, 5, '2026-04-18', '2026-05-10', NULL);

-- Issues for SEO-001 (id 4) — technical team
INSERT INTO project_issues (issue_key, project_id, cycle_id, title, role, priority, status, assignee_id, reporter_id, start_date, due_date, completed_date) VALUES
  ('SEO-001-1', 4, 1, 'Create Google Business listing',   'PM', 'high',   'done',        14, 6, '2026-04-15', '2026-04-20', '2026-04-18'),
  ('SEO-001-2', 4, 1, 'Keyword research for local SEO',   'PM', 'medium', 'done',        15, 6, '2026-04-18', '2026-04-25', '2026-04-24'),
  ('SEO-001-3', 4, 1, 'Monthly listing updates',          'PM', 'low',    'in_progress', 14, 6, '2026-05-01', '2026-05-30', NULL);

-- Activity log seeds for the completed issues
INSERT INTO issue_activity_log (issue_id, user_id, action, from_value, to_value, comment, created_at) VALUES
  (1,  5,  'created',       NULL,          'to_do',       'Issue created: Design homepage mockup',    '2026-04-05 09:00:00'),
  (1,  5,  'assigned',      NULL,          '10',          'Assigned to Vikas Joshi',                  '2026-04-05 09:01:00'),
  (1,  10, 'status_change', 'to_do',       'in_progress', NULL,                                       '2026-04-05 10:15:00'),
  (1,  10, 'status_change', 'in_progress', 'in_review',   NULL,                                       '2026-04-09 17:30:00'),
  (1,  10, 'status_change', 'in_review',   'done',        NULL,                                       '2026-04-10 11:20:00'),
  (2,  5,  'created',       NULL,          'to_do',       'Issue created: Build homepage components', '2026-04-08 09:00:00'),
  (2,  5,  'assigned',      NULL,          '8',           'Assigned to Rohan Verma',                  '2026-04-08 09:01:00'),
  (2,  8,  'status_change', 'to_do',       'in_progress', NULL,                                       '2026-04-12 10:00:00'),
  (2,  8,  'status_change', 'in_progress', 'in_review',   'Ready for code review',                    '2026-04-22 18:00:00'),
  (2,  8,  'status_change', 'in_review',   'done',        NULL,                                       '2026-04-23 14:00:00'),
  (5,  5,  'created',       NULL,          'to_do',       'Issue created: Fix nav bar mobile glitch', '2026-04-27 16:00:00'),
  (5,  8,  'status_change', 'to_do',       'in_progress', NULL,                                       '2026-04-28 09:30:00'),
  (5,  8,  'status_change', 'in_progress', 'in_review',   'Fix done, needs QA verification',          '2026-05-01 17:45:00');
