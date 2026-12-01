CREATE TABLE IF NOT EXISTS accounts (
  account_id CHAR(36) CHARACTER SET ascii NOT NULL PRIMARY KEY,
  username VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
  display_name VARCHAR(100) NOT NULL,
  password_hash VARCHAR(512) CHARACTER SET ascii COLLATE ascii_bin NULL,
  role ENUM('admin', 'teacher', 'student') NOT NULL,
  student_id CHAR(36) CHARACTER SET ascii NULL UNIQUE,
  CONSTRAINT fk_accounts_student FOREIGN KEY (student_id) REFERENCES students(student_id),
  CONSTRAINT ck_accounts_student_role CHECK ((role = 'student') = (student_id IS NOT NULL)),
  CONSTRAINT ck_accounts_admin_password CHECK ((role = 'admin') = (password_hash IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE workspaces
  ADD COLUMN IF NOT EXISTS teacher_account_id CHAR(36) CHARACTER SET ascii NULL,
  ADD COLUMN IF NOT EXISTS teacher_invite_protected TEXT CHARACTER SET ascii NULL,
  ADD COLUMN IF NOT EXISTS student_invite_protected TEXT CHARACTER SET ascii NULL,
  ADD CONSTRAINT fk_workspaces_teacher_account
    FOREIGN KEY IF NOT EXISTS (teacher_account_id) REFERENCES accounts(account_id);
