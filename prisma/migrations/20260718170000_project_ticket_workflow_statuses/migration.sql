INSERT INTO workflow_statuses (scope, code, label, color, icon, sort_order, is_default, is_terminal, active, department_id)
SELECT 'project_task', 'todo', 'Do zrobienia', '#64748b', 'circle', 10, true, false, true, NULL
WHERE NOT EXISTS (SELECT 1 FROM workflow_statuses WHERE scope = 'project_task' AND code = 'todo' AND department_id IS NULL);

INSERT INTO workflow_statuses (scope, code, label, color, icon, sort_order, is_default, is_terminal, active, department_id)
SELECT 'project_task', 'inprogress', 'W trakcie', '#3b82f6', 'loader', 20, false, false, true, NULL
WHERE NOT EXISTS (SELECT 1 FROM workflow_statuses WHERE scope = 'project_task' AND code = 'inprogress' AND department_id IS NULL);

INSERT INTO workflow_statuses (scope, code, label, color, icon, sort_order, is_default, is_terminal, active, department_id)
SELECT 'project_task', 'done', 'Ukończone', '#10b981', 'check-circle', 30, false, true, true, NULL
WHERE NOT EXISTS (SELECT 1 FROM workflow_statuses WHERE scope = 'project_task' AND code = 'done' AND department_id IS NULL);

INSERT INTO workflow_statuses (scope, code, label, color, icon, sort_order, is_default, is_terminal, active, department_id)
SELECT 'project_task', 'blocked', 'Zablokowane', '#ef4444', 'ban', 40, false, false, true, NULL
WHERE NOT EXISTS (SELECT 1 FROM workflow_statuses WHERE scope = 'project_task' AND code = 'blocked' AND department_id IS NULL);

INSERT INTO workflow_statuses (scope, code, label, color, icon, sort_order, is_default, is_terminal, active, department_id)
SELECT 'ticket', 'Nowe', 'Nowe', '#f59e0b', 'circle-dot', 10, true, false, true, NULL
WHERE NOT EXISTS (SELECT 1 FROM workflow_statuses WHERE scope = 'ticket' AND code = 'Nowe' AND department_id IS NULL);

INSERT INTO workflow_statuses (scope, code, label, color, icon, sort_order, is_default, is_terminal, active, department_id)
SELECT 'ticket', 'W trakcie', 'W trakcie', '#3b82f6', 'loader', 20, false, false, true, NULL
WHERE NOT EXISTS (SELECT 1 FROM workflow_statuses WHERE scope = 'ticket' AND code = 'W trakcie' AND department_id IS NULL);

INSERT INTO workflow_statuses (scope, code, label, color, icon, sort_order, is_default, is_terminal, active, department_id)
SELECT 'ticket', 'Rozwiązane', 'Rozwiązane', '#10b981', 'check-circle', 30, false, true, true, NULL
WHERE NOT EXISTS (SELECT 1 FROM workflow_statuses WHERE scope = 'ticket' AND code = 'Rozwiązane' AND department_id IS NULL);

INSERT INTO workflow_statuses (scope, code, label, color, icon, sort_order, is_default, is_terminal, active, department_id)
SELECT 'ticket', 'Zamknięte', 'Zamknięte', '#64748b', 'lock', 40, false, true, true, NULL
WHERE NOT EXISTS (SELECT 1 FROM workflow_statuses WHERE scope = 'ticket' AND code = 'Zamknięte' AND department_id IS NULL);
