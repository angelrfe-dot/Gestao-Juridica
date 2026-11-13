CREATE DATABASE IF NOT EXISTS law_office CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE law_office;
CREATE TABLE IF NOT EXISTS roles (id INT AUTO_INCREMENT PRIMARY KEY,name VARCHAR(50) UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS permissions (id INT AUTO_INCREMENT PRIMARY KEY,name VARCHAR(100) UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS role_permissions (role_id INT NOT NULL,permission_id INT NOT NULL,PRIMARY KEY(role_id,permission_id),FOREIGN KEY(role_id) REFERENCES roles(id),FOREIGN KEY(permission_id) REFERENCES permissions(id));
CREATE TABLE IF NOT EXISTS users (id INT AUTO_INCREMENT PRIMARY KEY,name VARCHAR(180) NOT NULL,email VARCHAR(190) UNIQUE NOT NULL,password_hash VARCHAR(255) NOT NULL,role_id INT NOT NULL,active TINYINT(1) NOT NULL DEFAULT 1,created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,FOREIGN KEY(role_id) REFERENCES roles(id));
CREATE TABLE IF NOT EXISTS login_attempts (id BIGINT AUTO_INCREMENT PRIMARY KEY,ip_address VARCHAR(64) NOT NULL,email VARCHAR(190),success TINYINT(1) NOT NULL,created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,INDEX(ip_address,created_at));
CREATE TABLE IF NOT EXISTS audit_logs (id BIGINT AUTO_INCREMENT PRIMARY KEY,user_id INT,action VARCHAR(100) NOT NULL,entity VARCHAR(100),entity_id INT,ip_address VARCHAR(64),created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS clients (id INT AUTO_INCREMENT PRIMARY KEY,person_type ENUM('individual','company') NOT NULL,name VARCHAR(180) NOT NULL,document VARCHAR(20) UNIQUE,email VARCHAR(190),phone VARCHAR(40),rg VARCHAR(40),birth_date DATE,marital_status VARCHAR(40),profession VARCHAR(100),whatsapp VARCHAR(40),zip_code VARCHAR(12),address VARCHAR(180),address_number VARCHAR(20),complement VARCHAR(100),district VARCHAR(100),city VARCHAR(100),state CHAR(2),notes TEXT,status ENUM('active','inactive') NOT NULL DEFAULT 'active',created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS processes (id INT AUTO_INCREMENT PRIMARY KEY,case_number VARCHAR(50) UNIQUE NOT NULL,client_id INT NOT NULL,responsible_user_id INT,area VARCHAR(100) NOT NULL,court VARCHAR(120),venue VARCHAR(120),jurisdiction VARCHAR(120),process_type VARCHAR(100),class_name VARCHAR(120),subject VARCHAR(180),opposing_party VARCHAR(180),opposing_lawyer VARCHAR(180),status ENUM('pre_registration','analysis','active','suspended','awaiting_decision','sentence','appeal','agreement','archived','closed') NOT NULL DEFAULT 'pre_registration',priority ENUM('low','normal','high','urgent') NOT NULL DEFAULT 'normal',amount DECIMAL(14,2),distribution_date DATE,confidential TINYINT(1) DEFAULT 0,free_justice TINYINT(1) DEFAULT 0,notes TEXT,created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,FOREIGN KEY(client_id) REFERENCES clients(id),FOREIGN KEY(responsible_user_id) REFERENCES users(id));
CREATE TABLE IF NOT EXISTS tasks (id INT AUTO_INCREMENT PRIMARY KEY,title VARCHAR(180) NOT NULL,description TEXT,status ENUM('todo','in_progress','waiting','done','cancelled') NOT NULL DEFAULT 'todo',priority ENUM('low','normal','high','urgent') NOT NULL DEFAULT 'normal',due_date DATE,client_id INT,process_id INT,created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,FOREIGN KEY(client_id) REFERENCES clients(id),FOREIGN KEY(process_id) REFERENCES processes(id));
CREATE TABLE IF NOT EXISTS deadlines (id INT AUTO_INCREMENT PRIMARY KEY,description VARCHAR(180) NOT NULL,due_date DATE NOT NULL,status ENUM('pending','in_progress','done','overdue','cancelled') NOT NULL DEFAULT 'pending',priority ENUM('low','normal','high','urgent') NOT NULL DEFAULT 'normal',client_id INT,process_id INT,created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,FOREIGN KEY(client_id) REFERENCES clients(id),FOREIGN KEY(process_id) REFERENCES processes(id));
CREATE TABLE IF NOT EXISTS appointments (id INT AUTO_INCREMENT PRIMARY KEY,title VARCHAR(180) NOT NULL,kind ENUM('meeting','hearing','consultation','return','appointment','task','internal_event') NOT NULL,starts_at DATETIME NOT NULL,location VARCHAR(180),online_url VARCHAR(500),status ENUM('scheduled','completed','cancelled') NOT NULL DEFAULT 'scheduled',client_id INT,process_id INT,created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,FOREIGN KEY(client_id) REFERENCES clients(id),FOREIGN KEY(process_id) REFERENCES processes(id));
CREATE TABLE IF NOT EXISTS client_representatives (
  id INT AUTO_INCREMENT PRIMARY KEY,
  client_id INT NOT NULL,
  name VARCHAR(180) NOT NULL,
  document VARCHAR(20),
  role VARCHAR(100),
  email VARCHAR(190),
  phone VARCHAR(40),
  notes TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX(client_id),
  FOREIGN KEY(client_id) REFERENCES clients(id)
);
CREATE TABLE IF NOT EXISTS client_interactions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  client_id INT NOT NULL,
  interaction_type ENUM('service','meeting','conversation','phone','email','other') NOT NULL DEFAULT 'service',
  title VARCHAR(180) NOT NULL,
  occurred_at DATETIME NOT NULL,
  summary TEXT,
  next_step VARCHAR(255),
  created_by INT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX(client_id, occurred_at),
  FOREIGN KEY(client_id) REFERENCES clients(id),
  FOREIGN KEY(created_by) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS client_financial_entries (
  id INT AUTO_INCREMENT PRIMARY KEY,
  client_id INT NOT NULL,
  entry_type ENUM('charge','payment','refund') NOT NULL,
  description VARCHAR(180) NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  status ENUM('open','paid','cancelled') NOT NULL DEFAULT 'open',
  due_date DATE,
  paid_at DATE,
  notes TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX(client_id, created_at),
  FOREIGN KEY(client_id) REFERENCES clients(id)
);
CREATE TABLE IF NOT EXISTS client_internal_notes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  client_id INT NOT NULL,
  content TEXT NOT NULL,
  created_by INT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX(client_id, created_at),
  FOREIGN KEY(client_id) REFERENCES clients(id),
  FOREIGN KEY(created_by) REFERENCES users(id)
);