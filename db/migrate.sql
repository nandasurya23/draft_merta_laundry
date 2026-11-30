-- Merta Laundry Safe Migration Script
-- PostgreSQL (Idempotent - Safe to run without dropping data)

-- 1. Users table
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(100) NOT NULL,
  pin_hash VARCHAR(255) NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'KARYAWAN',
  failed_attempts INTEGER DEFAULT 0,
  locked_until TIMESTAMP,
  token_version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1;

-- 1b. Persistent login rate-limiting table (Vercel Serverless safe)
CREATE TABLE IF NOT EXISTS login_rate_limits (
  ip_key VARCHAR(128) PRIMARY KEY,
  attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 2. Customers table
CREATE TABLE IF NOT EXISTS customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(150) NOT NULL,
  phone VARCHAR(20),
  custom_kiloan_price INTEGER,
  custom_items JSONB,
  total_transactions INTEGER DEFAULT 0,
  total_spent INTEGER DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(name);
CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);

-- 3. Settings table (single record, id always = 1)
CREATE TABLE IF NOT EXISTS settings (
  id SMALLINT PRIMARY KEY DEFAULT 1,
  laundry_name VARCHAR(150) NOT NULL DEFAULT 'Merta Laundry',
  address TEXT,
  phone VARCHAR(20),
  kiloan_prices JSONB NOT NULL DEFAULT '[]'::jsonb,
  satuan_prices JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO settings (id, laundry_name, address, phone, kiloan_prices, satuan_prices)
VALUES (1, 'Merta Laundry', '', '', '[]'::jsonb, '[]'::jsonb)
ON CONFLICT (id) DO NOTHING;

-- 4. Transactions table
CREATE TABLE IF NOT EXISTS transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number VARCHAR(20) NOT NULL UNIQUE,
  date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
  customer_name VARCHAR(150) NOT NULL,
  customer_phone VARCHAR(20),
  type VARCHAR(20) NOT NULL CHECK(type IN ('KILOAN', 'SATUAN', 'KILOAN_SATUAN')),

  kilo_detail JSONB,
  unit_detail JSONB,

  grand_total INTEGER NOT NULL DEFAULT 0,
  total_item INTEGER NOT NULL DEFAULT 0,

  payment_status VARCHAR(20) NOT NULL DEFAULT 'BELUM_BAYAR' CHECK(payment_status IN ('BELUM_BAYAR', 'LUNAS')),
  laundry_status VARCHAR(20) NOT NULL DEFAULT 'DITERIMA' CHECK(laundry_status IN ('DITERIMA', 'DIPROSES', 'SELESAI', 'DIAMBIL')),

  created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_by_name VARCHAR(100),

  paid_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  paid_by_name VARCHAR(100),
  paid_at TIMESTAMP,

  last_edited_by_name VARCHAR(100),
  last_edit_note TEXT,

  is_flagged BOOLEAN NOT NULL DEFAULT FALSE,
  flag_note TEXT,

  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Safe idempotent column additions for existing databases
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS paid_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS paid_by_name VARCHAR(100);
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS paid_at TIMESTAMP;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS last_edited_by_name VARCHAR(100);
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS last_edit_note TEXT;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS is_flagged BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS flag_note TEXT;

CREATE INDEX IF NOT EXISTS idx_transactions_invoice ON transactions(invoice_number);
CREATE INDEX IF NOT EXISTS idx_transactions_customer_id ON transactions(customer_id);
CREATE INDEX IF NOT EXISTS idx_transactions_customer_name ON transactions(customer_name);
CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions(date);
CREATE INDEX IF NOT EXISTS idx_transactions_payment_status ON transactions(payment_status);
CREATE INDEX IF NOT EXISTS idx_transactions_laundry_status ON transactions(laundry_status);
CREATE INDEX IF NOT EXISTS idx_transactions_created_by ON transactions(created_by_user_id);
CREATE INDEX IF NOT EXISTS idx_transactions_paid_by ON transactions(paid_by_user_id);
CREATE INDEX IF NOT EXISTS idx_transactions_paid_at ON transactions(paid_at);
CREATE INDEX IF NOT EXISTS idx_transactions_is_flagged ON transactions(is_flagged);
CREATE INDEX IF NOT EXISTS idx_customers_created_at ON customers(created_at DESC);

-- 5. Expenses table
CREATE TABLE IF NOT EXISTS expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  title VARCHAR(200) NOT NULL,
  amount INTEGER NOT NULL CHECK(amount > 0),
  created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_by_name VARCHAR(100),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(date);
