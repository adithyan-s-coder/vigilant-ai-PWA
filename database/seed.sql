-- VIGILANT AI Engine — Demo Seed SQL (MySQL)
-- Demo login ONLY (not for production): admin@example.com / admin123
-- Password hash uses pbkdf2_sha256.
-- Note: Run `python backend/seed.py` after schema creation to generate full
-- 72h sensor history and run the ML pipeline end-to-end.

USE last_safe_moment;

-- ============ DEMO USER ============
INSERT IGNORE INTO users (name, email, password_hash)
VALUES (
    'Demo Admin',
    'admin@example.com',
    '$pbkdf2-sha256$29000$BWBs7b3X.v./F8I4B4DwXg$cI5wZ8BCLbj/fP6GMnwwasXnbGfBuU0KcKtcvGTW0W0'
);

-- ============ DEMO ASSETS (5 machines) ============
INSERT IGNORE INTO assets (machine_id, name, type, location, installation_date, operating_hours, status)
VALUES
    ('MTR-024', 'CNC Motor MTR-024', 'CNC Motor', 'Plant Floor A', DATE_SUB(CURDATE(), INTERVAL 800 DAY), 4272, 'Gradual deterioration'),
    ('P-102', 'Pump P-102', 'Centrifugal Pump', 'Plant Floor A', DATE_SUB(CURDATE(), INTERVAL 800 DAY), 4072, 'Stable'),
    ('C-014', 'Compressor C-014', 'Air Compressor', 'Plant Floor A', DATE_SUB(CURDATE(), INTERVAL 800 DAY), 3872, 'Rapid deterioration'),
    ('H-008', 'Hydraulic Unit H-008', 'Hydraulic Unit', 'Plant Floor A', DATE_SUB(CURDATE(), INTERVAL 800 DAY), 4172, 'Mild deterioration'),
    ('F-019', 'Cooling Fan F-019', 'Industrial Fan', 'Plant Floor A', DATE_SUB(CURDATE(), INTERVAL 800 DAY), 3572, 'Stable');

-- ============ ASSET THRESHOLDS ============
INSERT INTO asset_thresholds (asset_id, temperature_limit, vibration_limit, current_limit, load_limit, critical_health_threshold)
SELECT id, 90, 10, 18, 100, 45 FROM assets
WHERE id NOT IN (SELECT asset_id FROM asset_thresholds);

-- ============ COST MODELS (demonstration estimates) ============
INSERT INTO cost_models (asset_id, hourly_downtime_cost, emergency_repair_cost, production_loss_per_incident, routine_maintenance_cost, delayed_maintenance_cost)
SELECT id, 2500, 280000, 520000, 5000, 48000 FROM assets
WHERE id NOT IN (SELECT asset_id FROM cost_models WHERE asset_id IS NOT NULL);

-- ============ HISTORICAL FAILURE & MAINTENANCE RECORDS ============
INSERT INTO failure_records (asset_id, failure_date, description, repair_cost, production_loss)
SELECT id, DATE_SUB(NOW(), INTERVAL 180 DAY), 'Bearing wear caused unexpected shutdown (historical demo record).', 265000, 410000
FROM assets
WHERE id NOT IN (SELECT asset_id FROM failure_records);

INSERT INTO maintenance_records (asset_id, maintenance_type, scheduled_at, completed_at, cost, downtime_hours, notes, status)
SELECT id, 'Scheduled inspection', DATE_SUB(NOW(), INTERVAL 30 DAY), DATE_SUB(NOW(), INTERVAL 30 DAY), 5200, 2, 'Routine bearing lubrication and vibration check.', 'Completed'
FROM assets
WHERE id NOT IN (SELECT asset_id FROM maintenance_records);
